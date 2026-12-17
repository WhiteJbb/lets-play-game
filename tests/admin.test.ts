import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/app.ts";
import { openDatabase } from "../server/database.ts";
import { hashPassword } from "../server/passwords.ts";
import type { AccountResponse } from "../shared/account.ts";

const original = "synthetic admin test phrase";
const different = "different test phrase only";
const invite = randomBytes(32).toString("base64url");
function temporary(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "hanpan-bootstrap-test-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  return join(dir, "accounts.sqlite");
}
function bootstrap(
  path: string,
  username: string | undefined,
  secret: string,
  args = ["--stdin"],
) {
  const proc = spawnSync(process.execPath, ["server/admin.ts", ...args], {
    input: secret + "\n",
    encoding: "utf8",
    env: { ...process.env, ADMIN_USERNAME: username ?? "admin", DB_PATH: path },
    timeout: 7000,
  });
  assert.ifError(proc.error);
  for (const content of [proc.stdout, proc.stderr]) {
    assert(!content.includes(original));
    assert(!content.includes(different));
  }
  return proc;
}
async function serve(path: string, signupInviteCode: string) {
  const running = createApp({
    dbPath: path,
    signupInviteCode,
    allowInsecure: false,
  });
  running.server.listen(0, "127.0.0.1");
  await once(running.server, "listening");
  const addr = running.server.address();
  assert(addr && typeof addr === "object");
  const origin = "http://127.0.0.1:" + addr.port;
  return {
    stop: running.stop,
    post: async (route: string, body: object) =>
      fetch(origin + "/api/" + route, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
  };
}

test(
  "bootstrap creates the first admin with signup closed; repeats do not replace it",
  { timeout: 15000 },
  async (t) => {
    const path = temporary(t);
    assert.equal(bootstrap(path, undefined, original).status, 0);
    const firstDb = openDatabase(path);
    const initial = firstDb.findUser("admin");
    assert.equal(initial?.role, "admin");
    assert.match(
      initial?.password ?? "",
      /^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64}$/,
    );
    firstDb.close();
    const repeating = bootstrap(path, undefined, different);
    assert.equal(repeating.status, 0);
    assert.match(repeating.stdout, /이미 있어요/);
    assert.equal(bootstrap(path, "second_admin", different).status, 1);
    const recheck = openDatabase(path);
    assert.equal(recheck.findUser("admin")?.password, initial?.password);
    assert.equal(recheck.findUser("second_admin"), undefined);
    recheck.close();

    const { post, stop } = await serve(path, "");
    try {
      assert.equal(
        (
          await post("register", {
            username: "ordinary_player",
            password: original,
            inviteCode: invite,
          })
        ).status,
        403,
      );
      const rejected = await post("login", {
        username: "admin",
        password: different,
      });
      assert.equal(rejected.status, 401);
      const accepted = await post("login", {
        username: "admin",
        password: original,
      });
      assert.equal(accepted.status, 200);
      const data = (await accepted.json()) as AccountResponse;
      assert.equal(data.profile?.role, "admin");
      assert.equal(data.registrationOpen, false);
    } finally {
      await stop();
    }
  },
);

test(
  "registration ignores role requests; the default admin username is reserved",
  { timeout: 10000 },
  async () => {
    const { post, stop } = await serve(":memory:", invite);
    try {
      const supplied = {
        password: original,
        inviteCode: invite,
        role: "admin",
      };
      assert.equal(
        (await post("register", { ...supplied, username: "ADMIN" })).status,
        409,
      );
      const account = await post("register", {
        ...supplied,
        username: "player_a",
      });
      assert.equal(account.status, 201);
      assert.equal(
        ((await account.json()) as AccountResponse).profile?.role,
        "player",
      );
      const login = await post("login", { ...supplied, username: "player_a" });
      assert.equal(
        ((await login.json()) as AccountResponse).profile?.role,
        "player",
      );
    } finally {
      await stop();
    }
  },
);

test(
  "migration and admin bootstrap never repurpose an existing ordinary account",
  { timeout: 15000 },
  async (t) => {
    const path = temporary(t);
    const seed = openDatabase(path);
    const hash = await hashPassword(original);
    const user = seed.createUser("admin", hash)!;
    seed.record({
      id: "existing_match",
      game: "yacht",
      endedAt: 10,
      players: [{ userId: user.id, outcome: "win" }],
    });
    seed.close();
    // Restore the old v1 shape, with an existing user's account and result.
    const before = new DatabaseSync(path);
    before.exec(
      "DROP TABLE account_avatars; DROP TABLE friendships; DROP INDEX users_single_admin; ALTER TABLE users DROP COLUMN role; PRAGMA user_version = 1;",
    );
    before.close();
    const conflict = bootstrap(path, undefined, different);
    assert.equal(conflict.status, 1);
    assert.match(conflict.stderr, /일반 계정으로 사용 중/);
    assert.equal(bootstrap(path, "my_admin", different).status, 0);
    const after = openDatabase(path);
    const migrated = after.findUser("admin")!;
    assert.equal(migrated.role, "player");
    assert.equal(migrated.password, hash);
    assert.deepEqual(after.profile(migrated).stats, {
      win: 1,
      draw: 0,
      loss: 0,
    });
    assert.equal(after.findUser("my_admin")?.role, "admin");
    after.close();
  },
);

test("bootstrap refuses passwords supplied as command arguments", (t) => {
  const proc = bootstrap(temporary(t), undefined, original, [different]);
  assert.equal(proc.status, 1);
  assert.match(proc.stderr, /인수로 받지 않아요/);
});
