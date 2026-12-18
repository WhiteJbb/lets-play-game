import test from "node:test";
import { once } from "node:events";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { catalog, type Id } from "../shared/games.ts";
import { multiplayerFixture, settled } from "./fixtures/multiplayer.ts";

test(
  "all 16 games: isolated mixed rooms, real moves, simultaneous/replayed requests and private reconnect",
  { timeout: 30000 },
  async () => {
    const f = await multiplayerFixture(100);
    try {
      let user = 0;
      const rooms = [];
      // All games coexist, alternating authenticated and guest seats.
      for (const game of Object.keys(catalog) as Id[]) {
        const n = catalog[game].min;
        rooms.push(await f.room(game, n, user, true));
        user += n;
      }
      const outsider = await f.connect();
      assert((await outsider.req({ kind: "create", game: "one" })).error);
      for (const room of rooms) {
        const { players, code, tokens } = room;
        for (const p of players) {
          assert.equal(p.state.code, code);
          assert.deepEqual([...p.seenCodes], [code]);
          for (const token of tokens)
            assert(!JSON.stringify(p.state).includes(token));
          assert(!("stock" in p.state.table!));
          assert(!("hands" in p.state.table!));
        }
        assert(
          (await outsider.req({ kind: "resume", code, token: "forged" })).error,
        );
        const original = players[0].state.rev;
        const actor = players.find((p) => p.state.table!.moves.length);
        assert(actor, room.game + " has an opening move");
        const key = actor.state.table!.moves[0].key;
        const moves = await Promise.all([
          actor.req({ kind: "move", key, rev: original }),
          actor.req({ kind: "move", key, rev: original }),
        ]);
        assert.equal(
          moves.filter((r) => !r.error).length,
          1,
          room.game + " duplicate must commit exactly once",
        );
        await settled(players);
        assert.equal(players[0].state.rev, original + 1);
        // A stale old decision remains invalid even when delayed after broadcast.
        await sleep(3);
        assert((await actor.req({ kind: "move", key, rev: original })).error);
        for (const p of players) assert.deepEqual([...p.seenCodes], [code]);
        const guest = players.find((p) => p.user === undefined)!;
        const seat = guest.state.me;
        const hand = guest.state.table!.hand;
        guest.socket.close();
        await sleep(5);
        const replacement = await f.connect();
        assert(
          !(
            await replacement.req({ kind: "resume", code, token: tokens[seat] })
          ).error,
        );
        assert.equal(replacement.state.me, seat);
        assert.deepEqual(replacement.state.table!.hand, hand);
        // Member resume requires the original account, not just its bearer seat token.
        assert(
          (await outsider.req({ kind: "resume", code, token: tokens[0] }))
            .reauth,
        );
        assert.equal(replacement.state.code, code);
      }
      assert.equal(outsider.events, 0);
    } finally {
      await f.stop();
    }
  },
);

test("sync and stale requests respond only to requester; duplicate tabs lose authority; guests cannot host", async () => {
  const f = await multiplayerFixture(4);
  try {
    const {
      players: [a, b],
      code,
      tokens,
    } = await f.room("one", 2, 0);
    const peerCount = b.events;
    await a.req({ kind: "sync" });
    await a.req({ kind: "move", key: "draw", rev: -1 });
    await sleep(20);
    assert.equal(
      b.events,
      peerCount,
      "resync must not fan out to innocent peers",
    );
    const duplicate = await f.connect(0);
    assert((await duplicate.req({ kind: "join", code })).error);
    assert(
      !(await duplicate.req({ kind: "resume", code, token: tokens[0] })).error,
    );
    assert(
      (await a.req({ kind: "move", key: "draw", rev: duplicate.state.rev }))
        .error,
    );
    a.socket.close();
    await sleep(10);
    await duplicate.req({ kind: "sync" });
    assert.equal(
      duplicate.state.players[0].online,
      true,
      "old disconnect must not evict new transport",
    );
    // Test same-account room-code recovery without saved browser token.
    duplicate.socket.close();
    await sleep(10);
    const fresh = await f.connect(0, "polling");
    const recovered = await fresh.req({ kind: "join", code });
    assert(!recovered.error, recovered.error);
    assert.notEqual(recovered.token, tokens[0]);
    const revoked = await f.connect(0);
    assert(
      (await revoked.req({ kind: "resume", code, token: tokens[0] })).error,
    );
    assert.equal(fresh.state.me, 0);
  } finally {
    await f.stop();
  }
});

