import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Gomoku } from "../server/boards.ts";
import type { Down, Up, Request, Reply, Snapshot } from "../shared/games.ts";

test(
  "gomoku actual rooms: host clock permission, reconnect clock, timeout, rematch, ranked once and independent settings",
  { timeout: 30000 },
  async () => {
    let offset = 0;
    const previous = start.gomoku;
    start.gomoku = (names) =>
      new Gomoku(names, () => performance.now() + offset);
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
          password: "gomoku test password 123",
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
      const ca = await register("gomoku_host"),
        cb = await register("gomoku_guest");
      const a = await connect(ca);
      let b = await connect(cb);
      const created = await a.raw({ kind: "create", game: "gomoku" });
      assert(created.code);
      const joined = await b.raw({ kind: "join", code: created.code });
      assert(joined.token);
      assert((await b.req({ kind: "gomokuClock", gomokuClock: "3+2" })).error);
      assert(!(await a.req({ kind: "gomokuClock", gomokuClock: "3+2" })).error);
      assert(!(await a.req({ kind: "rankMode", mode: "ranked" })).error);
      async function begin() {
        assert(!(await a.req({ kind: "rankReady", ready: true })).error);
        assert(!(await b.req({ kind: "rankReady", ready: true })).error);
        assert(!(await a.req({ kind: "start" })).error);
      }
      await begin();
      assert.equal(a.state.table?.gomokuControl?.preset, "3+2");
      assert(
        (await a.req({ kind: "gomokuClock", gomokuClock: "unlimited" })).error,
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
      assert(b.state.table!.gomokuControl!.remaining[0] < 179100);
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
      assert(a.state.table!.gomokuControl!.remaining[0] > 179000);
      assert(!(await a.req({ kind: "move", key: "put:112" })).error);
      assert((await a.req({ kind: "move", key: "put:0" })).error);
      offset += 180010;
      await a.raw({ kind: "sync" });
      await b.raw({ kind: "sync" });
      await new Promise((r) => setTimeout(r, 60));
      await a.raw({ kind: "sync" });
      await b.raw({ kind: "sync" });
      assert.equal(a.state.rankResult?.outcome, "win");
      assert.equal(b.state.rankResult?.outcome, "loss");
      assert.notEqual(first, a.state.rank?.matchId);
      for (let i = 0; i < 3; i++) await a.raw({ kind: "sync" });
      const profile = await (
        await fetch(origin + "/api/rank/me?game=gomoku", {
          headers: { Cookie: ca },
        })
      ).json();
      assert.equal(profile.stats.matches, 2);
      assert(!(await a.req({ kind: "cancel" })).error);
      assert(
        !(await a.req({ kind: "gomokuClock", gomokuClock: "unlimited" })).error,
      );
      assert(
        (await a.req({ kind: "gomokuClock", gomokuClock: "bogus" as never }))
          .error,
      );
      assert((await a.req({ kind: "chessClock", chessClock: "5+0" })).error);
      await begin();
      assert.equal(a.state.table!.gomokuControl!.preset, "unlimited");
      offset += 99999999;
      await a.raw({ kind: "sync" });
      assert(!a.state.table?.result);
    } finally {
      start.gomoku = previous;
      sockets.forEach((s) => s.close());
      await stop();
      server.close();
    }
  },
);

// Keep the production room timer and real sockets; shorten only this test engine.
test(
  "gomoku timeout publishes without any client request and only settles once",
  { timeout: 10000 },
  async () => {
    const previous = start.gomoku;
    start.gomoku = (names) => {
      let shift = 0;
      const game = new Gomoku(names, () => performance.now() + shift);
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
            password: "test gomoku clock passphrase",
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
      const room = await a.raw({ kind: "create", game: "gomoku" });
      assert(room.code);
      assert(!(await b.raw({ kind: "join", code: room.code })).error);
      await a.raw({ kind: "sync" });
      assert(!(await a.req({ kind: "gomokuClock", gomokuClock: "3+2" })).error);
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
      // Cancel a live timed board, then start an unlimited one before its old
      // deadline. Its disposed timer must never settle the replacement match.
      assert(!(await a.req({ kind: "cancel" })).error);
      assert(!(await a.req({ kind: "start" })).error);
      assert(!(await a.req({ kind: "cancel" })).error);
      assert(
        !(await a.req({ kind: "gomokuClock", gomokuClock: "unlimited" })).error,
      );
      assert(!(await a.req({ kind: "start" })).error);
      seen.length = 0;
      await new Promise((r) => setTimeout(r, 700));
      assert(!a.state.table?.result);
      assert.equal(a.state.table?.gomokuControl?.preset, "unlimited");
      assert.equal(seen.length, 0);
    } finally {
      start.gomoku = previous;
      clients.forEach((s) => s.close());
      await stop();
    }
  },
);
