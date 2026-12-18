import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { NightMarket, billTotal } from "../server/night-market.ts";
import type { Down, Reply, Request, Snapshot, Up } from "../shared/games.ts";
import type { AccountResponse } from "../shared/account.ts";
const prefix = (key: string) => key.split("@")[0];
async function setup(
  context: TestContext,
  factory: (typeof start)["world-trip"],
  count = 2,
) {
  const before = start["world-trip"];
  start["world-trip"] = factory;
  const invite = randomBytes(36).toString("base64url");
  const running = createApp({
    dbPath: ":memory:",
    signupInviteCode: invite,
    grace: 3000,
  });
  const sockets: Socket[] = [];
  context.after(async () => {
    start["world-trip"] = before;
    for (const socket of sockets) socket.close();
    await running.stop();
  });
  running.server.listen(0, "127.0.0.1");
  await once(running.server, "listening");
  const addr = running.server.address();
  assert(addr && typeof addr !== "string");
  const url = "http://127.0.0.1:" + addr.port;
  const reg = await fetch(url + "/api/register", {
    method: "POST",
    headers: { Origin: url, "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "night_host",
      password: "test only local passphrase",
      inviteCode: invite,
    }),
  });
  assert.equal(reg.status, 201);
  const cookie = reg.headers.get("set-cookie")?.split(";")[0];
  assert(cookie);
  async function connect(account = false) {
    const socket: Socket<Down, Up> = io(url, {
      forceNew: true,
      transports: ["websocket"],
      reconnection: false,
      ...(account && { extraHeaders: { Cookie: cookie! } }),
    });
    sockets.push(socket);
    let state: Snapshot;
    socket.on("state", (s) => {
      state = s;
    });
    await new Promise<void>((ok, no) => {
      socket.once("connect", ok);
      socket.once("connect_error", no);
    });
    return {
      close: () => socket.close(),
      get state() {
        return state;
      },
      get view() {
        return state.table!.nightMarket!;
      },
      key(name: string) {
        const move = state.table?.moves.find((m) => prefix(m.key) === name);
        assert(move, `No ${name} during ${state.table?.nightMarket?.phase}`);
        return move.key;
      },
      req(input: Request) {
        return new Promise<Reply>((ok, no) =>
          socket
            .timeout(2000)
            .emit("request", input, (err, res) => (err ? no(err) : ok(res))),
        );
      },
      async move(name: string) {
        const res = await this.req({
          kind: "move",
          key: this.key(name),
          rev: state.rev,
        });
        assert.equal(res.error, undefined);
        return state.rev;
      },
      async see(visible: (state: Snapshot) => boolean) {
        for (let tries = 0; tries < 200; tries++) {
          if (state && visible(state)) return state;
          await sleep(10);
        }
        throw Error("State not received: " + JSON.stringify(state));
      },
    };
  }
  const host = await connect(true);
  const players = [host];
  const room = await host.req({
    kind: "create",
    game: count === 2 ? "market" : "world-trip",
    name: "민트",
  });
  assert(room.code);
  for (let i = 1; i < count; i++) {
    const guest = await connect();
    players.push(guest);
    assert(
      !(
        await guest.req({
          kind: "join",
          code: room.code,
          name: i === 1 ? "망고" : "플레이어 " + i,
        })
      ).error,
    );
  }
  await host.see((s) => s.players.length === count);
  assert(!(await host.req({ kind: "start", rev: host.state.rev })).error);
  await Promise.all(players.map((p) => p.see((s) => !!s.table?.nightMarket)));
  return {
    connect,
    host,
    guest: players[1],
    room,
    players,
    profile: async () =>
      (
        await fetch(url + "/api/account", { headers: { Cookie: cookie! } })
      ).json() as Promise<AccountResponse>,
  };
}

