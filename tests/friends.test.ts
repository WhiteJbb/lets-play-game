import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import sharp from "sharp";
import { io, type Socket } from "socket.io-client";
import { openDatabase } from "../server/database.ts";
import { createApp } from "../server/app.ts";
import type { Down, Up, Snapshot, Request, Reply } from "../shared/games.ts";
import type { FriendCommand, FriendList } from "../shared/friends.ts";

async function fixture(
  t: TestContext,
  alreadyFriends = true,
  invitationMs?: number,
) {
  const folder = mkdtempSync(join(tmpdir(), "table-friends-"));
  const dbPath = join(folder, "test.sqlite");
  const db = openDatabase(dbPath);
  const cookies = new Map<string, string>();
  for (const username of ["alice", "berry", "carol"]) {
    const user = db.createUser(username, "unused")!;
    db.setDisplayName(
      user.id,
      { alice: "모카", berry: "라떼", carol: "카라" }[username]!,
    );
    const token = randomBytes(32).toString("base64url");
    const key = createHash("sha256").update(token).digest("hex");
    db.rotateSession(key, user.id, Date.now() + 3600_000, undefined);
    cookies.set(username, "hanpan.sid=" + token);
  }
  if (alreadyFriends) {
    const a = db.friends.lookup("alice")!,
      b = db.friends.lookup("berry")!;
    assert(db.friends.change("add", a, b));
    assert(db.friends.change("accept", b, a));
  }
  db.close();
  const app = createApp({ dbPath, invitationMs });
  app.server.listen(0, "127.0.0.1");
  await once(app.server, "listening");
  const address = app.server.address();
  assert(address && typeof address === "object");
  const url = "http://127.0.0.1:" + address.port;
  const tabs: Socket<Down, Up>[] = [];
  t.after(async () => {
    tabs.forEach((tab) => tab.close());
    await app.stop();
    rmSync(folder, { recursive: true, force: true });
  });
  async function tab(username?: string) {
    const socket: Socket<Down, Up> = io(url, {
      forceNew: true,
      reconnection: false,
      extraHeaders: username ? { Cookie: cookies.get(username)! } : {},
    });
    tabs.push(socket);
    let social: FriendList | null | undefined;
    let room: Snapshot | undefined;
    socket.on("friends", (list) => {
      social = list;
    });
    socket.on("state", (s) => {
      room = s;
    });
    await new Promise<void>((resolve, reject) => {
      socket.once(username ? "friends" : "connect", () => resolve());
      socket.once("connect_error", reject);
    });
    function req(msg: Request): Promise<Reply> {
      return socket.timeout(2000).emitWithAck("request", msg);
    }
    return {
      socket,
      req,
      get room() {
        return room;
      },
      get list() {
        return social;
      },
      friend: (friend: FriendCommand) => req({ kind: "friends", friend }),
      accept: (invitation: string, code?: string) =>
        req({ kind: "acceptInvite", name: "방문자", invitation, code }),
    };
  }
  async function logout(username: string) {
    const r = await fetch(url + "/api/logout", {
      method: "POST",
      headers: { Origin: url, Cookie: cookies.get(username)! },
    });
    assert.equal(r.status, 200);
  }
  return { tab, logout, url, cookies };
}
async function until(ok: () => boolean) {
  for (let i = 0; i < 100; i++) {
    if (ok()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
  assert.fail("expected socket update");
}

test("only accepted friends get presence, tabs count once, logout revokes every connected tab", async (t) => {
  const { tab, logout } = await fixture(t, false);
  const a = await tab("alice"),
    b = await tab("berry"),
    other = await tab("carol"),
    guest = await tab();
  assert.equal(guest.list, undefined);
  assert((await guest.friend({ action: "add", username: "alice" })).error);
  assert((await a.friend({ action: "add", username: "alice" })).error);
  assert((await a.friend({ action: "add", username: "berry*" })).error);
  assert((await a.friend({ action: "add", username: "ber" })).error);
  assert(!(await a.friend({ action: "add", username: "BeRRY" })).error);
  await until(() => b.list?.incoming.includes("alice") === true);
  assert.deepEqual(a.list?.friends, []);
  assert.deepEqual(b.list?.friends, []);
  assert.deepEqual(a.list?.outgoing, ["berry"]);
  assert((await a.friend({ action: "accept", username: "berry" })).error);
  assert((await b.friend({ action: "add", username: "alice" })).error);
  assert((await other.friend({ action: "accept", username: "alice" })).error);
  assert(!(await b.friend({ action: "accept", username: "alice" })).error);
  await until(() => a.list?.friends[0]?.online === true);
  assert.deepEqual(other.list?.friends, []);
  assert.deepEqual(other.list?.incoming, []);
  assert((await a.friend({ action: "decline", username: "berry" })).error);

  const tab2 = await tab("berry");
  b.socket.close();
  assert(!(await a.req({ kind: "create", name: "초대자", game: "one" })).error);
  assert(!(await a.friend({ action: "invite", username: "berry" })).error);
  await until(() => tab2.list?.invitations.length === 1);
  const id = tab2.list!.invitations[0].id;
  const tab3 = await tab("berry");
  assert.equal(tab3.list?.invitations[0]?.id, id);
  await logout("berry");
  await until(
    () =>
      tab2.list === null && tab3.list === null && !a.list?.friends[0]?.online,
  );
  assert((await tab2.accept(id)).error);
  assert((await tab3.friend({ action: "remove", username: "alice" })).error);
  assert((await a.friend({ action: "invite", username: "berry" })).error);
  assert.equal(guest.list, undefined);
});

test("only named recipients can accept; no code/token/seat leaks, single use and no auto-join", async (t) => {
  const { tab } = await fixture(t);
  const a = await tab("alice"),
    b = await tab("berry"),
    other = await tab("carol"),
    guest = await tab();
  const invite = () => a.friend({ action: "invite", username: "berry" });
  assert((await invite()).error);
  const { code, token } = await a.req({
    kind: "create",
    name: "모카",
    game: "one",
  });
  assert(code && token);
  assert((await a.friend({ action: "invite", username: "carol" })).error);
  assert(!(await guest.req({ kind: "join", code, name: "손님" })).error);
  assert((await guest.friend({ action: "invite", username: "berry" })).error);
  assert(!(await invite()).error);
  await until(() => b.list?.invitations.length === 1);
  const card = b.list!.invitations[0];
  assert.equal(card.from, "alice");
  assert.equal(card.game, "one");
  assert.deepEqual(Object.keys(card).sort(), [
    "expiresAt",
    "from",
    "game",
    "id",
  ]);
  assert.equal(b.room, undefined);
  assert(!JSON.stringify(b.list).includes(code));
  assert(!JSON.stringify(b.list).includes(token));
  assert(!JSON.stringify(a.list).includes(card.id));
  assert(!JSON.stringify(other.list).includes(card.id));
  assert(!JSON.stringify(guest.room).includes(card.id));
  assert.equal(guest.list, undefined);
  assert((await invite()).error);
  assert((await other.accept(card.id, code)).error);
  assert((await guest.accept(card.id, code)).error);
  assert(
    (await other.friend({ action: "dismiss", invitation: card.id })).error,
  );
  assert((await b.accept("not-an-invite", code)).error);
  const join = await b.req({
    kind: "acceptInvite",
    invitation: card.id,
    name: "모카",
  });
  assert.equal(join.code, code);
  assert(join.token && join.token !== token);
  await until(
    () => b.list?.invitations.length === 0 && a.room?.players.length === 3,
  );
  assert(!JSON.stringify(guest.room).includes("berry"));
  assert(!(await b.req({ kind: "leave" })).error);
  assert((await b.accept(card.id)).error);
  assert((await invite()).error);
});

for (const reason of [
  "full",
  "start",
  "leave",
  "change",
  "remove",
  "dismiss",
  "expired",
  "logout",
]) {
  test("an invitation stops working after " + reason, async (t) => {
    const { tab, logout } = await fixture(
      t,
      true,
      reason === "expired" ? 200 : undefined,
    );
    const a = await tab("alice"),
      b = await tab("berry"),
      guest = await tab();
    const { code } = await a.req({
      kind: "create",
      name: "호스트",
      game: reason === "full" ? "gomoku" : "one",
    });
    assert(code);
    assert(!(await a.friend({ action: "invite", username: "berry" })).error);
    await until(() => b.list?.invitations.length === 1);
    const invitation = b.list!.invitations[0].id;
    if (reason === "start" || reason === "full") {
      assert(!(await guest.req({ kind: "join", code, name: "손님" })).error);
      await until(() => a.room?.players.length === 2);
    }
    switch (reason) {
      case "start":
        assert(!(await a.req({ kind: "start", rev: a.room!.rev })).error);
        break;
      case "leave":
        assert(!(await a.req({ kind: "leave" })).error);
        break;
      case "change":
        assert(
          !(await a.req({ kind: "choose", rev: a.room!.rev, game: "yacht" }))
            .error,
        );
        break;
      case "remove":
        assert(
          !(await a.friend({ action: "remove", username: "berry" })).error,
        );
        break;
      case "dismiss":
        assert(!(await b.friend({ action: "dismiss", invitation })).error);
        break;
      case "expired":
        await new Promise((r) => setTimeout(r, 250));
        break;
      case "logout":
        await logout("alice");
        break;
    }
    if (reason !== "expired")
      await until(() => b.list?.invitations.length === 0);
    assert((await b.accept(invitation, code)).error);
    assert.equal(b.room, undefined);
  });
}

test("decline/cancel are directional, repeated requests limited, untrusted commands do not grant access", async (t) => {
  const { tab } = await fixture(t, false);
  const a = await tab("alice"),
    b = await tab("berry"),
    c = await tab("carol");
  assert(!(await a.friend({ action: "add", username: "berry" })).error);
  assert((await a.friend({ action: "decline", username: "berry" })).error);
  assert((await b.friend({ action: "cancel", username: "alice" })).error);
  assert(!(await b.friend({ action: "decline", username: "alice" })).error);
  assert((await a.friend({ action: "add", username: "berry" })).error);
  assert(!(await c.friend({ action: "add", username: "berry" })).error);
  assert(!(await c.friend({ action: "cancel", username: "berry" })).error);
  assert((await b.friend({ action: "accept", username: "carol" })).error);
  assert(
    (
      await b.req({
        kind: "friends",
        friend: { action: "constructor", username: "alice" },
      } as unknown as Request)
    ).error,
  );
  assert.deepEqual(b.list?.friends, []);
  assert.deepEqual(b.list?.incoming, []);
});

test("accepted friends see live profile photos outside rooms; pending/strangers/guests cannot", async (t) => {
  const { tab, url, cookies, logout } = await fixture(t, false);
  const a = await tab("alice"),
    b = await tab("berry"),
    c = await tab("carol"),
    guest = await tab();
  const photo = await sharp({
    create: { width: 80, height: 80, channels: 3, background: "#987465" },
  })
    .png()
    .toBuffer();
  const upload = () =>
    fetch(url + "/api/account/avatar", {
      method: "POST",
      headers: {
        Origin: url,
        Cookie: cookies.get("berry")!,
        "Content-Type": "image/png",
      },
      body: new Blob([photo]),
    });
  const read = (
    path: string,
    name?: string,
    extra: Record<string, string> = {},
  ) =>
    fetch(url + path, {
      headers: { ...(name && { Cookie: cookies.get(name)! }), ...extra },
    });
  const res = await upload();
  assert.equal(res.status, 200);
  const { avatar } = (await res.json()) as { avatar: string };
  assert.equal((await read(avatar, "berry")).status, 200);
  assert.equal((await read(avatar, "alice")).status, 404);
  assert(!(await a.friend({ action: "add", username: "berry" })).error);
  await until(() => b.list?.incoming.includes("alice") === true);
  assert(!JSON.stringify(a.list).includes(avatar));
  assert(!JSON.stringify(b.list).includes(avatar));
  assert.equal((await read(avatar, "alice")).status, 404);
  assert(!(await b.friend({ action: "accept", username: "alice" })).error);
  await until(() => a.list?.friends[0]?.avatar === avatar);
  assert.equal(b.list?.friends[0]?.avatar, null);
  const delivered = await read(avatar, "alice");
  assert.equal(delivered.status, 200);
  assert.equal(delivered.headers.get("content-type"), "image/webp");
  assert.equal(delivered.headers.get("cache-control"), "no-store");
  assert.equal((await read(avatar, "carol")).status, 404);
  assert.equal((await read(avatar)).status, 404);
  assert.equal(
    (await read(avatar, "alice", { "Sec-Fetch-Site": "cross-site" })).status,
    404,
  );
  assert(!JSON.stringify(c.list).includes(avatar));
  assert.equal(guest.list, undefined);
  const replacement = ((await (await upload()).json()) as { avatar: string })
    .avatar;
  assert.notEqual(replacement, avatar);
  await until(() => a.list?.friends[0]?.avatar === replacement);
  assert.equal((await read(avatar, "alice")).status, 404);
  assert.equal((await read(replacement, "alice")).status, 200);
  const del = await fetch(url + "/api/account/avatar", {
    method: "DELETE",
    headers: { Origin: url, Cookie: cookies.get("berry")! },
  });
  assert.equal(del.status, 200);
  await until(() => a.list?.friends[0]?.avatar === null);
  assert.equal((await read(replacement, "alice")).status, 404);
  const final = ((await (await upload()).json()) as { avatar: string }).avatar;
  await until(() => a.list?.friends[0]?.avatar === final);
  await logout("berry");
  await until(() => a.list?.friends[0]?.online === false);
  assert.equal((await read(final, "alice")).status, 200); // friendship, not online presence, grants access
  assert(!(await a.friend({ action: "remove", username: "berry" })).error);
  await until(() => a.list?.friends.length === 0);
  assert.equal((await read(final, "alice")).status, 404);
});

test("waiting seat actions resolve only same-room identities and publish viewer-only relationship states", async (t) => {
  const { tab } = await fixture(t, false);
  const a = await tab("alice"),
    b = await tab("berry"),
    stranger = await tab("carol"),
    guest = await tab();
  const created = await a.req({ kind: "create", game: "one" });
  await b.req({ kind: "join", code: created.code });
  await guest.req({ kind: "join", code: created.code, name: "손님" });
  await until(() => a.room?.players.length === 3);
  assert.deepEqual(a.room?.seatContacts, ["self", "none", "guest"]);
  assert.deepEqual(b.room?.seatContacts, ["none", "self", "guest"]);
  assert.equal(guest.room?.seatContacts, undefined);
  const revision = a.room!.rev;
  const add = { action: "roomAdd", seat: 1, revision } as const;
  assert((await stranger.friend(add)).error);
  assert((await guest.friend(add)).error);
  assert((await a.friend({ ...add, seat: -1 })).error);
  assert((await a.friend({ ...add, seat: 0 })).error);
  assert((await a.friend({ ...add, seat: 2 })).error);
  assert((await a.friend({ ...add, seat: 99 })).error);
  assert((await a.friend({ ...add, revision: revision - 1 })).error);
  assert(!(await a.friend(add)).error);
  await until(() => a.room?.seatContacts?.[1] === "outgoing");
  await until(() => b.room?.seatContacts?.[0] === "incoming");
  assert((await a.friend({ action: "roomAccept", seat: 1, revision })).error);
  assert(!(await b.friend({ action: "roomAccept", seat: 0, revision })).error);
  await until(() => a.room?.seatContacts?.[1] === "friend");
  assert.equal(b.room?.seatContacts?.[0], "friend");
  assert.equal(a.list?.friends[0].username, "berry");
  const serialized = JSON.stringify(a.room?.players);
  assert(
    !serialized.includes("userId") &&
      !serialized.includes("sessionKey") &&
      !serialized.includes("token"),
  );
  assert(!(await b.friend({ action: "remove", username: "alice" })).error);
  await until(() => a.room?.seatContacts?.[1] === "none");
  assert(!(await a.req({ kind: "start", rev: a.room!.rev })).error);
  assert((await a.friend(add)).error);
  await until(() => !!a.room?.table);
  assert.equal(a.room?.seatContacts, undefined);
});

test("stale waiting seat request cannot target a replacement after a leave", async (t) => {
  const { tab } = await fixture(t, false);
  const a = await tab("alice"),
    b = await tab("berry"),
    c = await tab("carol");
  const created = await a.req({ kind: "create", game: "one" });
  await b.req({ kind: "join", code: created.code });
  await until(() => a.room?.players.length === 2);
  const old = a.room!.rev;
  await b.req({ kind: "leave" });
  await c.req({ kind: "join", code: created.code });
  await until(() => a.room?.players[1]?.name === "카라");
  assert((await a.friend({ action: "roomAdd", seat: 1, revision: old })).error);
  assert.deepEqual(a.list?.outgoing, []);
  c.socket.close();
  await until(() => a.room?.players[1]?.online === false);
  assert(
    (await a.friend({ action: "roomAdd", seat: 1, revision: a.room!.rev }))
      .error,
  );
});
