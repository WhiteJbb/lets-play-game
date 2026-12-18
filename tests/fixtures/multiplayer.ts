import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes, createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../../server/app.ts";
import { openDatabase } from "../../server/database.ts";
import type {
  Down,
  Up,
  Snapshot,
  Request,
  Reply,
  Id,
} from "../../shared/games.ts";

// Only synthetic users in a new disposable SQLite file. No URL/env override.
export async function multiplayerFixture(users = 120, grace = 120000) {
  const dir = mkdtempSync(join(tmpdir(), "tn5-local-multiplayer-"));
  const path = join(dir, "fixture.sqlite");
  const db = openDatabase(path);
  const cookies = Array.from({ length: users }, (_, i) => {
    const user = db.createUser("fixture_" + i, "not a usable password hash")!;
    const token = randomBytes(32).toString("base64url");
    db.rotateSession(
      createHash("sha256").update(token).digest("hex"),
      user.id,
      Date.now() + 3600000,
      undefined,
    );
    return "hanpan.sid=" + token;
  });
  db.close();
  const app = createApp({ dbPath: path, grace });
  app.server.listen(0, "127.0.0.1");
  await once(app.server, "listening");
  const address = app.server.address();
  assert(address && typeof address === "object");
  const url = "http://127.0.0.1:" + address.port;
  const clients: Client[] = [];
  async function connect(
    user?: number,
    transport: "websocket" | "polling" = "websocket",
    endpoint = url,
  ) {
    assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(endpoint));
    const socket: Socket<Down, Up> = io(endpoint, {
      forceNew: true,
      reconnection: false,
      transports: [transport],
      extraHeaders: user === undefined ? {} : { Cookie: cookies[user] },
    });
    let state: Snapshot | undefined;
    let events = 0;
    const c = {
      socket,
      user,
      get state() {
        assert(state, "expected a room snapshot");
        return state;
      },
      get events() {
        return events;
      },
      seenCodes: new Set<string>(),
      req: (m: Request) =>
        new Promise<Reply>((resolve, reject) =>
          socket
            .timeout(5000)
            .emit("request", m, (error, reply) =>
              error ? reject(error) : resolve(reply),
            ),
        ),
    };
    socket.on("state", (s) => {
      state = s;
      events++;
      c.seenCodes.add(s.code);
    });
    clients.push(c);
    await new Promise<void>((resolve, reject) => {
      socket.once("connect", resolve).once("connect_error", reject);
      setTimeout(() => reject(Error("connect timeout")), 5000).unref();
    });
    return c;
  }
  async function room(
    game: Id,
    count: number,
    firstUser: number,
    guests = false,
  ) {
    const players = [await connect(firstUser)];
    const entry = await players[0].req({ kind: "create", game });
    assert(!entry.error, entry.error);
    assert(entry.code && entry.token);
    const tokens = [entry.token];
    for (let i = 1; i < count; i++) {
      const c = await connect(guests && i % 2 ? undefined : firstUser + i);
      const r = await c.req({
        kind: "join",
        code: entry.code,
        name: "guest_" + i,
      });
      assert(!r.error, r.error);
      assert(r.token);
      players.push(c);
      tokens.push(r.token);
    }
    await players[0].req({ kind: "sync" });
    const r = await players[0].req({
      kind: "start",
      rev: players[0].state.rev,
    });
    assert(!r.error, r.error);
    await settled(players);
    return { players, tokens, code: entry.code, game };
  }
  return {
    app,
    url,
    path,
    cookies,
    connect,
    room,
    clients,
    stop: async () => {
      clients.forEach((c) => c.socket.close());
      await app.stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
export type Client = {
  socket: Socket<Down, Up>;
  user: number | undefined;
  readonly state: Snapshot;
  readonly events: number;
  seenCodes: Set<string>;
  req: (m: Request) => Promise<Reply>;
};
export async function settled(players: Client[]) {
  for (let i = 0; i < 200; i++) {
    const rev = Math.max(...players.map((p) => p.state.rev));
    if (players.every((p) => p.state.rev === rev && p.state.table)) return;
    await sleep(2);
  }
  throw Error("room snapshots did not converge");
}
