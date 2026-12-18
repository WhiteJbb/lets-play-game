import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { JourneyCity } from "../server/journey-city.ts";
import { JOURNEY_TEST_EVENTS } from "../shared/journey-content.ts";
import type { Down, Reply, Request, Snapshot, Up } from "../shared/games.ts";

test(
  "Journey live six-seat room: same-seat reconnect, retained private card and path, duplicate request cannot repeat money or cards",
  { timeout: 20000 },
  async () => {
    const previous = start.journey;
    const faces = [2, 4, 4, 4, 4, 4, 10];
    start.journey = (names) =>
      new JourneyCity(names, {
        random: (min, max) =>
          min === 1 && max === 11 ? (faces.shift() ?? 4) : min,
        events: JOURNEY_TEST_EVENTS.filter((e) => e.id === "repair-cover"),
        starter: true,
        checkpoints: false,
      });
    const invite = randomBytes(32).toString("base64url");
    const { server, stop } = createApp({
      dbPath: ":memory:",
      signupInviteCode: invite,
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    assert(addr && typeof addr === "object");
    const origin = "http://127.0.0.1:" + addr.port;
    const sockets: Socket<Down, Up>[] = [];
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
        move: (key: string, rev = state.rev) => req({ kind: "move", rev, key }),
      };
    }
    try {
      const registration = await fetch(origin + "/api/register", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "journey_host",
          password: "test long passphrase",
          inviteCode: invite,
        }),
      });
      assert.equal(registration.status, 201);
      const cookie = registration.headers.get("set-cookie")!.split(";")[0];
      const host = await connect(cookie);
      const { code, token } = await host.req({
        kind: "create",
        game: "journey",
        name: "솔",
      });
      assert(code && token);
      const friends = [];
      for (let i = 0; i < 5; i++) {
        const peer = await connect();
        assert(
          (await peer.req({ kind: "join", code, name: "친구" + i })).token,
        );
        friends.push(peer);
      }
      assert.equal(host.state.players.length, 6);
      assert(!(await host.req({ kind: "start", rev: host.state.rev })).error);
      assert(!host.state.table?.journey);
      assert(host.state.table?.journeyCity);
      assert(!(await host.move("journeyPath:A")).error);
      const rev = host.state.rev;
      assert(!(await host.move("journeyRoll", rev)).error);
      const snapshot = host.state.table!.journeyCity!;
      assert.equal(snapshot.players[0].position, "J1-A02");
      assert.equal(snapshot.cards.length, 1);
      assert.equal(snapshot.cards[0].title, "수리비 보장권");
      assert((await host.move("journeyRoll", rev)).error);
      await friends[0].req({ kind: "sync" });
      const remote = friends[0].state.table!.journeyCity!;
      assert.equal(remote.players[0].handCount, 1);
      assert.equal(remote.cards.length, 0);
      assert.deepEqual(remote.movement, snapshot.movement);
      assert(!JSON.stringify(remote).includes(snapshot.cards[0].id));
      host.socket.close();
      const resumed = await connect(cookie);
      assert(!(await resumed.req({ kind: "resume", code, token })).error);
      assert.equal(resumed.state.me, 0);
      assert.deepEqual(resumed.state.table!.journeyCity!.cards, snapshot.cards);
      for (const peer of friends) {
        await peer.req({ kind: "sync" });
        assert(!(await peer.move("journeyPath:B")).error);
        assert(!(await peer.move("journeyRoll")).error);
      }
      await resumed.req({ kind: "sync" });
      assert(!(await resumed.move("journeyRoll")).error);
      const next = resumed.state.table!.journeyCity!;
      assert.equal(next.pending?.kind, "job");
      assert.equal(next.players[0].cash, 2800);
      assert.equal(next.players[0].position, "J1-C06");
      assert.deepEqual(
        next
          .movement!.cues.filter((c) => c.kind === "salary")
          .map((c) => c.amount),
        [400, 400],
      );
      resumed.socket.close();
      const again = await connect(cookie);
      assert(!(await again.req({ kind: "resume", code, token })).error);
      assert.deepEqual(again.state.table?.journeyCity, next);
      const blind = again.state.table!.journeyCity!.pending!.options;
      assert.equal(blind.length, 2);
      assert.doesNotMatch(
        JSON.stringify(blind),
        /정비사|사진사|mechanic|photographer|급여/,
      );
      assert(!again.state.table!.journeyCity!.players[0].job);
      assert((await again.move("journeyPick:mechanic")).error);
      const oldRev = again.state.rev;
      assert(!(await again.move(blind[0].key)).error);
      assert.equal(again.state.table!.journeyCity!.pending?.kind, "job-reveal");
      assert.equal(again.state.table!.journeyCity!.players[0].salary, 430);
      const gained = again.state.table!.journeyCity!.cards.filter(
        (card) => card.kind === "job",
      );
      assert.equal(gained.length, 1);
      assert((await again.move(blind[0].key, oldRev)).error);
      again.socket.close();
      const revealed = await connect(cookie);
      assert(!(await revealed.req({ kind: "resume", code, token })).error);
      assert.deepEqual(
        revealed.state.table!.journeyCity!.cards.filter(
          (card) => card.kind === "job",
        ),
        gained,
      );
      assert((await revealed.move(blind[1].key)).error);
      const proceed =
        revealed.state.table!.journeyCity!.pending!.options[0].key;
      assert(!(await revealed.move(proceed)).error);
      assert((await revealed.move(proceed)).error);
      await friends[1].req({ kind: "sync" });
      assert.equal(
        friends[1].state.table!.journeyCity?.players[0].job?.title,
        "정비사",
      );
      assert.equal(friends[1].state.table!.journeyCity?.players[0].cash, 2800);
      assert.equal(
        friends[1].state.table!.journeyCity?.pending?.options.length,
        0,
      );
    } finally {
      start.journey = previous;
      sockets.forEach((s) => s.close());
      stop();
      server.close();
    }
  },
);

