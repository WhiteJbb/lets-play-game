import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { io, type Socket } from "socket.io-client";
import type { Down, Reply, Request, Snapshot, Up } from "../shared/games.ts";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { JourneyCity } from "../server/journey-city.ts";
import { NightMarket, nightChange } from "../server/night-market.ts";
import { OldMaid } from "../server/oldmaid.ts";

async function room(t: TestContext, grace = 1500) {
  const signupInviteCode = randomBytes(30).toString("base64url");
  const app = createApp({ dbPath: ":memory:", grace, signupInviteCode });
  const sockets: Socket[] = [];
  t.after(async () => {
    for (const s of sockets) s.close();
    await app.stop();
  });
  app.server.listen(0, "127.0.0.1");
  await once(app.server, "listening");
  const address = app.server.address();
  assert(address && typeof address === "object");
  const url = "http://127.0.0.1:" + address.port;
  async function register(username: string) {
    const res = await fetch(url + "/api/register", {
      method: "POST",
      headers: { Origin: url, "Content-Type": "application/json" },
      body: JSON.stringify({
        username,
        password: "local only passphrase",
        inviteCode: signupInviteCode,
      }),
    });
    assert.equal(res.status, 201);
    const cookie=res.headers.get("set-cookie")!.split(";")[0];
    const names: Record<string,string>={host_a:"단풍",peer_b:"봄",peer_c:"여름",owner:"바다",peer:"산"};
    if(names[username]) assert.equal((await fetch(url+"/api/account/nickname",{method:"POST",headers:{Origin:url,Cookie:cookie,"Content-Type":"application/json"},body:JSON.stringify({displayName:names[username]})})).status,200);
    return cookie;
  }
  async function connect(cookie?: string) {
    const sock: Socket<Down, Up> = io(url, {
      forceNew: true,
      reconnection: false,
      transports: ["websocket"],
      extraHeaders: cookie ? { Cookie: cookie } : {},
    });
    sockets.push(sock);
    let state: Snapshot;
    sock.on("state", (s) => {
      state = s;
    });
    await new Promise<void>((ok, no) => {
      sock.once("connect", ok);
      sock.once("connect_error", no);
    });
    const req = (m: Request) =>
      new Promise<Reply>((ok, no) =>
        sock
          .timeout(3000)
          .emit("request", m, (err, r) => (err ? no(err) : ok(r))),
      );
    async function act(m: Request) {
      if (state) await req({ kind: "sync" });
      const r = await req({ ...m, rev: state?.rev });
      assert(!r.error, r.error);
      return r;
    }
    return {
      sock,
      req,
      act,
      get state() {
        return state;
      },
    };
  }
  return { url, register, connect };
}

function orderedDeck(t: TestContext) {
  const prior = start.oldmaid;
  start.oldmaid = (names) => {
    const game = new OldMaid(names);
    game.phase = "draw";
    game.turn = 0;
    game.target = 1;
    // Host pairs the first card; second player then pairs with seat 2. The
    // Joker stays with seat 2. All actions still use the real deck engine.
    game.hands = [[0], [13, 2], [15, 52]];
    return game;
  };
  t.after(() => {
    start.oldmaid = prior;
  });
}

