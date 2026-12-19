import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { io } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Shed } from "../server/cards.ts";
import type { Request, Reply, Snapshot } from "../shared/games.ts";
test("One Card actual three clients: off-turn first request wins, duplicate/stale catch rejection, resume, hints off", async () => {
  const previous = start.one;
  start.one = (names) => {
    const g = new Shed(names, true);
    g.hands = [
      [4, 5],
      [17, 18],
      [30, 31],
    ];
    g.stock = [40, 41, 42];
    g.discard = [3];
    g.suit = 0;
    return g;
  };
  const inviteCode = "test-onecard-local-invite-code-12345";
  const { server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: inviteCode,
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address() as { port: number };
  const origin = `http://127.0.0.1:${addr.port}`;
  const sockets: ReturnType<typeof io>[] = [];
  async function connect(cookie?: string) {
    const socket = io(origin, {
      forceNew: true,
      transports: ["websocket"],
      extraHeaders: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
    });
    sockets.push(socket);
    let state: Snapshot;
    socket.on("state", (s) => {
      state = s;
    });
    await new Promise<void>((resolve,reject)=>{socket.once("connect",resolve);socket.once("connect_error",reject)});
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
        username: "call_host",
        password: "local test only password",
        inviteCode,
      }),
    });
    assert.equal(reg.status, 201);
    const cookie = reg.headers.get("set-cookie")!.split(";")[0];
    const a = await connect(cookie),
      b = await connect(),
      c = await connect();
    const { code } = await a.send({ kind: "create", game: "one", name: "솔" });
    assert(code);
    const bs = await b.send({ kind: "join", code, name: "달" });
    await c.send({ kind: "join", code, name: "별" });
    await a.send({ kind: "sync" });
    assert(
      !(await a.send({ kind: "cardHints", cardHints: false, rev: a.state.rev }))
        .error,
    );
    assert(!(await a.send({ kind: "start", rev: a.state.rev })).error);
    assert(
      !(await a.send({ kind: "move", key: "card:4", rev: a.state.rev })).error,
    );
    for (const p of [a, b, c]) await p.send({ kind: "sync" });
    const key = a.state.table!.shedding!.calls![0].key;
    for (const p of [a, b, c])
      assert(p.state.table!.moves.some((m) => m.key === key));
    const rev = c.state.rev; // Allow unrelated legitimate move before off-turn catch reaches server.
    assert(
      !(await b.send({ kind: "move", key: "card:17", rev: b.state.rev })).error,
    );
    assert(!(await c.send({ kind: "move", key, rev })).error);
    assert((await a.send({ kind: "move", key, rev: a.state.rev })).error);
    await a.send({ kind: "sync" });
    assert.equal(a.state.table!.hand!.length, 2);
    await b.send({ kind: "sync" });
    const second = b.state.table!.shedding!.calls!.find(
      (v) => v.target === 1,
    )!.key;
    b.socket.close();
    const resumed = await connect();
    assert(
      !(await resumed.send({ kind: "resume", code, token: bs.token! })).error,
    );
    assert(resumed.state.table!.moves.some((m) => m.key === second));
    assert(
      !(
        await resumed.send({
          kind: "move",
          key: second,
          rev: resumed.state.rev,
        })
      ).error,
    );
    await c.send({ kind: "sync" });
    assert(
      (await c.send({ kind: "move", key: second, rev: c.state.rev })).error,
    );
    await resumed.send({ kind: "sync" });
    assert.equal(resumed.state.table!.hand!.length, 1);
    assert.equal(resumed.state.table!.turn, 2);
    // Next player creates another opportunity: two simultaneous opponents can penalize only once.
    await c.send({kind:"sync"});
    assert(!(await c.send({kind:"move",key:"card:30",rev:c.state.rev})).error);
    for(const p of [a,resumed,c]) await p.send({kind:"sync"});
    const race=c.state.table!.shedding!.calls!.find(x=>x.target===2)!.key;
    const sameRev=c.state.rev;
    const replies=await Promise.all([a.send({kind:"move",key:race,rev:sameRev}),resumed.send({kind:"move",key:race,rev:sameRev})]);
    assert.equal(replies.filter(r=>!r.error).length,1);
    await c.send({kind:"sync"});assert.equal(c.state.table!.hand!.length,2);
    // Forged/future revision and nonce cannot create arbitrary penalties.
    assert(
      (await c.send({ kind: "move", key: "oneCall:forged", rev: c.state.rev }))
        .error,
    );
  } finally {
    for (const s of sockets) s.close();
    await stop();
    start.one = previous;
  }
});