test(
  "two real sockets: Seoul acquisition, rejoin, construction and identical cash transfer",
  { timeout: 18000 },
  async (t) => {
    const dice = [1, 1, 2, 2, 1, 1, 6, 6, 6, 6];
    const { host, guest, room, connect } = await setup(
      t,
      (names) => new NightMarket(names, { die: () => dice.shift()! }),
    );
    assert.equal(host.state.game, "world-trip");
    assert.equal(host.state.table?.market, undefined);
    const r1 = await host.move("roll");
    await guest.see((s) => s.rev === r1);
    assert.equal(guest.view.landed, 2);
    const buy = host.key("marketBuy");
    host.close();
    const reopened = await connect(true);
    assert(
      !(
        await reopened.req({
          kind: "resume",
          code: room.code,
          token: room.token,
        })
      ).error,
    );
    await reopened.see((s) => s.rev === r1);
    assert.equal(reopened.key("marketBuy"), buy);
    const r2 = await reopened.move("marketBuy");
    await guest.see((s) => s.rev === r2);
    assert.equal(reopened.view.wallets[0], 4800000);
    assert.deepEqual(guest.view.titles[2], { owner: 0, level: 0 });
    assert((await reopened.req({ kind: "move", key: buy, rev: r2 })).error);
    await guest.move("roll");
    const r3 = await guest.move("marketSkip");
    await reopened.see((s) => s.rev === r3);
    await reopened.move("roll");
    const r4 = await reopened.move("marketSkip");
    await guest.see((s) => s.rev === r4);
    await guest.move("roll");
    const r5 = await guest.move("marketCruise:6");
    await reopened.see((s) => s.rev === r5);
    await reopened.move("marketFlight:2");
    const build = reopened.key("marketBuild");
    const r6 = await reopened.move("marketBuild");
    await guest.see((s) => s.rev === r6);
    assert.equal(reopened.view.wallets[0], 4300000);
    assert.equal(guest.view.rent[2], 440000);
    assert((await reopened.req({ kind: "move", key: build, rev: r6 })).error);
    await guest.move("roll");
    const r7 = await guest.move("marketAdjust:0");
    await reopened.see((s) => s.rev === r7);
    assert.equal(reopened.view.wallets[0], 4740000);
    assert.equal(guest.view.wallets[1], 6760000);
    assert.deepEqual(reopened.view.history, guest.view.history);
    assert.deepEqual(
      Object.entries(reopened.view.history.at(-1)!)
        .filter(([key]) => ["kind", "from", "to", "amount"].includes(key))
        .sort(),
      [
        ["amount", 440000],
        ["from", 1],
        ["kind", "rent"],
        ["to", 0],
      ],
    );
    assert.equal(reopened.view.phase, "takeover");
    assert.deepEqual(reopened.view.takeover, guest.view.takeover);
    assert.equal(guest.view.takeover?.cost, 2550000);
    const take = guest.key("marketTakeover");
    assert((await reopened.req({ kind: "move", key: take, rev: r7 })).error);
    const r8 = await guest.move("marketTakeover");
    await reopened.see((s) => s.rev === r8);
    assert.deepEqual(reopened.view.titles[2], { owner: 1, level: 1 });
    assert.deepEqual(reopened.view.wallets, [7290000, 4210000]);
    assert.deepEqual(reopened.view.wallets, guest.view.wallets);
    assert((await guest.req({ kind: "move", key: take, rev: r8 })).error);
    for (const p of [reopened, guest])
      assert.equal(billTotal(p.view.bills), p.view.wallets[p.state.me]);
  },
);

