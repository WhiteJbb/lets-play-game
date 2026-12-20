import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { openDatabase } from "../server/database.ts";
import { hashPassword } from "../server/passwords.ts";
import type { AdminStatus } from "../shared/admin-status.ts";
import type { Up, Down, Request, Reply, Snapshot } from "../shared/games.ts";

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
test(
  "admin status: auth, counts, phases, disconnects, privacy, revoked session",
  { timeout: 30000 },
  async () => {
    const folder = mkdtempSync(join(tmpdir(), "table-admin-"));
    const dbPath = join(folder, "db.sqlite");
    const setup = openDatabase(dbPath);
    const password = "status admin test password";
    assert.equal(
      setup.bootstrapAdmin("operator", await hashPassword(password)),
      "created",
    );
    setup.close();
    const signupInviteCode = randomBytes(32).toString("base64url");
    const app = createApp({ dbPath, signupInviteCode, grace: 1000 });
    app.server.listen(0, "127.0.0.1");
    await once(app.server, "listening");
    const address = app.server.address();
    assert(address && typeof address === "object");
    const origin = `http://127.0.0.1:${address.port}`;
    const sockets: Socket<Down, Up>[] = [];
    async function auth(kind: string, username: string) {
      const r = await fetch(origin + "/api/" + kind, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          password,
          inviteCode: signupInviteCode,
        }),
      });
      assert(r.ok);
      return r.headers.get("set-cookie")!.split(";")[0];
    }
    async function connect(cookie = "") {
      const socket: Socket<Down, Up> = io(origin, {
        forceNew: true,
        extraHeaders: { Cookie: cookie },
      });
      sockets.push(socket);
      let state: Snapshot;
      socket.on("state", (s) => (state = s));
      await new Promise<void>((r) => socket.once("connect", r));
      const raw = (m: Request) =>
        new Promise<Reply>((resolve) => socket.emit("request", m, resolve));
      return {
        socket,
        raw,
        async req(m: Request) {
          await raw({ kind: "sync" });
          return raw({ ...m, rev: state.rev });
        },
      };
    }
    async function get(cookie?: string, headers = {}) {
      return fetch(origin + "/api/admin/status", {
        headers: { ...(cookie ? { Cookie: cookie } : {}), ...headers },
      });
    }
    try {
      const admin = await auth("login", "operator");
      const member = await auth("register", "member");
      for (const cookie of [undefined, "hanpan.sid=not-valid", member]) {
        const r = await get(cookie);
        assert.equal(r.status, cookie === member ? 403 : 401);
        assert.equal(r.headers.get("cache-control"), "no-store");
        assert(!JSON.stringify(await r.json()).includes("totals"));
      }
      assert.equal(
        (await get(admin, { Origin: "https://other.example" })).status,
        403,
      );
      assert.equal(
        (await get(admin, { "Sec-Fetch-Site": "cross-site" })).status,
        403,
      );
      let r = await get(admin);
      assert.equal(r.status, 200);
      let data = (await r.json()) as AdminStatus;
      assert.equal(data.totals.connections, 0);
      const a = await connect(member),
        duplicate = await connect(member),
        guest = await connect(),
        lobbyGuest = await connect();
      const made = await a.raw({ kind: "create", game: "chess" });
      assert(made.code && made.token);
      const joined = await guest.raw({
        kind: "join",
        code: made.code,
        name: "방문자",
      });
      assert(joined.token);
      data = await (await get(admin)).json();
      assert.deepEqual(data.totals, {
        connections: 4,
        members: 1,
        memberConnections: 2,
        guestConnections: 2,
        rooms: 1,
        playing: 0,
        reconnectingSeats: 0,
        pendingResults: 0,
      });
      assert.equal(data.people.filter((p) => p.kind === "member").length, 1);
      assert.equal(
        data.people.find((p) => p.kind === "member")!.connections,
        2,
      );
      assert.equal(data.rooms[0].phase, "waiting");
      assert.equal(data.rooms[0].connected, 2);
      assert.equal(data.rooms[0].players[1].name, "방문자");
      const text = JSON.stringify(data);
      for (const secret of [
        made.code,
        made.token,
        joined.token,
        member,
        admin,
        signupInviteCode,
        password,
        "127.0.0.1",
        a.socket.id!,
      ])
        assert(!text.includes(secret));
      for (const key of [
        "sessionKey",
        "cookie",
        "hands",
        "board",
        "token",
        "userId",
        "socket",
        "code",
      ])
        assert(!text.includes('"' + key + '":'));
      assert(!(await a.req({ kind: "start" })).error);
      data = await (await get(admin)).json();
      assert.equal(data.totals.playing, 1);
      assert.equal(data.rooms[0].phase, "playing");
      guest.socket.close();
      await pause(50);
      data = await (await get(admin)).json();
      assert.equal(data.totals.connections, 3);
      assert.equal(data.totals.reconnectingSeats, 1);
      assert.equal(data.rooms[0].connected, 1);
      assert(
        data.rooms[0].players.some((p) => p.name === "방문자" && !p.online),
      );
      await pause(2200);
      data = await (await get(admin)).json();
      assert.equal(data.totals.playing, 0);
      assert.equal(data.totals.reconnectingSeats, 0);
      duplicate.socket.close();
      lobbyGuest.socket.close();
      a.socket.close();
      await pause(60);
      data = await (await get(admin)).json();
      assert.equal(data.totals.connections, 0);
      assert.equal(data.totals.members, 0);
      await fetch(origin + "/api/logout", {
        method: "POST",
        headers: { Origin: origin, Cookie: admin },
      });
      assert.equal((await get(admin)).status, 401);
      assert.equal(
        (
          await fetch(origin + "/api/admin/status", {
            method: "POST",
            headers: { Origin: origin, Cookie: admin },
          })
        ).status,
        404,
      );
    } finally {
      sockets.forEach((s) => s.close());
      await app.stop();
      rmSync(folder, { recursive: true, force: true });
    }
  },
);
