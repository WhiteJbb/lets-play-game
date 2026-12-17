import assert from "node:assert/strict";
import { fork, type ChildProcess } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { io, type Socket } from "socket.io-client";
import { openDatabase } from "../server/database.ts";
import type { Down, Reply, Request, Snapshot, Up } from "../shared/games.ts";

for (const mode of ["healthy", "SIGTERM", "SIGKILL", "intake-failure"] as const)
  test(
    "two-account ranked Blackjack / on-disk result handoff: " + mode,
    { timeout: 40000 },
    async () => {
      const dir = mkdtempSync(join(tmpdir(), "tn5-rank-handoff-"));
      const path = join(dir, "rank-restart-test.sqlite");
      const db = openDatabase(path);
      const cookies = ["rank_first", "rank_second", "rank_other"].map(
        (name) => {
          const id = db.createUser(name, "unusable fixture hash")!.id;
          const key = randomBytes(32).toString("base64url");
          db.rotateSession(
            createHash("sha256").update(key).digest("hex"),
            id,
            Date.now() + 600000,
            undefined,
          );
          return "hanpan.sid=" + key;
        },
      );
      db.friends.change("add", 1, 2);
      db.friends.change("accept", 2, 1);
      db.close();
      const sql = new DatabaseSync(path);
      const sockets: Socket<Down, Up>[] = [];
      let child: ChildProcess | undefined;
      let origin = "";
      const start = async () => {
        child = fork(
          new URL("./fixtures/rank-restart-server.ts", import.meta.url),
          [path],
          { silent: true },
        );
        const port = await new Promise<number>((resolve, reject) => {
          const fail = () => reject(Error("test server exited during startup"));
          child!
            .once("error", reject)
            .once("exit", fail)
            .once("message", (m) => {
              child!.off("exit", fail);
              resolve((m as { port: number }).port);
            });
        });
        origin = "http://127.0.0.1:" + port;
      };
      const kill = async (signal: NodeJS.Signals, code: number | null) => {
        if (!child) return;
        const exited = once(child, "exit");
        child.kill(signal);
        const [status] = await exited;
        child = undefined;
        assert.equal(status, code);
      };
      const client = async (cookie: string) => {
        const s: Socket<Down, Up> = io(origin, {
          forceNew: true,
          reconnection: false,
          extraHeaders: { Cookie: cookie },
        });
        sockets.push(s);
        let state: Snapshot;
        s.on("state", (v) => {
          state = v;
        });
        await new Promise<void>((resolve, reject) =>
          s.once("connect", resolve).once("connect_error", reject),
        );
        const req = (m: Request) =>
          new Promise<Reply>((resolve) => s.emit("request", m, resolve));
        const send = async (m: Request) => {
          const r = await req(m);
          assert(!r.error, r.error);
          return r;
        };
        return { send, state: () => state };
      };
      const n = (table: string) =>
        Number(sql.prepare("SELECT count(*) n FROM " + table).get()!.n);
      const counts = () =>
        [
          "matches",
          "results",
          "rank_results",
          "rank_pairs",
          "rank_xp",
          "rank_locks",
          "rank_settlement_queue",
        ].map(n);
      try {
        await start();
        const a = await client(cookies[0]),
          b = await client(cookies[1]);
        const { code } = await a.send({
          kind: "create",
          game: "blackjack",
          name: "호스트",
        });
        await b.send({ kind: "join", code, name: "승자" });
        await a.send({ kind: "sync" });
        await a.send({ kind: "rankMode", rev: a.state().rev, mode: "ranked" });
        await b.send({ kind: "sync" });
        await b.send({ kind: "rankReady", rev: b.state().rev, ready: true });
        await a.send({ kind: "sync" });
        await a.send({ kind: "start", rev: a.state().rev });
        const id = a.state().rank?.matchId;
        assert(id);
        await a.send({ kind: "move", rev: a.state().rev, key: "stand" });
        if (mode !== "healthy") {
          const table =
            mode === "intake-failure" ? "rank_settlement_queue" : "matches";
          sql.exec(
            `CREATE TRIGGER blocked BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'test persistence outage'); END`,
          );
        }
        await b.send({ kind: "sync" });
        await b.send({ kind: "move", rev: b.state().rev, key: "stand" });
        await a.send({ kind: "sync" });
        for (const side of [a, b]) {
          const s = side.state();
          if (mode === "intake-failure") {
            assert(s.confirmingResult);
            assert.equal(s.table, undefined);
            assert.equal(s.record, undefined);
            assert.equal(s.rankResult, undefined);
          } else {
            assert.match(s.table?.result ?? "", /19점/);
            assert.equal(s.record?.saved, mode === "healthy");
            assert.equal(!!s.rankResult, mode === "healthy");
          }
        }
        const result = (i: number) =>
          fetch(origin + "/api/rank/results/" + id, {
            headers: { Cookie: cookies[i] },
          });
        if (mode !== "healthy") {
          assert.equal((await result(1)).status, 404);
          assert.deepEqual(counts(), [
            0,
            0,
            0,
            0,
            0,
            2,
            mode === "intake-failure" ? 0 : 1,
          ]);
          if (mode === "intake-failure") {
            // No durable write at all: the result was not announced. On an orderly
            // stop the intake is tried again; simulate restored storage.
            sql.exec("DROP TRIGGER blocked");
            await kill("SIGTERM", 0);
          } else {
            const queue = sql
              .prepare("SELECT * FROM rank_settlement_queue")
              .get()!;
            assert.deepEqual(
              Object.keys(queue).sort(),
              ["match_id", "ended", "canonical", "outcomes"].sort(),
            );
            assert.equal(queue.match_id, id);
            assert(
              !JSON.stringify(queue).match(
                /hand|cookie|stock|name|session|rank_first|호스트|승자/,
              ),
            );
            await kill(mode, mode === "SIGTERM" ? 0 : null);
            assert.deepEqual(counts(), [0, 0, 0, 0, 0, 2, 1]);
            assert.equal(
              sql.prepare("SELECT status FROM rank_matches WHERE id=?").get(id)
                ?.status,
              "started",
            );
            // Old-owner expiry or an explicit void cannot touch a journaled match.
            const maint = openDatabase(path);
            maint.rank.heartbeat(Date.now() + 240000);
            maint.rank.voidMatch(id, "fixture orphan cleanup");
            maint.close();
            assert.equal(n("rank_locks"), 2);
            sql.exec("DROP TRIGGER blocked");
          }
          await start(); // New OS process, not a retry on the same database object.
        }
        assert.deepEqual(counts(), [1, 2, 2, 1, 2, 0, 0]);
        const rows = sql
          .prepare("SELECT rp,played FROM rank_ladders ORDER BY user_id")
          .all();
        assert.equal(rows.length, 2);
        assert(rows.every((r) => r.played === 1));
        assert(Number(rows[0].rp) < Number(rows[1].rp));
        for (const [seat, outcome] of ["loss", "win"].entries()) {
          const res = await result(seat);
          assert.equal(res.status, 200);
          const body = await res.json();
          assert.equal(body.result?.outcome ?? body.outcome, outcome);
          assert.equal(body.result?.xp ?? body.xp, 30);
        }
        assert.equal((await result(2)).status, 404);
        await kill("SIGTERM", 0);
        await start();
        assert.deepEqual(counts(), [1, 2, 2, 1, 2, 0, 0]);
        assert.deepEqual(
          sql
            .prepare("SELECT rp,played FROM rank_ladders ORDER BY user_id")
            .all(),
          rows,
        );
      } finally {
        for (const s of sockets) s.close();
        if (child && child.exitCode === null && child.signalCode === null)
          await kill("SIGKILL", null);
        sql.close();
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );

test("migrate v5 without touching prior placements, receipts and compatibility matches", () => {
  const dir = mkdtempSync(join(tmpdir(), "tn5-rank-v5-")),
    path = join(dir, "rank-restart-test.sqlite");
  const d = openDatabase(path),
    a = d.createUser("archive_one", "fixture hash")!,
    b = d.createUser("archive_two", "fixture hash")!;
  const id = "already-final",
    ended = Date.now(),
    game = "blackjack" as const;
  assert.equal(
    d.rank.begin({
      matchId: id,
      game,
      mode: "ranked",
      division: "solo",
      users: [a.id, b.id],
      startedAt: ended - 100,
      rules: {},
    }),
    undefined,
  );
  d.settleRank(
    {
      id,
      game,
      endedAt: ended,
      players: [
        { userId: a.id, outcome: "win" },
        { userId: b.id, outcome: "loss" },
      ],
    },
    {
      shape: "ordered",
      units: [
        { group: 1, rank: 1, seats: [0] },
        { group: 2, rank: 2, seats: [1] },
      ],
      results: [
        { seat: 0, rank: 1, outcome: "win" },
        { seat: 1, rank: 2, outcome: "loss" },
      ],
    },
  );
  d.record({
    id: "archive",
    game: "one",
    endedAt: ended - 10000,
    players: [{ userId: a.id, outcome: "draw" }],
  });
  d.close();
  const raw = new DatabaseSync(path);
  try {
    // Removing only the v6 additive table restores the previous schema.
    raw.exec("DROP TABLE rank_settlement_queue; PRAGMA user_version=5");
    const state = () =>
      [
        "users",
        "matches",
        "results",
        "rank_matches",
        "rank_results",
        "rank_ladders",
        "rank_pairs",
        "rank_xp",
        "rank_awards",
      ].map((t) => raw.prepare("SELECT * FROM " + t + " ORDER BY rowid").all());
    const before = state(),
      reopened = openDatabase(path);
    try {
      assert.equal(raw.prepare("PRAGMA user_version").get()?.user_version, 6);
      assert.equal(reopened.recoverRankResults(), 0);
      assert.deepEqual(state(), before);
      assert.equal(reopened.rank.personal(id, a.id)?.xp, 30);
    } finally {
      reopened.close();
    }
  } finally {
    raw.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