test(
  "actual room deadline fires without incoming traffic and rejects late bids; stale concurrent bid permitted only in same auction",
  { timeout: 18000 },
  async (t) => {
    const { host, guest } = await setup(t, (names) => {
      const board = new NightMarket(names, { die: () => 1, auctionMs: 1000 });
      board.positions[0] = 23;
      board.positions[1] = 23;
      return board;
    });
    await host.move("roll");
    const open = await host.move("marketAuction:2");
    await guest.see((s) => s.rev === open);
    const guestBid = guest.key("marketBid:1500000");
    const hostBid = host.key("marketBid:1300000");
    await host.move("marketBid:1300000");
    await guest.see((s) => s.table?.nightMarket?.auction?.replied[0] === true);
    assert(!Object.hasOwn(guest.view.auction!, "ownBid"));
    assert.equal(
      guest.view.history.some((e) => e.amount === 1300000),
      false,
    );
    // Submitted from the common pre-bid snapshot revision, not an updated revision.
    assert(
      !(await guest.req({ kind: "move", key: guestBid, rev: open })).error,
    );
    await host.see((s) => s.table?.nightMarket?.phase === "roll");
    assert.deepEqual(host.view.titles[2], { owner: 1, level: 0 });
    await guest.move("roll");
    const second = await guest.move("marketAuction:3");
    await host.see((s) => s.rev === second);
    assert((await host.req({ kind: "move", key: hostBid, rev: open })).error);
    // Nobody sends any gameplay requests while the timer expires.
    await host.see(
      (s) => s.table?.nightMarket?.phase === "roll" && s.rev > second,
    );
    assert.equal(host.view.titles[3], null);
    assert.equal(host.view.history.at(-1)?.kind, "auction");
    assert.equal(host.view.history.at(-1)?.amount, undefined);
    const before = host.state.rev;
    await sleep(180);
    assert.equal(host.state.rev, before);
  },
);

test(
  "new room after cancellation has opening bills, no deeds and rejects old keys",
  { timeout: 18000 },
  async (t) => {
    const { host, guest } = await setup(
      t,
      (names) => new NightMarket(names, { die: () => 1 }),
    );
    await host.move("roll");
    const buy = host.key("marketBuy");
    await host.move("marketBuy");
    assert.equal(host.view.wallets[0], 4800000);
    assert(!(await host.req({ kind: "cancel", rev: host.state.rev })).error);
    await guest.see((s) => !s.table);
    assert(!(await host.req({ kind: "start", rev: host.state.rev })).error);
    await guest.see((s) => !!s.table?.nightMarket);
    assert.deepEqual(host.view.wallets, [6000000, 6000000]);
    assert.deepEqual(host.view.bills, [5, 3, 8, 2, 4]);
    assert(host.view.titles.every((title) => !title));
    assert(
      (await host.req({ kind: "move", key: buy, rev: host.state.rev })).error,
    );
    assert.equal(host.view.history.length, 0);
  },
);

for (const [count, rounds] of [
  [2, 16],
  [3, 14],
  [4, 12],
  [5, 10],
]) {
  test(
    "authoritative room plays to settlement with " +
      count +
      " simultaneous sockets",
    { timeout: 30000 },
    async (t) => {
      let state = 666 + count;
      const die = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return 1 + ((state >>> 16) % 6);
      };
      const { host, players, profile } = await setup(
        t,
        (names) =>
          new NightMarket(names, { die, shuffleCards: (cards) => cards }),
        count,
      );
      for (let i = 0; i < 600 && !host.state.table?.result; i++) {
        const auction = host.view.auction;
        const actor = auction?.replied.indexOf(false) ?? host.state.table!.turn;
        const player = players[actor];
        assert(player);
        await player.see((s) => s.rev === host.state.rev);
        const keys = player.state.table!.moves.map((m) => prefix(m.key));
        const chosen =
          keys.find((key) => /^market(Buy|Build|Flight:|Auction:)/.test(key)) ??
          keys[0];
        assert(chosen);
        let ack = await player.req({
          kind: "move",
          key: player.key(chosen),
          rev: player.state.rev,
        });
        if (ack.error?.includes("너무 빨라요")) {
          await sleep(120);
          ack = await player.req({
            kind: "move",
            key: player.key(chosen),
            rev: player.state.rev,
          });
        }
        assert(!ack.error, ack.error);
        await host.see((s) => s.rev === player.state.rev);
        assert.equal(billTotal(player.view.bills), player.view.wallets[actor]);
      }
      assert.ok(host.state.table?.result);
      assert.equal(host.view.round, rounds);
      for (const p of players) {
        await p.see((s) => !!s.table?.result);
        assert.deepEqual(p.view.worth, host.view.worth);
        assert.equal(billTotal(p.view.bills), p.view.wallets[p.state.me]);
      }
      const final = await profile();
      assert.equal(final.profile?.recent.length, 1);
      assert.equal(final.profile?.recent[0].game, "world-trip");
      assert.equal(final.profile?.recent[0].outcome, host.state.table?.outcome);
    },
  );
}
