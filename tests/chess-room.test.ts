import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { ChessTable } from "../server/chess.ts";
import type { Down, Up, Request, Reply, Snapshot } from "../shared/games.ts";

test(
  "chess actual rooms: host clock permission, reconnect clock, timeout, draw and resignation rank once",
  { timeout: 30000 },
  async () => {
    let offset = 0;
    const previous = start.chess;
    start.chess = (names) =>
      new ChessTable(names, undefined, () => performance.now() + offset);
    const signupInviteCode = randomBytes(32).toString("base64url");
    const { server, stop } = createApp({
      dbPath: ":memory:",
      signupInviteCode,
      grace: 1000,
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    const origin = `http://127.0.0.1:${address.port}`;
    const sockets: Socket<Down, Up>[] = [];
    async function register(username: string) {
      const res = await fetch(origin + "/api/register", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          password: "chess test password 123",
          inviteCode: signupInviteCode,
        }),
      });
      assert.equal(res.status, 201);
      return res.headers.get("set-cookie")!.split(";")[0];
    }
    async function connect(cookie: string) {
      const socket: Socket<Down, Up> = io(origin, {
        forceNew: true,
        extraHeaders: { Cookie: cookie },
      });
      sockets.push(socket);
      let state: Snapshot;
      socket.on("state", (s) => (state = s));
      await new Promise<void>((resolve) => socket.once("connect", resolve));
      const raw = (m: Request) =>
        new Promise<Reply>((r) => socket.emit("request", m, r));
      return {
        socket,
        raw,
        get state() {
          return state;
        },
        async req(m: Request) {
          await raw({ kind: "sync" });
          return raw({ ...m, rev: state.rev });
        },
      };
    }
    try {
      const ca = await register("chess_host"),
        cb = await register("chess_guest");
      const a = await connect(ca);
      let b = await connect(cb);
      const created = await a.raw({ kind: "create", game: "chess" });
      assert(created.code);
      const joined = await b.raw({ kind: "join", code: created.code });
      assert(joined.token);
      assert((await b.req({ kind: "chessClock", chessClock: "3+2" })).error);
      assert(!(await a.req({ kind: "chessClock", chessClock: "3+2" })).error);
      assert(!(await a.req({ kind: "rankMode", mode: "ranked" })).error);
      async function begin() {
        assert(!(await a.req({ kind: "rankReady", ready: true })).error);
        assert(!(await b.req({ kind: "rankReady", ready: true })).error);
        assert(!(await a.req({ kind: "start" })).error);
      }
      await begin();
      assert.equal(a.state.table?.chessControl?.preset, "3+2");
      assert(
        (await a.req({ kind: "chessClock", chessClock: "unlimited" })).error,
      );
      offset += 1000;
      b.socket.close();
      await new Promise((r) => setTimeout(r, 40));
      b = await connect(cb);
      assert(
        !(
          await b.raw({
            kind: "resume",
            code: created.code,
            token: joined.token,
          })
        ).error,
      );
      assert(b.state.table!.chessControl!.remaining[0] < 179100);
      offset += 179010;
      await a.raw({ kind: "sync" });
      await new Promise((r) => setTimeout(r, 60));
      await a.raw({ kind: "sync" });
      await b.raw({ kind: "sync" });
      assert.match(a.state.table?.result ?? "", /시간 초과/);
      assert.equal(b.state.rankResult?.outcome, "win");
      assert.equal(a.state.rankResult?.xp, 30);
      const first = a.state.rank?.matchId;
      await begin();
      assert(!(await b.req({ kind: "move", key: "chessResign" })).error);
      await a.raw({ kind: "sync" });
      await b.raw({ kind: "sync" });
      assert.equal(a.state.rankResult?.outcome, "win");
      assert.equal(b.state.rankResult?.outcome, "loss");
      assert.equal(b.state.rankResult?.xp, 0);
      const second = a.state.rank?.matchId;
      assert.notEqual(first, second);
      assert((await b.req({ kind: "move", key: "chessResign" })).error);
      await begin();
      assert(!(await a.req({ kind: "move", key: "put:52:36" })).error);
      assert(!(await b.req({ kind: "move", key: "put:12:28" })).error);
      assert(!(await b.req({ kind: "move", key: "chessOffer" })).error);
      assert((await b.req({ kind: "move", key: "chessAccept:1" })).error);
      assert(!(await a.req({ kind: "move", key: "chessAccept:1" })).error);
      await b.raw({ kind: "sync" });
      assert.equal(a.state.rankResult?.outcome, "draw");
      assert.equal(b.state.rankResult?.outcome, "draw");
      for (let i = 0; i < 3; i++) {
        await a.raw({ kind: "sync" });
        await b.raw({ kind: "sync" });
      }
      const profile = (await (
        await fetch(origin + "/api/rank/me?game=chess", {
          headers: { Cookie: cb },
        })
      ).json()) as { xp: number; stats: { matches: number } };
      assert.equal(profile.stats.matches, 3);
      assert.equal(profile.xp, 60);
    } finally {
      start.chess = previous;
      sockets.forEach((s) => s.close());
      await stop();
      server.close();
    }
  },
);