test("out-of-turn simultaneous actions do not cross rooms; flood limiter recovers", async () => {
  const f = await multiplayerFixture(6);
  try {
    const r1 = await f.room("gomoku", 2, 0),
      r2 = await f.room("gomoku", 2, 2);
    const rev = r1.players[0].state.rev;
    const key = r1.players[0].state.table!.moves[0].key;
    const responses = await Promise.all(
      r1.players.map((p) => p.req({ kind: "move", key, rev })),
    );
    assert.equal(responses.filter((r) => !r.error).length, 1);
    await settled(r1.players);
    assert.equal(r2.players[0].state.rev, rev);
    const burst = await Promise.all(
      Array.from({ length: 65 }, () => r1.players[0].req({ kind: "sync" })),
    );
    assert(burst.some((r) => r.error?.includes("너무 빨라요")));
    await sleep(100);
    assert(!(await r1.players[0].req({ kind: "sync" })).error);
  } finally {
    await f.stop();
  }
});

test(
  "ordered TCP jitter and abrupt transport loss preserve state; stale retry is not replayed",
  { timeout: 15000 },
  async () => {
    const { createServer, connect } = await import("node:net");
    const f = await multiplayerFixture(2);
    const tunnels: import("node:net").Socket[] = [];
    const upstream = new URL(f.url);
    let chunk = 0;
    const proxy = createServer((down) => {
      const up = connect(Number(upstream.port), "127.0.0.1");
      tunnels.push(down, up);
      down.on("error", () => {});
      up.on("error", () => {});
      // Delays actual loopback TCP data, preserving byte order in each direction.
      async function relay(
        source: import("node:net").Socket,
        target: import("node:net").Socket,
      ) {
        try {
          for await (const bytes of source) {
            await sleep([5, 35, 15, 60][chunk++ % 4]);
            if (!target.destroyed) target.write(bytes);
          }
        } catch {
        } finally {
          target.destroy();
        }
      }
      void relay(down, up);
      void relay(up, down);
    });
    try {
      proxy.listen(0, "127.0.0.1");
      await once(proxy, "listening");
      const address = proxy.address();
      assert(address && typeof address === "object");
      const endpoint = "http://127.0.0.1:" + address.port;
      const a = await f.connect(0, "websocket", endpoint),
        b = await f.connect(1, "websocket", endpoint);
      const { code, token } = await a.req({ kind: "create", game: "gomoku" });
      assert(code && token);
      assert(!(await b.req({ kind: "join", code })).error);
      await a.req({ kind: "sync" });
      assert(!(await a.req({ kind: "start", rev: a.state.rev })).error);
      await settled([a, b]);
      const rev = a.state.rev,
        key = a.state.table!.moves[0].key;
      assert(!(await a.req({ kind: "move", rev, key })).error);
      await settled([a, b]);
      const cells = a.state.table!.grid;
      // Destroy sockets below the client, not a leave command. Seat remains reserved.
      const disconnected = new Promise<void>((ok) =>
        a.socket.once("disconnect", () => ok()),
      );
      tunnels[0].destroy();
      tunnels[1].destroy();
      await disconnected;
      const replacement = await f.connect(0, "websocket", endpoint);
      assert(!(await replacement.req({ kind: "resume", code, token })).error);
      assert.deepEqual(replacement.state.table!.grid, cells);
      assert((await replacement.req({ kind: "move", rev, key })).error);
      assert.equal(replacement.state.rev, rev + 1);
    } finally {
      tunnels.forEach((t) => t.destroy());
      await new Promise<void>((ok) => proxy.close(() => ok()));
      await f.stop();
    }
  },
);
