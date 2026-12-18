import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import type { Down, Up, Request, Reply, Snapshot } from "../shared/games.ts";

test("Renju: two real sockets cannot bypass 33; legal reply and sync preserve the same board", async () => {
  const signupInviteCode = randomBytes(32).toString("base64url");
  const { server, stop } = createApp({ dbPath: ":memory:", signupInviteCode });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert(addr && typeof addr === "object");
  const url = "http://127.0.0.1:" + addr.port;
  const sockets: Socket<Down, Up>[] = [];
  async function client(cookie?: string) {
    const socket: Socket<Down, Up> = io(url, {
      forceNew: true,
      extraHeaders: cookie ? { Cookie: cookie } : {},
    });
    sockets.push(socket);
    let state: Snapshot;
    socket.on("state", (s) => (state = s));
    await new Promise<void>((resolve) => socket.once("connect", resolve));
    return {
      get state() {
        return state;
      },
      req: (request: Request) =>
        new Promise<Reply>((resolve) =>
          socket.emit("request", request, resolve),
        ),
    };
  }
  try {
    const response = await fetch(url + "/api/register", {
      method: "POST",
      headers: { Origin: url, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "renju_socket",
        password: "renju socket passphrase",
        inviteCode: signupInviteCode,
      }),
    });
    assert.equal(response.status, 201);
    const a = await client(response.headers.get("set-cookie")!.split(";")[0]),
      b = await client();
    const created = await a.req({
      kind: "create",
      game: "gomoku",
      name: "Black",
    });
    assert(created.code);
    assert(
      !(await b.req({ kind: "join", code: created.code, name: "White" })).error,
    );
    await a.req({ kind: "sync" });
    assert(!(await a.req({ kind: "start", rev: a.state.rev })).error);
    const coordinates = [
      [111, 0],
      [113, 2],
      [97, 4],
      [127, 6],
    ];
    for (const [black, white] of coordinates) {
      await a.req({ kind: "sync" });
      assert(
        !(await a.req({ kind: "move", rev: a.state.rev, key: "put:" + black }))
          .error,
      );
      await b.req({ kind: "sync" });
      assert(
        !(await b.req({ kind: "move", rev: b.state.rev, key: "put:" + white }))
          .error,
      );
    }
    await a.req({ kind: "sync" });
    const before = structuredClone(a.state.table),
      revision = a.state.rev;
    assert.equal(before?.forbidden?.[112], "double-three");
    assert(
      (await a.req({ kind: "move", rev: revision, key: "put:112" })).error,
    );
    await a.req({ kind: "sync" });
    assert.equal(a.state.rev, revision);
    assert.deepEqual(a.state.table, before);
    assert(
      !(await a.req({ kind: "move", rev: a.state.rev, key: "put:110" })).error,
    );
    await b.req({ kind: "sync" });
    assert.equal(b.state.table?.grid?.[110], 1);
    assert.equal(b.state.table?.forbidden, undefined);
    assert(
      !(await b.req({ kind: "move", rev: b.state.rev, key: "put:112" })).error,
    );
    await a.req({ kind: "sync" });
    assert.equal(a.state.table?.grid?.[112], 2);
    assert.deepEqual(a.state.table?.grid, b.state.table?.grid);
  } finally {
    for (const socket of sockets) socket.disconnect();
    await stop();
  }
});
