import test from "node:test";
import sharp from "sharp";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { request as http } from "node:http";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { openDatabase } from "../server/database.ts";
import { xpTotal } from "../shared/account.ts";
import type { AccountResponse } from "../shared/account.ts";
import type { Down, Reply, Request, Snapshot, Up } from "../shared/games.ts";

const signupCode = randomBytes(32).toString("base64url");
async function listen(
  dbPath: string,
  trustProxy?: string,
  signupInviteCode = signupCode,
) {
  const running = createApp({
    dbPath,
    trustProxy,
    signupInviteCode,
    grace: 700,
    allowInsecure: false,
  });
  running.server.listen(0, "127.0.0.1");
  await once(running.server, "listening");
  const addr = running.server.address();
  assert(addr && typeof addr === "object");
  return { ...running, url: "http://127.0.0.1:" + addr.port };
}
async function client(url: string, cookie?: string) {
  const socket: Socket<Down, Up> = io(url, {
    forceNew: true,
    reconnection: false,
    extraHeaders: cookie ? { Cookie: cookie } : {},
  });
  let state: Snapshot;
  socket.on("state", (s) => {
    state = s;
  });
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
  });
  return {
    socket,
    get state() {
      return state;
    },
    req(m: Request): Promise<Reply> {
      return new Promise((resolve, reject) => {
        socket
          .timeout(2000)
          .emit("request", m, (error, res) =>
            error ? reject(error) : resolve(res),
          );
      });
    },
  };
}
async function account(url: string, cookie?: string): Promise<AccountResponse> {
  const res = await fetch(url + "/api/account", {
    headers: cookie ? { Cookie: cookie } : {},
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  return res.json() as Promise<AccountResponse>;
}
function post(
  url: string,
  kind: string,
  body?: object,
  cookie?: string,
  extras?: HeadersInit,
) {
  const headers = new Headers({
    Origin: url,
    "Content-Type": "application/json",
  });
  if (cookie) headers.set("Cookie", cookie);
  new Headers(extras).forEach((v, k) => headers.set(k, v));
  return fetch(url + "/api/" + kind, {
    method: "POST",
    headers,
    body: JSON.stringify(body ?? {}),
  });
}
const goodPassword = "a unique test passphrase 🔐";
const cookieOf = (res: Response) =>
  res.headers.get("set-cookie")?.split(";")[0];

test(
  "account seats, real match persistence, guest privacy, session rotation/revocation and restart",
  { timeout: 20000 },
  async (t) => {
    const folder = mkdtempSync(join(tmpdir(), "hanpan-account-"));
    const path = join(folder, "game.sqlite");
    let running = await listen(path);
    const connected: Awaited<ReturnType<typeof client>>[] = [];
    t.after(async () => {
      connected.forEach((p) => p.socket.close());
      await running.stop();
      rmSync(folder, { recursive: true, force: true });
    });
    const url = running.url;
    const pair = async (name: string, mode = "register", cookie?: string) => {
      const response = await post(
        url,
        mode,
        {
          username: name,
          password: goodPassword,
          ...(mode === "register" && { inviteCode: signupCode }),
        },
        cookie,
      );
      assert.equal(response.status, mode === "register" ? 201 : 200);
      assert.match(response.headers.get("set-cookie")!, /HttpOnly/i);
      assert.match(response.headers.get("set-cookie")!, /SameSite=Strict/i);
      const body = (await response.json()) as AccountResponse;
      assert.deepEqual(Object.keys(body.profile!).sort(), [
        "byGame",
        "displayName",
        "recent",
        "role",
        "stats",
        "username",
      ]);
      const value = cookieOf(response);
      assert(value);
      assert(!JSON.stringify(body).includes(value.split("=")[1]));
      assert(!JSON.stringify(body).includes(signupCode));
      return value;
    };
    assert.deepEqual(await account(url), {
      enabled: true,
      registrationOpen: true,
      profile: null,
      avatar: null,
    });
    for (const inviteCode of [undefined, "x".repeat(44)]) {
      const response = await post(url, "register", {
        username: "denied",
        password: goodPassword,
        inviteCode,
      });
      assert.equal(response.status, 403);
      assert(!response.headers.get("set-cookie"));
      assert(!(await response.text()).includes(signupCode));
    }
    assert.equal(
      (
        await post(url, "register", {
          username: "nope",
          password: "short",
          inviteCode: signupCode,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await post(
          url,
          "register",
          { username: "Usable", password: goodPassword },
          undefined,
          { Origin: "http://example.invalid" },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await post(url, "login", {
          username: "missing",
          password: goodPassword,
        })
      ).status,
      401,
    );
    const old = await pair("Owner_X");
    const aCookie = await pair("owner_x", "login", old);
    assert.notEqual(aCookie, old);
    assert.equal((await account(url, old)).profile, null);
    assert.equal((await account(url, aCookie)).profile?.username, "owner_x");
    assert.equal(
      (
        await post(url, "register", {
          username: "OWNER_X",
          password: goodPassword,
          inviteCode: signupCode,
        })
      ).status,
      409,
    );
    const bCookie = await pair("second_user");

    for (const [Cookie, displayName] of [[aCookie,"민트"],[bCookie,"망고"]]) { assert.equal((await fetch(url+"/api/account/nickname",{method:"POST",headers:{Origin:url,Cookie,"Content-Type":"application/json"},body:JSON.stringify({displayName})})).status,200); }
    const connect = async (cookie?: string) => {
      const c = await client(url, cookie);
      connected.push(c);
      return c;
    };
    const a = await connect(aCookie),
      b = await connect(bCookie),
      guest = await connect(),
      dupe = await connect(aCookie);
    const { code, token } = await a.req({
      kind: "create",
      name: "민트",
      game: "gomoku",
    });
    assert(code && token);
    assert((await dupe.req({ kind: "join", name: "새 이름", code })).error);
    assert((await guest.req({ kind: "resume", token, code })).reauth);
    assert((await b.req({ kind: "resume", token, code })).reauth);
    const bJoin = await b.req({ kind: "join", code, name: "망고" });
    assert(bJoin.token);
    const go = async (type: "start" | "cancel") => {
      await a.req({ kind: "sync" });
      assert(!(await a.req({ kind: type, rev: a.state.rev })).error);
    };
    await go("start");
    await go("cancel");
    assert.deepEqual((await account(url, aCookie)).profile?.stats, {
      win: 0,
      draw: 0,
      loss: 0,
    });
    await go("start");
    // Same client-facing actions as Go board: row 1 beats a staggered row 3.
    const moves = [0, 30, 1, 31, 2, 33, 3, 34, 4];
    for (let i = 0; i < moves.length; i++) {
      const actor = i % 2 ? b : a;
      await actor.req({ kind: "sync" });
      assert(
        !(
          await actor.req({
            kind: "move",
            rev: actor.state.rev,
            key: "put:" + moves[i],
          })
        ).error,
      );
    }
    assert(a.state.table?.result);
    await b.req({ kind: "sync" });
    assert.deepEqual(a.state.record, { outcome: "win", saved: true });
    assert.deepEqual(b.state.record, { outcome: "loss", saved: true });
    const roomPacket = JSON.stringify(b.state);
    for (const privateValue of ["owner_x", "second_user", token, aCookie])
      assert(!roomPacket.includes(privateValue));
    assert(
      (await a.req({ kind: "move", rev: a.state.rev, key: "put:5" })).error,
    );
    for (let i = 0; i < 3; i++) await a.req({ kind: "sync" });
    assert.deepEqual((await account(url, aCookie)).profile?.byGame.gomoku, {
      win: 1,
      draw: 0,
      loss: 0,
    });
    assert.deepEqual((await account(url, bCookie)).profile?.stats, {
      win: 0,
      draw: 0,
      loss: 1,
    });

    // Mixed account + guest: the same nickname does not bind the guest to an account.
    const other = await guest.req({
      kind: "create",
      name: "owner_x",
      game: "gomoku",
      userId: 1,
    } as Request);
    assert.match(other.error!, /로그인한 계정/);
    await a.req({ kind: "leave" });
    await b.req({ kind: "sync" });
    assert.equal(b.state.host, b.state.me);
    const mixed = await a.req({ kind: "create", name: "민트", game: "gomoku" });
    assert(mixed.code);
    assert(
      (await guest.req({ kind: "join", name: "owner_x", code: mixed.code }))
        .token,
    );
    await guest.req({ kind: "sync" });
    assert((await guest.req({ kind: "start", rev: guest.state.rev })).error);
    await go("start");
    const whiteWins = [30, 0, 31, 1, 33, 2, 34, 3, 35, 4];
    for (let i = 0; i < whiteWins.length; i++) {
      const actor = i % 2 ? guest : a;
      await actor.req({ kind: "sync" });
      assert(
        !(
          await actor.req({
            kind: "move",
            rev: actor.state.rev,
            key: "put:" + whiteWins[i],
          })
        ).error,
      );
    }
    assert.equal(guest.state.record, undefined);
    assert.equal((await account(url)).profile, null);
    const first = (await account(url, aCookie)).profile!;
    assert.deepEqual(first.stats, { win: 1, draw: 0, loss: 1 });
    assert.equal(xpTotal(first.stats), 17);
    assert.equal(first.recent.length, 2);

    const onLogout = new Promise<string>((resolve) =>
      a.socket.once("reauth", resolve),
    );
    assert.equal(
      (
        await post(url, "logout", undefined, aCookie, {
          Origin: "http://example.invalid",
        })
      ).status,
      403,
    );
    assert((await account(url, aCookie)).profile);
    assert.equal((await post(url, "logout", undefined, aCookie)).status, 200);
    await onLogout;
    assert.equal((await account(url, aCookie)).profile, null);
    assert((await a.req({ kind: "sync" })).error);
    connected.forEach((p) => p.socket.close());
    await running.stop();
    running = await listen(path, undefined, "");
    assert.equal((await account(running.url, aCookie)).profile, null);
    assert.equal((await account(running.url, bCookie)).profile?.stats.loss, 1);

    const login = await post(running.url, "login", {
      username: "owner_x",
      password: goodPassword,
    });
    const newCookie = cookieOf(login);
    assert(newCookie);
    assert.deepEqual((await account(running.url, newCookie)).profile, first);
    const restarted = await client(running.url, newCookie);
    connected.push(restarted);
    assert((await restarted.req({ kind: "resume", token, code })).error);
    assert.equal((await account(running.url)).registrationOpen, false);
    assert.equal(
      (
        await post(running.url, "register", {
          username: "closed_account",
          password: goodPassword,
          inviteCode: signupCode,
        })
      ).status,
      403,
    );
    const open = await restarted.req({
      kind: "create",
      name: "재접속",
      game: "gomoku",
    });
    assert(open.code);
    const restartedGuest = await client(running.url);
    connected.push(restartedGuest);
    assert(
      (
        await restartedGuest.req({
          kind: "join",
          code: open.code,
          name: "손님",
        })
      ).token,
    );

    const inspect = new DatabaseSync(path, { readOnly: true });
    try {
      assert.equal(
        inspect.prepare("PRAGMA user_version").get()!.user_version,
        7,
      );
      const hashes = inspect.prepare("SELECT password FROM users").all();
      assert.equal(new Set(hashes.map((v) => v.password)).size, 2);
      for (const h of hashes)
        assert.match(
          String(h.password),
          /^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64}$/,
        );
      for (const row of inspect.prepare("SELECT key FROM sessions").all()) {
        assert.match(String(row.key), /^[a-f0-9]{64}$/);
        assert.notEqual(row.key, newCookie.split("=")[1]);
      }
    } finally {
      inspect.close();
    }
  },
);

test("atomic match replay is idempotent, including tied seats", () => {
  const db = openDatabase(":memory:");
  try {
    const a = db.createUser("user_a", "unused")!;
    const b = db.createUser("user_b", "unused")!;
    const match = {
      id: "fixed",
      game: "yacht" as const,
      endedAt: 4000,
      players: [
        { userId: a.id, outcome: "draw" as const },
        { userId: b.id, outcome: "draw" as const },
      ],
    };
    assert.throws(() =>
      db.record({
        ...match,
        players: [match.players[0], { userId: -99, outcome: "loss" }],
      }),
    );
    assert.equal(db.profile(a).recent.length, 0);
    db.record(match);
    db.record(match);
    for (const user of [a, b]) {
      assert.deepEqual(db.profile(user).stats, { win: 0, draw: 1, loss: 0 });
      assert.equal(db.profile(user).recent.length, 1);
      assert.equal(xpTotal(db.profile(user).stats), 8);
    }
  } finally {
    db.close();
  }
});

test(
  "LAN HTTP keeps guest mode, trusted TLS terminator sets a host-only Secure cookie",
  { timeout: 10000 },
  async (t) => {
    const local = await listen(":memory:");
    const proxied = await listen(":memory:", "loopback");
    t.after(async () => {
      await Promise.all([local.stop(), proxied.stop()]);
    });
    const host = "club.example";
    const ext = {
      Host: host,
      Origin: "https://" + host,
      "X-Forwarded-Proto": "https",
    };
    const body = {
      username: "tlsuser",
      password: goodPassword,
      inviteCode: signupCode,
    };
    const throughProxy = (url: string, register: boolean) =>
      new Promise<{
        status: number | undefined;
        body: unknown;
        cookie: string | undefined;
      }>((resolve, reject) => {
        const req = http(
          url + "/api/" + (register ? "register" : "account"),
          {
            method: register ? "POST" : "GET",
            headers: { ...ext, "Content-Type": "application/json" },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on("data", (chunk: Buffer) => chunks.push(chunk));
            res.on("end", () =>
              resolve({
                status: res.statusCode,
                body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
                cookie: res.headers["set-cookie"]?.[0],
              }),
            );
            res.on("error", reject);
          },
        );
        req.on("error", reject);
        req.end(register ? JSON.stringify(body) : undefined);
      });
    assert.deepEqual((await throughProxy(local.url, false)).body, {
      enabled: false,
      registrationOpen: false,
      profile: null,
      avatar: null,
    });
    assert.equal((await throughProxy(local.url, true)).status, 403);
    const res = await throughProxy(proxied.url, true);
    assert.equal(res.status, 201);
    assert.match(
      res.cookie!,
      /^__Host-hanpan.sid=.*; Path=\/;.*; Secure; SameSite=Strict/i,
    );
  },
);

test(
  "session expiration and bounded credential attempts",
  { timeout: 15000 },
  async (t) => {
    const db = openDatabase(":memory:");
    const user = db.createUser("user_a", "unused")!;
    db.rotateSession("expired", user.id, Date.now() - 1, undefined);
    assert.equal(db.getSession("expired"), undefined);
    assert.equal(db.clearExpired().changes, 1);
    db.close();
    const instance = await listen(":memory:");
    t.after(() => instance.stop());
    for (let i = 0; i < 8; i++)
      assert.equal(
        (
          await post(instance.url, "login", {
            username: "not_found",
            password: goodPassword,
          })
        ).status,
        401,
      );
    const blocked = await post(instance.url, "login", {
      username: "not_found",
      password: goodPassword,
    });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get("retry-after"), "600");
  },
);

test(
  "wrong signup codes count toward the registration limit, separate from login",
  { timeout: 10000 },
  async (t) => {
    const setup = await listen(":memory:");
    t.after(() => setup.stop());
    for (let i = 0; i < 8; i++) {
      const failed = await post(setup.url, "register", {
        username: "attempt_" + i,
        password: goodPassword,
        inviteCode: "x".repeat(44),
      });
      assert.equal(failed.status, 403);
    }
    const limited = await post(setup.url, "register", {
      username: "valid_invite",
      password: goodPassword,
      inviteCode: signupCode,
    });
    assert.equal(limited.status, 429);
    assert.equal(
      (
        await post(setup.url, "login", {
          username: "valid_invite",
          password: goodPassword,
        })
      ).status,
      401,
    );
  },
);

test(
  "profile photo is a private, revocable, bounded raster derivative with room-only live updates",
  { timeout: 15000 },
  async (t) => {
    const running = await listen(":memory:");
    const url = running.url;
    const sockets: Awaited<ReturnType<typeof client>>[] = [];
    t.after(async () => {
      sockets.forEach((p) => p.socket.close());
      await running.stop();
    });
    const identify = async (username: string) => {
      const res = await post(url, "register", {
        username,
        password: goodPassword,
        inviteCode: signupCode,
      });
      assert.equal(res.status, 201);
      const body = (await res.json()) as AccountResponse;
      assert.equal(body.avatar, null);
      const cookie = cookieOf(res);
      assert(cookie);
      return cookie;
    };
    const owner = await identify("avatar_owner"),
      peer = await identify("avatar_peer"),
      other = await identify("avatar_other");
    const open = await client(url, owner);
    sockets.push(open);
    const waiting = await open.req({
      kind: "create",
      game: "one",
      name: "카드 친구",
    });
    assert(waiting.code);
    const second = await client(url, peer);
    sockets.push(second);
    const guest = await client(url);
    sockets.push(guest);
    assert(
      (await second.req({ kind: "join", code: waiting.code, name: "옆자리" }))
        .token,
    );
    assert(
      (await guest.req({ kind: "join", code: waiting.code, name: "손님" }))
        .token,
    );
    const mutate = (
      method: string,
      cookie?: string,
      data?: Uint8Array,
      type = "image/png",
      origin = url,
    ) =>
      fetch(url + "/api/account/avatar", {
        method,
        headers: {
          Origin: origin,
          ...(cookie && { Cookie: cookie }),
          ...(data && { "Content-Type": type }),
        },
        body: data ? new Blob([Buffer.from(data)]) : undefined,
      });
    const pixels = sharp({
      create: { width: 580, height: 270, channels: 3, background: "#5b8269" },
    });
    const photo = await pixels
      .clone()
      .withMetadata({ orientation: 6 })
      .png()
      .toBuffer();
    const jpeg = await pixels.clone().jpeg({ progressive: true }).toBuffer();
    const doGet = (
      ref: string,
      cookie?: string,
      extra?: Record<string, string>,
    ) =>
      fetch(url + ref, {
        headers: { ...(cookie && { Cookie: cookie }), ...extra },
      });
    assert.equal((await mutate("POST", undefined, photo)).status, 401);
    assert.equal((await mutate("DELETE")).status, 401);
    assert.equal(
      (await mutate("POST", owner, photo, "image/png", "https://example.test"))
        .status,
      403,
    );
    assert.equal(
      (await mutate("POST", owner, photo, "image/svg+xml")).status,
      415,
    );
    assert.equal(
      (await mutate("POST", owner, photo, "image/jpeg")).status,
      422,
    );
    assert.equal(
      (await mutate("POST", owner, Buffer.alloc(2 * 1024 * 1024 + 1))).status,
      413,
    );
    assert.equal(
      (
        await mutate(
          "POST",
          owner,
          Buffer.concat([photo, Buffer.from("trailing")]),
        )
      ).status,
      422,
    );
    assert.equal(
      (
        await mutate(
          "POST",
          owner,
          Buffer.concat([
            jpeg,
            Buffer.from("trailing"),
            Buffer.from([255, 217]),
          ]),
          "image/jpeg",
        )
      ).status,
      422,
    );
    const tall = await sharp({
      create: { width: 5, height: 4097, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer();
    assert.equal((await mutate("POST", owner, tall)).status, 422);
    let guestEvents = 0;
    guest.socket.on("seatAvatars", () => guestEvents++);
    const updated = new Promise<Parameters<Down["seatAvatars"]>[0]>((resolve) =>
      second.socket.once("seatAvatars", resolve),
    );
    const res = await mutate("POST", owner, photo);
    assert.equal(res.status, 200);
    const { avatar } = (await res.json()) as { avatar: string };
    assert.match(avatar, /^\/api\/avatars\/[A-Za-z0-9_-]{32}$/);
    assert.equal((await updated).avatars[0], avatar);
    assert.equal((await account(url, owner)).avatar, avatar);
    assert.equal((await account(url, peer)).avatar, null);
    assert.equal((await doGet(avatar)).status, 404);
    assert.equal((await doGet(avatar, other)).status, 404);
    assert.equal(
      (await doGet(avatar, peer, { "Sec-Fetch-Site": "cross-site" })).status,
      404,
    );
    const delivery = await doGet(avatar, peer);
    assert.equal(delivery.status, 200);
    assert.equal(delivery.headers.get("content-type"), "image/webp");
    assert.equal(delivery.headers.get("cache-control"), "no-store");
    assert.equal(
      delivery.headers.get("cross-origin-resource-policy"),
      "same-origin",
    );
    const served = await sharp(
      Buffer.from(await delivery.arrayBuffer()),
    ).metadata();
    assert.deepEqual(
      [
        served.format,
        served.width,
        served.height,
        served.exif,
        served.xmp,
        served.icc,
      ],
      ["webp", 256, 256, undefined, undefined, undefined],
    );
    assert.equal(guestEvents, 0);
    assert(second.state.players.every((p) => p.avatar === undefined)); // updates never mutate board snapshots
    assert(!JSON.stringify(guest.state).includes(avatar));
    const next = new Promise<Parameters<Down["seatAvatars"]>[0]>((resolve) =>
      second.socket.once("seatAvatars", resolve),
    );
    const replaced = await mutate("POST", owner, jpeg, "image/jpeg");
    assert.equal(replaced.status, 200);
    const replacement = ((await replaced.json()) as { avatar: string }).avatar;
    assert.notEqual(replacement, avatar);
    assert.equal((await next).avatars[0], replacement);
    assert.equal((await doGet(avatar, owner)).status, 404);
    const drop = new Promise<Snapshot>((resolve) =>
      open.socket.once("state", resolve),
    );
    second.socket.disconnect();
    await drop;
    assert.equal((await doGet(replacement, peer)).status, 404);
    const removed = await mutate("DELETE", owner);
    assert.equal(removed.status, 200);
    assert.deepEqual(await removed.json(), { avatar: null });
    assert.equal((await doGet(replacement, owner)).status, 404);
    assert.equal((await account(url, owner)).avatar, null);
  },
);