// Keep the production room timer and real sockets; shorten only this test engine.
test(
  "chess timeout publishes without any client request and only settles once",
  { timeout: 10000 },
  async () => {
    const previous = start.chess;
    start.chess = (names) => {
      let shift = 0;
      const game = new ChessTable(
        names,
        undefined,
        () => performance.now() + shift,
      );
      const set = game.setClock.bind(game);
      game.setClock = (preset) => {
        set(preset);
        shift = 179750;
      };
      return game;
    };
    const invite = randomBytes(32).toString("base64url");
    const { server, stop } = createApp({
      dbPath: ":memory:",
      signupInviteCode: invite,
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    assert(addr && typeof addr === "object");
    const origin = `http://127.0.0.1:${addr.port}`;
    const clients: Socket<Down, Up>[] = [];
    try {
      async function connect(name: string) {
        const res = await fetch(origin + "/api/register", {
          method: "POST",
          headers: { Origin: origin, "Content-Type": "application/json" },
          body: JSON.stringify({
            username: name,
            password: "test chess clock passphrase",
            inviteCode: invite,
          }),
        });
        assert.equal(res.status, 201);
        const socket: Socket<Down, Up> = io(origin, {
          forceNew: true,
          extraHeaders: {
            Cookie: res.headers.get("set-cookie")!.split(";")[0],
          },
        });
        clients.push(socket);
        let state: Snapshot;
        socket.on("state", (s) => (state = s));
        await new Promise<void>((resolve) => socket.once("connect", resolve));
        return {
          socket,
          get state() {
            return state;
          },
          raw: (m: Request) =>
            new Promise<Reply>((r) => socket.emit("request", m, r)),
          req: (m: Request) =>
            new Promise<Reply>((r) =>
              socket.emit("request", { ...m, rev: state.rev }, r),
            ),
        };
      }
      const a = await connect("clock_first"),
        b = await connect("clock_second");
      const room = await a.raw({ kind: "create", game: "chess" });
      assert(room.code);
      assert(!(await b.raw({ kind: "join", code: room.code })).error);
      await a.raw({ kind: "sync" });
      assert(!(await a.req({ kind: "chessClock", chessClock: "3+2" })).error);
      const seen: number[] = [];
      b.socket.on("state", (s) => {
        if (s.table?.result) seen.push(s.rev);
      });
      assert(!(await a.req({ kind: "start" })).error);
      await new Promise((r) => setTimeout(r, 700));
      assert.match(b.state.table?.result ?? "", /시간 초과/);
      assert.equal(b.state.table?.outcome, "win");
      assert.equal(seen.length, 1);
      await new Promise((r) => setTimeout(r, 350));
      assert.equal(seen.length, 1);
    } finally {
      start.chess = previous;
      clients.forEach((s) => s.close());
      await stop();
    }
  },
);