for (const mode of ["ranked", "normal", "guest"] as const) {
  test(
    "an Old Maid finisher can leave without renumbering or voiding: " + mode,
    async (t) => {
      orderedDeck(t);
      const { url, register, connect } = await room(t, 200);
      const hostCookie = await register("host_a");
      const host = await connect(hostCookie),
        b = await connect(await register("peer_b")),
        c = await connect(
          mode === "guest" ? undefined : await register("peer_c"),
        );
      const { code, token } = await host.act({
        kind: "create",
        game: "oldmaid",
        name: "단풍",
      });
      assert(code && token);
      await b.act({ kind: "join", code, name: "봄" });
      await c.act({ kind: "join", code, name: "여름" });
      if (mode === "ranked") {
        await host.act({ kind: "rankMode", mode: "ranked" });
        for (const p of [b, c]) await p.act({ kind: "rankReady", ready: true });
      }
      await host.act({ kind: "start" });
      const board = host.state.boardVersion,
        match = host.state.rank?.matchId;
      await host.act({ kind: "move", key: host.state.table!.moves[0].key });
      assert.equal(host.state.table?.maid?.phase, "discard");
      assert.equal(host.state.players[0].finished, undefined);
      await host.act({kind:"move",key:host.state.table!.moves[0].key});
      assert.equal(host.state.players[0].finished, true);
      assert.equal(host.state.players[1].finished, undefined);
      if (mode === "normal") {
        host.sock.close(); // Grace expires after the player finished their part.
        for (let i = 0; i < 100 && !b.state.players[0].departed; i++)
          await sleep(15);
      } else await host.act({ kind: "leave" });
      await b.req({ kind: "sync" });
      assert.equal(b.state.players[0].departed, true);
      assert.equal(b.state.players[0].online, false);
      assert.equal(b.state.host, 1);
      assert.deepEqual(
        b.state.players.map((p) => p.name),
        ["단풍", "봄", "여름"],
      );
      assert.equal(b.state.me, 1);
      assert.equal(b.state.boardVersion, board);
      assert.equal(b.state.rank?.matchId, match);
      assert.equal(b.state.table?.turn, 1);
      const left = await connect(hostCookie);
      assert((await left.req({ kind: "join", code, name: "단풍" })).error);
      assert((await left.req({ kind: "resume", code, token })).error);
      await b.act({ kind: "move", key: b.state.table!.moves[0].key });
      assert.equal(b.state.table?.maid?.phase,"discard");
      await b.act({kind:"move",key:b.state.table!.moves[0].key});
      assert.deepEqual(b.state.table?.finalOutcomes, ["win", "win", "loss"]);
      if (mode !== "guest") {
        assert.equal(b.state.rankResult?.matchId, match);
        const receipt = await fetch(url + "/api/rank/results/" + match, {
          headers: { Cookie: hostCookie },
        });
        assert.equal(receipt.status, 200);
        assert.equal((await receipt.json()).outcome, "survived");
      } else {
        assert.equal(b.state.rank?.matchId, undefined);
        assert.equal(b.state.rankResult, undefined);
      }
      await b.act({ kind: "cancel" });
      assert.equal(b.state.table, undefined);
      assert.deepEqual(
        b.state.players.map((p) => p.name),
        ["봄", "여름"],
      );
      assert.equal(b.state.host, 0);
      assert.deepEqual(b.state.rank?.ready, [false, false]);
      assert(!(await left.req({ kind: "join", code, name: "단풍" })).error);
    },
  );
}

test("a verified token resumes the same live seat across an overlapping reload", async (t) => {
  const { register, connect } = await room(t);
  const owner = await register("reload_owner");
  const previous = await connect(owner);
  const { code, token } = await previous.act({ kind: "create", game: "one", name: "겨울" });
  assert(code && token);
  const peer = await connect(await register("reload_peer"));
  await peer.act({ kind: "join", code, name: "여름" });
  await previous.act({ kind: "start" });
  const { table, boardVersion, rank } = previous.state;
  assert(table && rank?.matchId);
  const replacement = await connect(owner);
  assert.match((await replacement.req({ kind: "join", code })).error ?? "", /다른 탭/);
  assert.equal(Boolean(replacement.state), false);
  assert.deepEqual(await replacement.req({ kind: "resume", code, token }), { code, token });
  assert.equal(replacement.state.me, 0);
  assert.equal(replacement.state.host, 0);
  assert.equal(replacement.state.boardVersion, boardVersion);
  assert.equal(replacement.state.rank?.matchId, rank.matchId);
  assert.deepEqual(replacement.state.table?.hand, table.hand);
  assert((await previous.req({ kind: "sync" })).error);
  previous.sock.close();
  assert.deepEqual(await replacement.req({ kind: "sync" }), {});
  assert.equal(replacement.state.players[0].online, true);
  assert.equal(replacement.state.host, 0);
  assert.equal(replacement.state.rank?.matchId, rank.matchId);
});

