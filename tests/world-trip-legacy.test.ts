import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { catalog, gameId, ids } from "../shared/games.ts";
import { createApp } from "../server/app.ts";
import { openDatabase } from "../server/database.ts";
import type { AccountResponse } from "../shared/account.ts";

test("world-trip is the only catalog game for a legacy market input", () => {
  assert.equal(gameId("market"), "world-trip");
  assert.equal(gameId("world-trip"), "world-trip");
  assert.equal(gameId("other"), undefined);
  assert.equal(gameId("__proto__"), undefined);
  assert.equal(ids.filter((id) => gameId(id) === "world-trip").length, 1);
  assert(!Object.hasOwn(catalog, "market"));
  assert.equal(catalog["world-trip"].name, "세계일주");
});
test(
  "account API combines old and new game IDs without rewriting archived rows",
  { timeout: 15000 },
  async (t) => {
    const directory = mkdtempSync(join(tmpdir(), "world-trip-legacy-"));
    const dbPath = join(directory, "scores.db");
    const invite = randomBytes(32).toString("base64url");
    const running = createApp({ dbPath, signupInviteCode: invite });
    t.after(async () => {
      await running.stop();
      rmSync(directory, { recursive: true, force: true });
    });
    running.server.listen(0, "127.0.0.1");
    await once(running.server, "listening");
    const addr = running.server.address();
    assert(addr && typeof addr !== "string");
    const origin = "http://127.0.0.1:" + addr.port;
    const reg = await fetch(origin + "/api/register", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "legacy_room",
        password: "local test account phrase",
        inviteCode: invite,
      }),
    });
    assert.equal(reg.status, 201);
    const cookie = reg.headers.get("set-cookie")?.split(";")[0];
    assert(cookie);
    const userId = (await readId())!;
    async function readId() {
      const store = openDatabase(dbPath);
      try {
        return store.findUser("legacy_room")?.id;
      } finally {
        store.close();
      }
    }
    const archive = new DatabaseSync(dbPath);
    try {
      const match = archive.prepare("INSERT INTO matches VALUES (?,?,?)");
      const entry = archive.prepare("INSERT INTO results VALUES (?,?,?)");
      match.run("old-v1", "market", 10);
      entry.run("old-v1", userId, "win");
      match.run("other", "yacht", 11);
      entry.run("other", userId, "loss");
      const db = openDatabase(dbPath);
      try {
        db.record({
          id: "current-v2",
          game: "world-trip",
          endedAt: 12,
          players: [{ userId, outcome: "win" }],
        });
        db.record({
          id: "current-v2",
          game: "world-trip",
          endedAt: 12,
          players: [{ userId, outcome: "win" }],
        });
        db.record({
          id: "current-draw",
          game: "world-trip",
          endedAt: 13,
          players: [{ userId, outcome: "draw" }],
        });
      } finally {
        db.close();
      }
      const res = await fetch(origin + "/api/account", {
        headers: { Cookie: cookie },
      });
      assert.equal(res.status, 200);
      const { profile } = (await res.json()) as AccountResponse;
      assert.deepEqual(profile?.stats, { win: 2, draw: 1, loss: 1 });
      assert.deepEqual(profile?.byGame, {
        "world-trip": { win: 2, draw: 1, loss: 0 },
        yacht: { win: 0, draw: 0, loss: 1 },
      });
      assert.deepEqual(
        profile?.recent.map(({ game, outcome }) => [game, outcome]),
        [
          ["world-trip", "draw"],
          ["world-trip", "win"],
          ["yacht", "loss"],
          ["world-trip", "win"],
        ],
      );
      assert.equal(
        archive.prepare("SELECT game FROM matches WHERE id=?").get("old-v1")
          ?.game,
        "market",
      );
      assert.equal(
        archive.prepare("SELECT game FROM matches WHERE id=?").get("current-v2")
          ?.game,
        "world-trip",
      );
    } finally {
      archive.close();
    }
  },
);
