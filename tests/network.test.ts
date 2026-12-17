import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import type { Request, Reply, Snapshot, Up, Down } from "../shared/games.ts";
import { createApp } from "../server/app.ts";

test(
  "room codes, private snapshots, replay/turn guards, reconnect and cleanup",
  { timeout: 10000 },
  async () => {
    const { server, stop } = createApp({ grace: 500, dbPath: ":memory:" });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    assert(addr && typeof addr === "object");
    const port = addr.port;
    const sockets: Socket<Down, Up>[] = [];
    async function client() {
      const socket: Socket<Down, Up> = io("http://127.0.0.1:" + port, {
        forceNew: true,
      });
      sockets.push(socket);
      let state: Snapshot;
      socket.on("state", (s) => (state = s));
      await new Promise<void>((ok) => socket.once("connect", ok));
      const req = (m: Request) =>
        new Promise<Reply>((ok) => socket.emit("request", m, ok));
      return {
        socket,
        req,
        get state() {
          return state;
        },
      };
    }
    try {
      const a = await client(),
        b = await client(),
        c = await client();
      const { code, token } = await a.req({
        kind: "create",
        name: "A",
        game: "one",
      });
      assert(code && token);
      assert(!JSON.stringify(a.state).includes(token));
      assert((await b.req({ kind: "join", name: "A", code })).error);
      const second = await b.req({ kind: "join", name: "B", code });
      assert(second.token);
      assert((await b.req({ kind: "start", rev: b.state.rev })).error);
      await a.req({ kind: "sync" });
      assert(!(await a.req({ kind: "start", rev: a.state.rev })).error);
      await b.req({ kind: "sync" });
      const rev = a.state.rev;
      const hand = b.state.table!.hand;
      assert(
        hand?.length === 7 &&
          a.state.table!.hand!.every((c) => !hand.includes(c)),
      );
      assert(!JSON.stringify(b.state).includes("stock"));
      assert((await b.req({ kind: "move", key: "draw", rev })).error);
      assert(!(await a.req({ kind: "move", key: "draw", rev })).error);
      assert((await a.req({ kind: "move", key: "draw", rev })).error);
      b.socket.close();
      assert((await c.req({ kind: "resume", code, token: "forged" })).error);
      assert(
        !(await c.req({ kind: "resume", code, token: second.token })).error,
      );
      assert.deepEqual(c.state.table?.hand, hand);
      assert.equal(c.state.me, 1);
      assert.equal(c.state.rev, rev + 1);
      a.socket.close();
      await new Promise((ok) => setTimeout(ok, 1200));
      assert.equal(c.state.host, 0);
      assert.equal(c.state.players.length, 1);
      assert(!c.state.table);
    } finally {
      sockets.forEach((s) => s.close());
      await stop();
    }
  },
);
