import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import type { Request, Reply, Snapshot, Up, Down } from "../shared/games.ts";
import { createApp } from "../server/app.ts";
import { cardNotAllowed } from "../shared/card-hints.ts";

test(
  "room codes, private snapshots, replay/turn guards, reconnect and cleanup",
  { timeout: 10000 },
  async () => {
    const signupInviteCode = randomBytes(32).toString("base64url");
    const { server, stop } = createApp({
      grace: 500,
      dbPath: ":memory:",
      signupInviteCode,
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    assert(addr && typeof addr === "object");
    const url = "http://127.0.0.1:" + addr.port;
    const sockets: Socket<Down, Up>[] = [];
    async function client(cookie?: string) {
      const socket: Socket<Down, Up> = io(url, {
        forceNew: true,
        extraHeaders: cookie ? { Cookie: cookie } : {},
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
      const registration = await fetch(url + "/api/register", {
        method: "POST",
        headers: { Origin: url, "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "host",
          password: "host test passphrase",
          inviteCode: signupInviteCode,
        }),
      });
      assert.equal(registration.status, 201);
      const cookie = registration.headers.get("set-cookie")?.split(";")[0];
      assert(cookie);
      assert.equal(
        (
          await fetch(url + "/api/account/nickname", {
            method: "POST",
            headers: {
              Origin: url,
              Cookie: cookie,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ displayName: "A" }),
          })
        ).status,
        200,
      );
      const a = await client(cookie),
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
      assert.equal(b.state.cardHints, true);
      assert.match(
        (
          await b.req({
            kind: "cardHints",
            rev: b.state.rev,
            cardHints: false,
          })
        ).error ?? "",
        /방장만/,
      );
      assert((await b.req({ kind: "start", rev: b.state.rev })).error);
      await a.req({ kind: "sync" });
      assert.equal(a.state.cardHints, true);
      assert(
        (
          await a.req({
            kind: "cardHints",
            rev: a.state.rev,
            cardHints: "false",
          } as unknown as Request)
        ).error,
      );
      assert(
        !(
          await a.req({
            kind: "cardHints",
            rev: a.state.rev,
            cardHints: false,
          })
        ).error,
      );
      assert(!(await a.req({ kind: "start", rev: a.state.rev })).error);
      await b.req({ kind: "sync" });
      const rev = a.state.rev;
      assert.equal(a.state.cardHints, false);
      assert.equal(b.state.cardHints, false);
      assert(a.state.table?.moves.some(({ key }) => key === "draw"));
      assert(!a.state.table?.moves.some(({ key }) => key.startsWith("card:")));
      assert.equal(
        (await a.req({ kind: "move", key: "card:999", rev })).error,
        cardNotAllowed,
      );
      assert.equal(a.state.rev, rev);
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
      assert.equal(c.state.cardHints, false);
      assert.equal(c.state.rev, rev + 1);
      const offline = new Promise<void>((resolve) =>
        c.socket.on("state", (s) => {
          if (!s.players[0]?.online) resolve();
        }),
      );
      const closed = new Promise<string>((resolve) =>
        c.socket.once("gone", resolve),
      );
      a.socket.close();
      await offline;
      assert.equal(c.state.host, 0);
      assert.notEqual(c.state.host, c.state.me);
      assert((await c.req({ kind: "cancel", rev: c.state.rev })).error);
      assert(
        !(await c.req({ kind: "move", key: "draw", rev: c.state.rev })).error,
      );
      assert.match(await closed, /방이 닫혔어요/);
      assert(
        (await c.req({ kind: "resume", code, token: second.token })).error,
      );
    } finally {
      sockets.forEach((s) => s.close());
      await stop();
    }
  },
);
