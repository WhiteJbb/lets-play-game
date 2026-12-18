// Deliberately bounded, self-hosted loopback only; ignores all service/DB env vars.
// node scripts/multiplayer-load.ts [--rooms=5,10,20] [--seconds=10] [--polling]
import { fork, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
import { io, type Socket } from "socket.io-client";
import {
  catalog,
  type Id,
  type Request,
  type Reply,
  type Snapshot,
  type Down,
  type Up,
} from "../shared/games.ts";
const args = process.argv.slice(2);
const tiers = (
  args.find((a) => a.startsWith("--rooms="))?.slice(8) ?? "5,10,20"
)
  .split(",")
  .map(Number);
const seconds = Number(
  args.find((a) => a.startsWith("--seconds="))?.slice(10) ?? 10,
);
const polling = args.includes("--polling");
assert(
  tiers.length <= 4 &&
    tiers.every((n) => Number.isInteger(n) && n >= 1 && n <= 20),
);
assert(seconds >= 1 && seconds <= 60);
const percentile = (values: number[]) => {
  const a = [...values].sort((a, b) => a - b);
  const p = (n: number) =>
    a[Math.min(a.length - 1, Math.ceil(n * a.length) - 1)] ?? 0;
  return {
    count: a.length,
    p50: p(0.5),
    p95: p(0.95),
    p99: p(0.99),
    max: p(1),
  };
};
const games = Object.keys(catalog) as Id[];
const results = [];
let machine: unknown;
for (const count of tiers) {
  const child = fork(
    new URL("../tests/fixtures/multiplayer-load-server.ts", import.meta.url),
    [],
    { silent: true },
  );
  let stderr = "";
  child.stderr?.on("data", (d) => {
    stderr += d;
  });
  const message = () =>
    new Promise<any>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error("server IPC timeout: " + stderr)),
        15000,
      );
      const onExit = () => {
        clearTimeout(timer);
        reject(Error("server exited: " + stderr));
      };
      child.once("exit", onExit).once("message", (m) => {
        clearTimeout(timer);
        child.off("exit", onExit);
        resolve(m);
      });
    });
  const clients: {
    s: Socket<Down, Up>;
    state?: Snapshot;
    code?: string;
    token?: string;
    cookie?: string;
  }[] = [];
  let disconnects = 0,
    unexpectedDisconnects = 0,
    leaks = 0,
    expectedClose = false;
  const req = async (c: (typeof clients)[number], m: Request) =>
    new Promise<Reply>((resolve, reject) =>
      c.s
        .timeout(5000)
        .emit("request", m, (e, r) => (e ? reject(e) : resolve(r))),
    );
  try {
    const ready = await message();
    machine = ready.machine;
    assert(
      /^http:\/\/127\.0\.0\.1:\d+$/.test(ready.url),
      "local-only safety guard",
    );
    async function connect(cookie?: string) {
      const s: Socket<Down, Up> = io(ready.url, {
        forceNew: true,
        reconnection: false,
        transports: [polling ? "polling" : "websocket"],
        extraHeaders: cookie ? { Cookie: cookie } : {},
      });
      const c: (typeof clients)[number] = { s, cookie };
      clients.push(c);
      s.on("state", (state) => {
        if (c.code && state.code !== c.code) leaks++;
        c.state = state;
      });
      s.on("disconnect", () => {
        disconnects++;
        if (!expectedClose) unexpectedDisconnects++;
      });
      await new Promise<void>((ok, no) =>
        s.once("connect", ok).once("connect_error", no),
      );
      return c;
    }
    let account = 0;
    const rooms = [];
    for (let r = 0; r < count; r++) {
      const game = games[r % games.length],
        n = Math.min(catalog[game].max, 100 - clients.length);
      const players = [];
      for (let seat = 0; seat < n; seat++) {
        const cookie =
          seat && r % 2 && seat % 2 ? undefined : ready.cookies[account++];
        const c = await connect(cookie);
        const entry = await req(
          c,
          seat
            ? { kind: "join", code: players[0].code, name: "guest_" + seat }
            : { kind: "create", game },
        );
        assert(!entry.error, entry.error);
        c.code = entry.code ?? players[0]?.code;
        c.token = entry.token;
        players.push(c);
      }
      await req(players[0], { kind: "sync" });
      const start = await req(players[0], {
        kind: "start",
        rev: players[0].state!.rev,
      });
      assert(!start.error, start.error);
      rooms.push({ game, players });
    }
    await sleep(50);
    const before = message();
    child.send({ kind: "metrics" });
    const initial = (await before).metrics;
    const reset = message();
    child.send({ kind: "reset" });
    await reset;
    const ack: number[] = [],
      fanout: number[] = [],
      errors: string[] = [];
    const actionCounts: Record<string, number> = {};
    const began = performance.now(),
      until = began + seconds * 1000;
    await Promise.all(
      rooms.map(async (room, index) => {
        await sleep(index * 5);
        while (performance.now() < until) {
          const cycle = performance.now();
          const p = room.players.find((p) => p.state?.table?.moves.length);
          if (p) {
            const moves = p.state!.table!.moves;
            const key = (
              moves.find((m) =>
                /^(score:|stand$|call$|check$|marketEnd|journeyEnd)/.test(
                  m.key,
                ),
              ) ?? moves[0]
            ).key;
            const rev = p.state!.rev;
            try {
              const at = performance.now();
              const response = await req(p, { kind: "move", key, rev });
              ack.push(performance.now() - at);
              if (response.error)
                errors.push(room.game + ": " + response.error);
              else {
                actionCounts[room.game] = (actionCounts[room.game] ?? 0) + 1;
                while (
                  room.players.some((c) => c.state!.rev < rev + 1) &&
                  performance.now() - at < 5000
                )
                  await sleep(1);
                if (room.players.some((c) => c.state!.rev < rev + 1))
                  errors.push("fanout timeout " + room.game);
                else fanout.push(performance.now() - at);
              }
            } catch (e) {
              errors.push(String(e));
            }
          } else if (room.players[0].state?.table?.result) {
            const c = room.players[0];
            const r = await req(c, { kind: "start", rev: c.state!.rev });
            if (r.error) errors.push(r.error);
          }
          await sleep(Math.max(0, 200 - (performance.now() - cycle)));
        }
      }),
    );
    const elapsed = (performance.now() - began) / 1000;
    const metric = message();
    child.send({ kind: "metrics" });
    const measured = (await metric).metrics;
    // Simultaneous offline/resume wave after the measured steady-state phase.
    let reconnects = 0;
    await Promise.all(
      rooms.map(async (room) => {
        const old = room.players.at(-1)!;
        old.s.removeAllListeners("disconnect");
        old.s.close();
        await sleep(20);
        const fresh = await connect(old.cookie);
        fresh.code = old.code;
        const r = await req(fresh, {
          kind: "resume",
          code: old.code,
          token: old.token,
        });
        if (r.error) errors.push("resume " + r.error);
        else reconnects++;
      }),
    );
    const sockets = rooms.reduce((n, r) => n + r.players.length, 0);
    results.push({
      rooms: count,
      sockets,
      transport: polling ? "polling" : "websocket",
      seconds: elapsed,
      actionsPerSecond: fanout.length / elapsed,
      ackMs: percentile(ack),
      allSeatsMs: percentile(fanout),
      actionCounts,
      errors,
      unexpectedDisconnects,
      wrongRoomSnapshots: leaks,
      reconnects,
      before: initial,
      server: measured,
    });
    process.stdout.write(JSON.stringify(results.at(-1)) + "\n");
    assert.equal(errors.length, 0);
    assert.equal(leaks, 0);
    assert.equal(unexpectedDisconnects, 0);
    assert.equal(reconnects, count);
  } finally {
    expectedClose = true;
    clients.forEach((c) => c.s.close());
    const exited = once(child, "exit");
    child.send({ kind: "stop" });
    const timer = setTimeout(() => child.kill("SIGKILL"), 10000).unref();
    await exited;
    clearTimeout(timer);
  }
}
console.log(JSON.stringify({ machine, results }, null, 2));