test(
  "live checkpoint scheduler advances a disconnected actor once and same-seat reconnect has no stale replay",
  { timeout: 20000 },
  async () => {
    const previous = start.journey;
    let game: JourneyCity;
    start.journey = (names) =>
      (game = new JourneyCity(names, {
        starter: true,
        events: [],
        now: () => Date.now() - 89500,
        random: (min, max) => (min === 1 && max === 11 ? 3 : min),
      }));
    const invite = randomBytes(32).toString("base64url");
    const { server, stop } = createApp({
      dbPath: ":memory:",
      signupInviteCode: invite,
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    assert(addr && typeof addr === "object");
    const origin = "http://127.0.0.1:" + addr.port;
    const sockets: Socket<Down, Up>[] = [];
    async function peer(cookie?: string) {
      const s: Socket<Down, Up> = io(origin, {
        forceNew: true,
        transports: ["websocket"],
        extraHeaders: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
      });
      sockets.push(s);
      let state: Snapshot;
      s.on("state", (value) => (state = value));
      await new Promise<void>((resolve) => s.once("connect", resolve));
      return {
        s,
        get state() {
          return state;
        },
        req: (m: Request) =>
          new Promise<Reply>((resolve) => s.emit("request", m, resolve)),
      };
    }
    try {
      const registration = await fetch(origin + "/api/register", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "checkpoint_host",
          password: "local checkpoint fixture password",
          inviteCode: invite,
        }),
      });
      assert.equal(registration.status, 201);
      const cookie = registration.headers.get("set-cookie")!.split(";")[0];
      const host = await peer(cookie),
        guest = await peer();
      const seat = await host.req({
        kind: "create",
        game: "journey",
        name: "솔",
      });
      assert(seat.code && seat.token);
      assert(
        !(await guest.req({ kind: "join", code: seat.code, name: "별" })).error,
      );
      assert(!(await host.req({ kind: "start", rev: host.state.rev })).error);
      assert(
        !(
          await host.req({
            kind: "move",
            rev: host.state.rev,
            key: "journeyPath:A",
          })
        ).error,
      );
      const before = game!.players[0].cash;
      assert(
        !(
          await host.req({
            kind: "move",
            rev: host.state.rev,
            key: "journeyRoll",
          })
        ).error,
      );
      const checkpoint = game!.view(0).journeyCity!.checkpoint!;
      assert(checkpoint);
      host.s.close();
      const until = Date.now() + 5000;
      while (game!.turn !== 1 && Date.now() < until)
        await new Promise((r) => setTimeout(r, 20));
      assert.equal(game!.turn, 1);
      assert.equal(game!.players[0].cash, before + 400);
      assert(!game!.act(0, checkpoint.key));
      const returned = await peer(cookie);
      assert(
        !(
          await returned.req({
            kind: "resume",
            code: seat.code,
            token: seat.token,
          })
        ).error,
      );
      assert.equal(returned.state.table?.journeyCity?.checkpoint, undefined);
      assert.equal(
        returned.state.table?.journeyCity?.players[0].cash,
        before + 400,
      );
      assert.equal(returned.state.me, 0);
    } finally {
      for (const s of sockets) s.close();
      server.closeAllConnections();
      await stop();
      start.journey = previous;
    }
  },
);