test("fresh-tab recovery authenticates the seat owner and consumes only a disconnected seat once", async (t) => {
  const { register, connect } = await room(t);
  const owner = await register("owner"),
    peer = await register("peer"),
    outsider = await register("stranger");
  const a = await connect(owner),
    b = await connect(peer),
    guest = await connect();
  const { code, token } = await a.act({
    kind: "create",
    game: "one",
    name: "바다",
  });
  assert(code && token);
  await b.act({ kind: "join", code, name: "산" });
  await a.act({ kind: "start" });
  const hand = a.state.table!.hand,
    version = a.state.boardVersion,
    match = a.state.rank?.matchId;
  const first = await connect(owner),
    second = await connect(owner),
    other = await connect(outsider);
  assert((await first.req({ kind: "join", code, name: "바다" })).error);
  a.sock.close();
  for (let i = 0; i < 90 && b.state.players[0].online; i++) await sleep(10);
  for (const c of [guest, other]) {
    assert((await c.req({ kind: "resume", code, token })).reauth);
    assert((await c.req({ kind: "join", code, name: "바다" })).error);
    assert.equal(c.state, undefined);
  }
  const replies = await Promise.all(
    [first, second].map((s) => s.req({ kind: "join", code })),
  );
  assert.equal(replies.filter((r) => !!r.token).length, 1);
  const i = replies.findIndex((r) => !!r.token),
    winner = [first, second][i],
    loser = [second, first][i];
  assert.equal(replies[i].recoveredName, "바다");
  assert.notEqual(replies[i].token, token);
  assert.deepEqual(winner.state.table?.hand, hand);
  assert.equal(winner.state.boardVersion, version);
  assert.equal(winner.state.rank?.matchId, match);
  assert.equal(winner.state.me, 0);
  assert.equal(winner.state.host, 1); // transferred host is not silently displaced
  // Let the grace sweep run past the old disconnect deadline. The new socket
  // must still own its original seat.
  await sleep(1650);
  await winner.req({ kind: "sync" });
  assert.equal(winner.state.players[0].online, true);
  assert.equal(winner.state.rank?.matchId, match);
  winner.sock.close();
  for (let i = 0; i < 90 && b.state.players[0].online; i++) await sleep(10);
  assert((await loser.req({ kind: "resume", code, token })).error);
  assert(
    !(await loser.req({ kind: "resume", code, token: replies[i].token })).error,
  );
  assert.equal(loser.state.players.length, 2);
  await loser.act({ kind: "leave" }); // active abandonment remains different
  await b.req({ kind: "sync" });
  assert.equal(b.state.table, undefined);
  assert.match(b.state.notice ?? "", /공식 기권 결과가 없어/);
});

for (const game of ["journey", "world-trip"] as const) {
  test(
    game +
      ": a retired/bankrupt sitter may leave while remaining players finish",
    async (t) => {
      const prior = start[game];
      start[game] = (names) => {
        if (game === "journey") {
          const g = new JourneyCity(names, {
            random: (min) => min,
            starter: true,
            events: [],
          });
          for (const p of g.players) p.position = "J7-C01";
          // Resolve the opening fork, then position the first sitter one step
          // before retirement; no retirement flag or result is injected.
          assert(g.act(0, "journeyPath:A"));
          g.players[0].position = "J7-C01";
          return g;
        }
        const g = new NightMarket(names, { die: () => 1 });
        g.titles[2] = { owner: 2, level: 3 };
        for (const i of [0, 1]) {
          g.wallets[i] = 0;
          g.bills[i] = nightChange(0);
        }
        return g;
      };
      t.after(() => {
        start[game] = prior;
      });
      const { register, connect } = await room(t);
      const seats: Awaited<ReturnType<typeof connect>>[] = [];
      for (const id of ["p_aa", "p_bb", "p_cc"])
        seats.push(await connect(await register(id)));
      const a = seats[0];
      const { code } = await a.act({ kind: "create", game, name: "겨울" });
      await seats[1].act({ kind: "join", code, name: "봄" });
      await seats[2].act({ kind: "join", code, name: "가을" });
      await a.act({ kind: "start" });
      const version = a.state.boardVersion,
        match = a.state.rank?.matchId;
      const move = async (seat: number, starts: string) => {
        const p = seats[seat];
        await p.req({ kind: "sync" });
        const m = p.state.table?.moves.find((m) => m.key.startsWith(starts));
        assert(m, starts);
        await p.act({ kind: "move", key: m.key });
      };
      const roll = game === "journey" ? "journeyRoll" : "roll@";
      await move(0, roll);
      assert.equal(a.state.players[0].finished, true);
      await a.act({ kind: "leave" });
      await seats[1].req({ kind: "sync" });
      assert.equal(seats[1].state.boardVersion, version);
      assert.equal(seats[1].state.rank?.matchId, match);
      assert.equal(seats[1].state.players[0].departed, true);
      await move(1, roll);
      if (game === "journey") await move(2, roll);
      await seats[1].req({ kind: "sync" });
      assert.equal(seats[1].state.table?.finalOutcomes?.length, 3);
      assert.equal(seats[1].state.rankResult?.matchId, match);
      assert.equal(seats[1].state.record?.saved, true);
    },
  );
}

