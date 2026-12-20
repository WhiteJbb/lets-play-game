import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { io } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Shed } from "../server/cards.ts";
import type { Request, Reply, Snapshot } from "../shared/games.ts";
test("OneCard20: real ranked3 seat elimination, resume/leave, winner recorded once", async () => {
  const prior = start.one;
  let game: Shed;
  start.one = (names) => {
    const g = (game = new Shed(names, true));
    g.hands = [Array.from({ length: 19 }, (_, i) => i), [20, 21], [33, 34]];
    g.discard = [53];
    g.stock = Array.from({ length: 54 }, (_, i) => i).filter(
      (c) => ![...g.hands.flat(), 53].includes(c),
    );
    g.suit = 0;
    return g;
  };
  const inviteCode = "local-onecard-elimination-code-1234";
  const { server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: inviteCode,
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const sockets: ReturnType<typeof io>[] = [];
  async function connect(cookie: string) {
    const socket = io(origin, {
      forceNew: true,
      transports: ["websocket"],
      extraHeaders: { Origin: origin, Cookie: cookie },
    });
    sockets.push(socket);
    let state: Snapshot;
    socket.on("state", (s) => (state = s));
    await new Promise<void>((res, rej) => {
      socket.once("connect", res);
      socket.once("connect_error", rej);
    });
    return {
      socket,
      get state() {
        return state;
      },
      send: (m: Request) =>
        socket.timeout(4000).emitWithAck("request", m) as Promise<Reply>,
    };
  }
  try {
    const cookies = [];
    for (let i = 0; i < 3; i++) {
      const r = await fetch(origin + "/api/register", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "elim_" + i,
          password: "local only elimination password",
          inviteCode,
        }),
      });
      assert.equal(r.status, 201);
      cookies.push(r.headers.get("set-cookie")!.split(";")[0]);
    }
    const [a, b, c] = await Promise.all(cookies.map(connect));
    const made = await a.send({ kind: "create", game: "one", name: "솔" });
    const code = made.code!;
    await b.send({ kind: "join", code, name: "달" });
    await c.send({ kind: "join", code, name: "별" });
    await a.send({ kind: "sync" });
    assert(
      !(await a.send({ kind: "rankMode", mode: "ranked", rev: a.state.rev }))
        .error,
    );
    for (const p of [a, b, c]) {
      await p.send({ kind: "sync" });
      assert(
        !(await p.send({ kind: "rankReady", ready: true, rev: p.state.rev }))
          .error,
      );
    }
    await a.send({ kind: "sync" });
    assert(!(await a.send({ kind: "start", rev: a.state.rev })).error);
    const matchId = a.state.rank?.matchId;
    assert(
      !(await a.send({ kind: "move", key: "draw", rev: a.state.rev })).error,
    );
    assert.equal(a.state.table!.stats[0].value, "20장 · 탈락");
    assert.equal(a.state.players[0].finished, true);
    assert(!a.state.table!.result);
    assert(!a.state.table!.moves.length);
    a.socket.close();
    const resumed = await connect(cookies[0]);
    assert(
      !(await resumed.send({ kind: "resume", code, token: made.token! })).error,
    );
    assert(!resumed.state.table!.moves.length);
    assert(!(await resumed.send({ kind: "leave" })).error);
    await b.send({ kind: "sync" });
    assert(b.state.table);
    assert(b.state.players[0].departed);
    assert.equal(b.state.rank?.matchId, matchId);
    // Remaining players continue via genuine requests and the normal declaration gate.
    game!.suit = 1; // Deterministic fixture; no client path exposes this state.
    assert(
      !(await b.send({ kind: "move", key: "card:20", rev: b.state.rev })).error,
    );
    const key = b.state.table!.shedding!.calls!.find(
      (x) => x.target === 1,
    )!.key;
    assert(!(await b.send({ kind: "move", key, rev: b.state.rev })).error);
    await c.send({ kind: "sync" });
    assert(
      !(await c.send({ kind: "move", key: "draw", rev: c.state.rev })).error,
    );
    await b.send({ kind: "sync" });
    assert(
      !(await b.send({ kind: "move", key: "card:21", rev: b.state.rev })).error,
    );
    assert.equal(b.state.rankResult?.outcome, "win");
    assert.equal(b.state.rankResult?.xp, 30);
    assert.deepEqual(b.state.table?.finalOutcomes, ["loss", "win", "loss"]);
    const receipt = JSON.stringify(b.state.rankResult);
    assert(
      (await b.send({ kind: "move", key: "card:21", rev: b.state.rev })).error,
    );
    await b.send({ kind: "sync" });
    assert.equal(JSON.stringify(b.state.rankResult), receipt);
  } finally {
    for (const s of sockets) s.close();
    await stop();
    start.one = prior;
  }
});
