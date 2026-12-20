import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { io } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Stud } from "../server/stud.ts";
import type { Request, Reply, Snapshot } from "../shared/games.ts";

for (const n of [2, 3, 6])
  test(`Stud real ${n} clients: hand result is not final, chip carryover, resume and full match`, async () => {
    const original = start.stud;
    let engine: Stud;
    start.stud = (names) => {
      engine = new Stud(names);
      engine.handNumber = 25;
      return engine;
    };
    const inviteCode = "stud-local-testing-invite-code-12345";
    const { server, stop } = createApp({
      dbPath: ":memory:",
      signupInviteCode: inviteCode,
    });
    const sockets: ReturnType<typeof io>[] = [];
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const origin =
      "http://127.0.0.1:" + (server.address() as { port: number }).port;
    const clients: Awaited<ReturnType<typeof connect>>[] = [];
    async function connect(cookie?: string) {
      const socket = io(origin, {
        forceNew: true,
        transports: ["websocket"],
        extraHeaders: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
      });
      sockets.push(socket);
      let state: Snapshot;
      socket.on("state", (s) => (state = s));
      await new Promise<void>((ok, no) => {
        socket.once("connect", ok);
        socket.once("connect_error", no);
      });
      return {
        socket,
        get state() {
          return state;
        },
        send: (m: Request) =>
          socket.timeout(3000).emitWithAck("request", m) as Promise<Reply>,
      };
    }
    try {
      const reg = await fetch(origin + "/api/register", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "stud_host",
          password: "local testing password",
          inviteCode,
        }),
      });
      assert.equal(reg.status, 201);
      const cookie = reg.headers.get("set-cookie")!.split(";")[0];
      clients.push(await connect(cookie));
      const host = clients[0];
      const seat = await host.send({
        kind: "create",
        game: "stud",
        name: "호스트",
      });
      assert(seat.code);
      const seats = [seat];
      let peerCookie = "";
      for (let i = 1; i < n; i++) {
        if (n === 2) {
          const res = await fetch(origin + "/api/register", {
            method: "POST",
            headers: { Origin: origin, "Content-Type": "application/json" },
            body: JSON.stringify({
              username: "stud_peer",
              password: "local testing password",
              inviteCode,
            }),
          });
          assert.equal(res.status, 201);
          peerCookie = res.headers.get("set-cookie")!.split(";")[0];
        }
        const c = await connect(peerCookie || undefined);
        clients.push(c);
        seats.push(
          await c.send({ kind: "join", code: seat.code, name: "손님" + i }),
        );
      }
      await host.send({ kind: "sync" });
      if (n === 2) {
        assert(
          !(
            await host.send({
              kind: "rankMode",
              mode: "ranked",
              rev: host.state.rev,
            })
          ).error,
        );
        for (const c of clients) {
          await c.send({ kind: "sync" });
          assert(
            !(
              await c.send({ kind: "rankReady", ready: true, rev: c.state.rev })
            ).error,
          );
        }
      }
      await host.send({ kind: "sync" });
      assert(!(await host.send({ kind: "start", rev: host.state.rev })).error);
      let rounds = 0;
      for (let k = 0; !engine!.result && k < 9000; k++) {
        await sleep(110);
        const seatIndex = engine!.turn,
          c = clients[seatIndex];
        await c.send({ kind: "sync" });
        const t = c.state.table!;
        assert(!c.state.rankResult); // guests use normal match, not per-hand rankings
        if (t.stud?.between) {
          rounds++;
          assert(!t.result);
          assert.equal(
            engine!.chips.reduce((a, b) => a + b, 0),
            40 * n,
          );
          if (rounds === 1) {
            const remote = clients[1];
            remote.socket.close();
            const re = await connect(peerCookie || undefined);
            clients[1] = re;
            assert(
              !(
                await re.send({
                  kind: "resume",
                  code: seats[1].code!,
                  token: seats[1].token!,
                })
              ).error,
            );
            assert.equal(re.state.table!.stud!.handNumber, engine!.handNumber);
          }
        }
        const actor = clients[engine!.turn];
        await actor.send({ kind: "sync" });
        const m = actor.state.table!.moves[0];
        assert(m);
        const response = await actor.send({
          kind: "move",
          key: m.key,
          rev: actor.state.rev,
        });
        assert(!response.error, response.error);
      }
      assert(engine!.result);
      assert(rounds > 0);
      assert.equal(engine!.chips.filter((c) => c > 0).length, 1);
      for (const c of clients) {
        await c.send({ kind: "sync" });
        assert(c.state.table!.result);
        assert.equal(
          c.state.table!.finalOutcomes?.filter((o) => o === "win").length,
          1,
        );
      }
      if (n === 2) {
        assert(clients[1].state.rankResult);
        for (let i = 0; i < 3; i++) await clients[1].send({ kind: "sync" });
        const profile = await (
          await fetch(origin + "/api/rank/me?game=stud", {
            headers: { Cookie: peerCookie },
          })
        ).json();
        assert.equal(profile.stats.matches, 1);
      }
    } finally {
      sockets.forEach((s) => s.close());
      await stop();
      start.stud = original;
    }
  });