test("revoked login cannot resume; reauthentication restores an offline account seat only within its grace period", async (t) => {
  const { url, register, connect } = await room(t, 12_000);
  const owner = await register("owner_a"),
    p = await connect(owner),
    peer = await connect(await register("peer_b"));
  const { code, token } = await p.act({
    kind: "create",
    game: "one",
    name: "들판",
  });
  await peer.act({ kind: "join", code, name: "여울" });
  await p.act({ kind: "start" });
  const hand = p.state.table!.hand;
  const logout = await fetch(url + "/api/logout", {
    method: "POST",
    headers: { Origin: url, Cookie: owner },
  });
  assert.equal(logout.ok, true);
  const stale = await connect(owner);
  assert((await stale.req({ kind: "resume", code, token })).reauth);
  assert((await stale.req({ kind: "join", code, name: "들판" })).error);
  const login = await fetch(url + "/api/login", {
    method: "POST",
    headers: { Origin: url, "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "owner_a",
      password: "local only passphrase",
    }),
  });
  assert.equal(login.status, 200);
  const freshCookie = login.headers.get("set-cookie")!.split(";")[0],
    fresh = await connect(freshCookie);
  const back = await fresh.req({ kind: "join", code });
  assert(back.token && back.token !== token);
  assert.deepEqual(fresh.state.table?.hand, hand);
  fresh.sock.close();
  for (let i = 0; i < 100 && peer.state.players[0].online; i++) await sleep(10);
  const late = await connect(freshCookie);
  // No sweep runs during this jump. The request path must itself enforce expiry.
  const now = Date.now;
  Date.now = () => now() + 12_001;
  try {
    assert.match(
      (await late.req({ kind: "resume", code, token: back.token })).error ?? "",
      /시간/,
    );
    assert.match((await late.req({ kind: "join", code })).error ?? "", /시간/);
    assert.equal(late.state, undefined);
  } finally {
    Date.now = now;
  }
});

test("saved member nickname is authoritative on create and join; guest entry remains explicit", async(t) => {
  const {url, register, connect} = await room(t);
  const host = await register("long_username_12345");
  const peer = await register("member_peer");
  const guest = await connect();
  const save = (cookie: string, displayName: string, origin = url) => fetch(url+"/api/account/nickname",{method:"POST",headers:{Origin:origin,Cookie:cookie,"Content-Type":"application/json"},body:JSON.stringify({displayName})});
  const account = async(cookie:string) => (await (await fetch(url+"/api/account",{headers:{Cookie:cookie}})).json()).profile;
  assert.equal((await account(host)).displayName,"long_username_12345");
  assert.equal((await save("", "손님")).status,401);
  assert.equal((await save(host,"잘못된","https://elsewhere.invalid")).status,403);
  assert.equal((await save(host,"bad\u202E")).status,400);
  assert.equal((await save(host,"  모카  ")).status,200);
  assert.equal((await account(host)).username,"long_username_12345");
  assert.equal((await account(host)).displayName,"모카");
  const a=await connect(host), b=await connect(peer);
  assert((await guest.req({kind:"create",game:"one",name:"손님"})).error);
  const {code}=await a.act({kind:"create",game:"one",name:"forged"});
  assert.equal(a.state.players[0].name,"모카");
  assert.equal((await guest.req({kind:"join",code})).entryIssue,"nickname");
  assert.equal((await save(peer,"모카")).status,200);
  assert.equal((await b.req({kind:"join",code,name:"fake"})).entryIssue,"nickname");
  assert.equal((await save(peer,"라떼")).status,200);
  await b.act({kind:"join",code});
  await guest.act({kind:"join",code,name:"손님"});
  await a.req({kind:"sync"});
  assert.deepEqual(a.state.players.map(p=>p.name),["모카","라떼","손님"]);
  await save(host,"변경");
  await a.req({kind:"sync"});
  assert.equal(a.state.players[0].name,"모카");
});
