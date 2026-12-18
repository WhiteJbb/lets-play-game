import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomBytes, createHash } from "node:crypto";
import express from "express";
import { io, type Socket } from "socket.io-client";
import { openDatabase } from "../server/database.ts";
import { accounts } from "../server/accounts.ts";
import { rooms } from "../server/rooms.ts";
import type { Down, Up, Reply, Request, Snapshot } from "../shared/games.ts";

test("six-player broadcasts read six public badges, not 36; lobby privacy remains recipient-specific", async () => {
  const db = openDatabase(":memory:");
  const cookies = Array.from({ length: 6 }, (_, i) => {
    const u = db.createUser("fixture_" + i, "unusable fixture hash")!;
    const token = randomBytes(32).toString("base64url");
    db.rotateSession(
      createHash("sha256").update(token).digest("hex"),
      u.id,
      Date.now() + 60000,
      undefined,
    );
    return "hanpan.sid=" + token;
  });
  const app = express(),
    server = createServer(app);
  const auth = accounts(app, db, false);
  const original = db.rank.seatBadge;
  let calls: { user: number; viewer: number | undefined }[] = [];
  db.rank.seatBadge = (user, viewer, filter) => {
    calls.push({ user, viewer });
    return original(user, viewer, filter);
  };
  const service = rooms(server, {
    auth,
    contacts: db.friends,
    record: db.record,
    recordUnrankedCompatibility: db.recordUnrankedCompatibility,
    rank: db.rank,
    stageRank: db.stageRank,
    finishRank: db.finishRank,
    recoverRankResults: db.recoverRankResults,
  });
  const sockets: Socket<Down, Up>[] = [];
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    const clients: {
      req: (m: Request) => Promise<Reply>;
      readonly state: Snapshot;
    }[] = [];
    for (const cookie of cookies) {
      const s: Socket<Down, Up> = io("http://127.0.0.1:" + address.port, {
        forceNew: true,
        transports: ["websocket"],
        extraHeaders: { Cookie: cookie },
      });
      sockets.push(s);
      let state: Snapshot;
      s.on("state", (v) => (state = v));
      await new Promise<void>((ok, no) =>
        s.once("connect", ok).once("connect_error", no),
      );
      const req = (m: Request) =>
        new Promise<Reply>((resolve, reject) =>
          s
            .timeout(3000)
            .emit("request", m, (e, r) => (e ? reject(e) : resolve(r))),
        );
      clients.push({
        req,
        get state() {
          return state;
        },
      });
    }
    const { code } = await clients[0].req({ kind: "create", game: "one" });
    assert(code);
    for (const c of clients.slice(1))
      assert(!(await c.req({ kind: "join", code })).error);
    await clients[0].req({ kind: "sync" });
    calls = [];
    assert(
      !(await clients[0].req({ kind: "start", rev: clients[0].state.rev }))
        .error,
    );
    assert.equal(calls.length, 6);
    assert(calls.every((c) => c.viewer === undefined));
    calls = [];
    assert(
      !(
        await clients[0].req({
          kind: "move",
          key: "draw",
          rev: clients[0].state.rev,
        })
      ).error,
    );
    assert.equal(calls.length, 6);
    assert(
      !(await clients[0].req({ kind: "cancel", rev: clients[0].state.rev }))
        .error,
    );
    for (let i = 0; i < 6; i++) {
      await clients[i].req({ kind: "sync" });
      const seats = clients[i].state.rank!.seats;
      assert.equal(seats[i]!.profile, "fixture_" + i);
      assert(seats.every((s, j) => j === i || s!.profile === undefined));
    }
  } finally {
    sockets.forEach((s) => s.close());
    await service.stop();
    db.close();
  }
});
