import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Shed } from "../server/cards.ts";
import type { Down, Up, Request, Reply, Snapshot } from "../shared/games.ts";

test(
  "actual rooms: rank opt-in, stale-lineup guard, same-session reconnect, private receipt and voluntary rematch",
  { timeout: 30000 },
  async () => {
    const prior = start.one;
    start.one = (names) => {
      const g = new Shed(names, true);
      g.hands = [
        [4, 5],
        [14, 15],
      ];
      g.discard = [3];
      g.suit = 0;
      g.stock = [36, 35, 34, 33, 32, 31, 30];
      return g;
    };
    const inviteCode = randomBytes(32).toString("base64url");
    const { server, stop } = createApp({
      dbPath: ":memory:",
      signupInviteCode: inviteCode,
      grace: 550,
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    const origin = "http://127.0.0.1:" + address.port;
    const sockets: Socket<Down, Up>[] = [];
    async function register(username: string) {
      const res = await fetch(origin + "/api/register", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          password: "local fixture passphrase",
          inviteCode,
        }),
      });
      assert.equal(res.status, 201);
      return res.headers.get("set-cookie")!.split(";")[0];
    }
    async function connect(cookie?: string) {
      const socket: Socket<Down, Up> = io(origin, {
        forceNew: true,
        extraHeaders: cookie ? { Cookie: cookie } : {},
      });
      sockets.push(socket);
      let state: Snapshot;
      socket.on("state", (value) => {
        state = value;
      });
      await new Promise<void>((resolve) => socket.once("connect", resolve));
      const req = (m: Request) =>
        new Promise<Reply>((resolve) => socket.emit("request", m, resolve));
      return {
        socket,
        req,
        get state() {
          return state;
        },
        move: (key: string) => req({ kind: "move", key, rev: state.rev }),
      };
    }
    try {
      const cookie = await register("rank_host"),
        guestCookie = await register("rank_peer"),
        thirdCookie = await register("rank_third");
      const a = await connect(cookie),
        b = await connect(guestCookie),
        guest = await connect();
      const { code } = await a.req({ kind: "create", game: "one", name: "솔" });
      assert(code);
      const { token } = await b.req({ kind: "join", code, name: "달" });
      assert(token);
      assert.equal(a.state.rank?.mode, "normal");
      await b.req({ kind: "sync" });
      assert.match(
        (await b.req({ kind: "rankMode", mode: "ranked", rev: b.state.rev }))
          .error ?? "",
        /방장/,
      );
      await a.req({ kind: "sync" });
      assert(
        !(await a.req({ kind: "rankMode", mode: "ranked", rev: a.state.rev }))
          .error,
      );
      assert.deepEqual(a.state.rank?.ready, [true, false]);
      const stale = a.state.rev;
      assert(!(await guest.req({ kind: "join", code, name: "손님" })).error);
      await a.req({ kind: "sync" });
      assert.equal(a.state.rank?.eligible, false);
      assert.equal(a.state.rank?.seats[2], null);
      assert.deepEqual(a.state.rank?.ready, [false, false, false]);
      assert(
        (await b.req({ kind: "rankReady", ready: true, rev: stale })).error,
      );
      assert((await a.req({ kind: "start", rev: a.state.rev })).error);
      assert(!(await guest.req({ kind: "leave" })).error);
      await a.req({ kind: "sync" });
      await b.req({ kind: "sync" });
      const current = a.state.rev;
      const responses = await Promise.all([
        a.req({ kind: "rankReady", ready: true, rev: current }),
        b.req({ kind: "rankReady", ready: true, rev: current }),
      ]);
      assert(responses.every((r) => !r.error));
      await a.req({ kind: "sync" });
      assert.deepEqual(a.state.rank?.ready, [true, true]);
      assert(!(await a.req({ kind: "start", rev: a.state.rev })).error);
      const matchId = a.state.rank?.matchId;
      assert(matchId);
      assert.equal(a.state.rank?.seats[0]?.tier, "unplaced");
      assert((await a.req({ kind: "cancel", rev: a.state.rev })).error);
      assert(!(await a.move("card:4")).error);
      assert(!(await a.move(a.state.table!.shedding!.calls![0].key)).error);
      b.socket.close();
      const resumed = await connect(guestCookie);
      assert(!(await resumed.req({ kind: "resume", code, token })).error);
      assert.equal(resumed.state.me, 1);
      assert.equal(resumed.state.rank?.matchId, matchId);
      assert(!(await resumed.move("draw")).error);
      await a.req({ kind: "sync" });
      assert(!(await a.move("card:5")).error);
      assert.equal(a.state.rankResult?.xp, 30);
      assert.equal(a.state.rankResult?.after?.label, "배치 1/5");
      assert.equal(a.state.rankResult?.after?.rp, undefined);
      assert.equal(a.state.rankResult?.delta, undefined);
      assert.deepEqual(
        a.state.rankResult?.achievements.map((x) => x.id),
        ["one-last-card", "table-first"],
      );
      await resumed.req({ kind: "sync" });
      assert.equal(resumed.state.rankResult?.outcome, "loss");
      assert.equal(resumed.state.rankResult?.rank, null);
      assert.deepEqual(
        resumed.state.rankResult?.achievements.map((a) => a.id),
        ["table-first"],
      );
      assert.deepEqual(a.state.rank?.ready, [false, false]);
      assert((await a.req({ kind: "start", rev: a.state.rev })).error);
      assert.equal(
        (
          await fetch(origin + "/api/rank/results/" + matchId, {
            headers: { Cookie: thirdCookie },
          })
        ).status,
        404,
      );
      assert.equal(
        (
          await fetch(origin + "/api/rank/results/" + matchId, {
            headers: { Cookie: cookie },
          })
        ).status,
        200,
      );
      assert.equal((await fetch(origin + "/api/rank/me")).status, 401);
      assert.equal(
        (
          await fetch(origin + "/api/rank/preferences", {
            method: "POST",
            headers: {
              Cookie: cookie,
              Origin: "https://untrusted.invalid",
              "Content-Type": "application/json",
            },
            body: '{"friendsVisible":false}',
          })
        ).status,
        403,
      );
      await resumed.req({ kind: "sync" });
      const again = a.state.rev;
      assert(
        !(await a.req({ kind: "rankReady", ready: true, rev: again })).error,
      );
      assert(
        !(await resumed.req({ kind: "rankReady", ready: true, rev: again }))
          .error,
      );
      await a.req({ kind: "sync" });
      assert(!(await a.req({ kind: "start", rev: a.state.rev })).error);
      assert.notEqual(a.state.rank?.matchId, matchId);
      const voided = a.state.rank?.matchId;
      assert(!(await resumed.req({ kind: "leave" })).error);
      await a.req({ kind: "sync" });
      assert.match(a.state.notice ?? "", /공식 기권 결과가 없어/);
      assert.equal(
        (
          await fetch(origin + "/api/rank/results/" + voided, {
            headers: { Cookie: cookie },
          })
        ).status,
        404,
      );
      const personal = (await (
        await fetch(origin + "/api/rank/me?game=one", {
          headers: { Cookie: cookie },
        })
      ).json()) as { xp: number; stats: { matches: number } };
      assert.deepEqual([personal.xp, personal.stats.matches], [30, 1]);
    } finally {
      start.one = prior;
      sockets.forEach((s) => s.close());
      await stop();
      server.close();
    }
  },
);
