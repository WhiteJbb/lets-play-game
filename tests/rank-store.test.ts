import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { Worker } from "node:worker_threads";
import { openDatabase } from "../server/database.ts";
import { friendSchema } from "../server/friend-store.ts";
import {
  dayKst,
  pair,
  rankBadge,
  ratingDeltas,
  ratingRound,
  resetRp,
  seasonKst,
} from "../server/rank-rules.ts";
import type { Id } from "../shared/games.ts";
import type { RankCanonical, RankFilter, RankMode } from "../shared/rank.ts";

const filtered = (game: Id = "one", seasonId = "2026-Q1"): RankFilter => ({
  game,
  division: "solo",
  mode: "all",
  seasonId,
  page: 0,
});
const ordered = (scores: number[]): RankCanonical => ({
  shape: "ordered",
  units: scores.map((rank, i) => ({ group: rank, rank, seats: [i] })),
  results: scores.map((rank, seat) => ({
    seat,
    rank,
    outcome:
      scores.filter((n) => n === 1).length > 1 && rank === 1
        ? "draw"
        : rank === 1
          ? "win"
          : "loss",
  })),
});
const winnerOnly = (size: number, p: number): RankCanonical => ({
  shape: "winnerOnly",
  units: Array.from({ length: size }, (_, i) => ({
    group: p === i ? 1 : 2,
    rank: p === i ? 1 : null,
    seats: [i],
  })),
  results: Array.from({ length: size }, (_, seat) => ({
    seat,
    rank: p === seat ? 1 : null,
    outcome: p === seat ? "win" : "loss",
  })),
});
const kstBoundary = Date.parse("2026-04-01T00:00:00+09:00");
const sampleDate = Date.parse("2026-03-24T00:00:00+09:00");
const dbUsers = (db: ReturnType<typeof openDatabase>, n = 2) =>
  Array.from(
    { length: n },
    (_, i) => db.createUser("rank_" + i, "fixture hash")!.id,
  );
const connected = (
  db: ReturnType<typeof openDatabase>,
  a: number,
  b: number,
) => {
  assert(db.friends.change("add", a, b));
  assert(db.friends.change("accept", b, a));
};
function temp() {
  const dir = mkdtempSync(join(tmpdir(), "tn5-rank-check-"));
  return {
    path: join(dir, "data.sqlite"),
    close: () => rmSync(dir, { recursive: true, force: true }),
  };
}
function begin(
  db: ReturnType<typeof openDatabase>,
  users: number[],
  game: Id = "one",
  mode: RankMode = "ranked",
  startedAt = sampleDate,
  division: "solo" | "team" = "solo",
  matchId = randomUUID(),
) {
  assert.equal(
    db.rank.begin({
      matchId,
      game,
      division,
      mode,
      users,
      startedAt,
      rules: { cardHints: false },
    }),
    undefined,
  );
  return matchId;
}
const finish = (
  db: ReturnType<typeof openDatabase>,
  id: string,
  game: Id,
  users: number[],
  result: RankCanonical,
  endedAt = sampleDate + 500,
) => {
  db.settleRank(
    {
      id,
      game,
      endedAt,
      players: users.map((userId, i) => ({
        userId,
        outcome:
          result.results[i].outcome === "survived"
            ? "win"
            : (result.results[i].outcome as "win" | "loss" | "draw"),
      })),
    },
    result,
  );
};
test("reference vectors, Korean seasons and all placement thresholds", () => {
  assert.deepEqual(
    ratingDeltas(
      "one",
      winnerOnly(6, 0).units,
      [1392, 1458, 1266, 1131, 1618, 1110],
    ),
    [16, -5, -3, -1, -6, -1],
  );
  assert.deepEqual(
    ratingDeltas("chess", ordered([1, 2]).units, [1100, 1100]),
    [25, -25],
  );
  assert.deepEqual(
    ratingDeltas("chess", ordered([1, 2]).units, [1100, 1300]),
    [38, -38],
  );
  assert.deepEqual(
    ratingDeltas("chess", ordered([1, 2]).units, [1300, 1100]),
    [12, -12],
  );
  assert.deepEqual(
    ratingDeltas("chess", ordered([1, 1]).units, [1300, 1100]),
    [0, 0],
  );
  assert.deepEqual(
    ratingDeltas(
      "yacht",
      ordered([1, 2, 3, 4, 5, 6]).units,
      Array(6).fill(1100),
    ),
    [15, 9, 3, -3, -9, -15],
  );
  assert.deepEqual(
    ratingDeltas("hearts", ordered([1, 2, 2, 4]).units, Array(4).fill(1100)),
    [21, 0, 0, -21],
  );
  assert.deepEqual(
    ratingDeltas("one", winnerOnly(6, 0).units, Array(6).fill(1100)),
    [20, -4, -4, -4, -4, -4],
  );
  const last: RankCanonical["units"] = [
    { group: 1, rank: null, seats: [0] },
    { group: 1, rank: null, seats: [1] },
    { group: 1, rank: null, seats: [2] },
    { group: 2, rank: 4, seats: [3] },
  ];
  assert.deepEqual(
    ratingDeltas("oldmaid", last, Array(4).fill(1100)),
    [5, 5, 5, -15],
  );
  assert.equal(pair(last[0], last[1]), "unknown");
  assert.equal(pair(last[0], last[1], true), "draw");
  const team = [
    { group: 1, rank: 1, seats: [0, 1] },
    { group: 2, rank: 2, seats: [2, 3] },
  ];
  assert.deepEqual(
    ratingDeltas("yut", team, [1000, 1400, 1190, 1210]),
    [15, 15, -15, -15],
  );
  assert.equal(pair(team[0], team[0]), "team");
  for (const [value, label] of [
    [866, "브론즈 III"],
    [867, "브론즈 II"],
    [934, "브론즈 I"],
    [999, "브론즈 I"],
    [1000, "실버 III"],
    [1199, "실버 I"],
    [1200, "골드 III"],
    [1399, "골드 I"],
    [1400, "플래티넘 III"],
    [1600, "다이아 III"],
    [1800, "마스터"],
    [2000, "그랜드마스터"],
  ] as const)
    assert.equal(rankBadge(value, 5).label, label);
  assert.equal(rankBadge(1800, 4).rp, undefined);
  assert.equal(rankBadge(1512, 5, 1512).highest, "플래티넘 II");
  assert.equal(ratingRound(-2.5), -3);
  assert.equal(resetRp(900), 950);
  assert.equal(resetRp(1500), 1400);
  assert.equal(seasonKst(kstBoundary - 1), "2026-Q1");
  assert.equal(seasonKst(kstBoundary), "2026-Q2");
  assert.equal(dayKst(kstBoundary - 1), "2026-03-31");
  assert.equal(dayKst(kstBoundary), "2026-04-01");
});
test("existing v3 bytes are not rewritten; legacy result is visible separately with no RP / XP / titles backfill", () => {
  const file = temp();
  const init = new DatabaseSync(file.path);
  init.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT NOT NULL UNIQUE,password TEXT NOT NULL,created_at INTEGER NOT NULL,role TEXT NOT NULL DEFAULT 'player') STRICT;
    CREATE TABLE sessions(key TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),expires_at INTEGER NOT NULL) STRICT;
    CREATE TABLE matches(id TEXT PRIMARY KEY,game TEXT NOT NULL,ended_at INTEGER NOT NULL) STRICT;
    CREATE TABLE results(match_id TEXT NOT NULL REFERENCES matches(id),user_id INTEGER NOT NULL REFERENCES users(id),outcome TEXT NOT NULL,PRIMARY KEY(match_id,user_id)) STRICT;
    ${friendSchema}
    INSERT INTO users VALUES(1,'old_account','missing-hash',10,'player');
    INSERT INTO matches VALUES('formerly-played','one',15);
    INSERT INTO matches VALUES('former-world','market',16);
    INSERT INTO results VALUES('formerly-played',1,'win');
    INSERT INTO results VALUES('former-world',1,'draw');
    PRAGMA user_version=3;
  `);
  init.close();
  const db = openDatabase(file.path);
  const raw = new DatabaseSync(file.path);
  try {
    assert.equal(raw.prepare("PRAGMA user_version").get()?.user_version, 7);
    assert.deepEqual(
      {
        ...raw
          .prepare("SELECT * FROM results WHERE match_id='formerly-played'")
          .get(),
      },
      { match_id: "formerly-played", user_id: 1, outcome: "win" },
    );
    assert.equal(
      raw.prepare("SELECT count(*) n FROM rank_results").get()?.n,
      0,
    );
    const profile = db.rank.profile(1, filtered());
    assert.equal(profile.stats.matches, 0);
    assert.deepEqual(profile.legacy, { matches: 1, win: 1, loss: 0, draw: 0 });
    assert.equal(db.rank.profile(1, filtered("world-trip")).legacy?.draw, 1);
    assert.equal(profile.badge.rp, undefined);
    assert.equal(profile.xp, 0);
    assert.deepEqual(profile.achievements, []);
  } finally {
    raw.close();
    db.close();
    file.close();
  }
});
test("KST boundary, immutable begin RP, hidden placement and atomic rollback/retry", () => {
  const file = temp(),
    db = openDatabase(file.path),
    check = new DatabaseSync(file.path);
  const users = dbUsers(db);
  connected(db, ...(users as [number, number]));
  try {
    for (const id of users)
      check
        .prepare("INSERT INTO rank_ladders VALUES(?,?,?,?,?,?,?,?)")
        .run(
          id,
          "one",
          "solo",
          "2026-Q1",
          1390,
          null,
          4,
          kstBoundary - 100_000,
        );
    const id = begin(db, users, "one", "ranked", kstBoundary - 100);
    const competing = db.rank.begin({
      matchId: randomUUID(),
      game: "yacht",
      division: "solo",
      mode: "ranked",
      users,
      startedAt: kstBoundary + 1,
      rules: {},
    });
    assert.match(competing ?? "", /이미 다른 방/);
    const result = winnerOnly(2, 0);
    result.results[0].proof = ["one-last-card"];
    check.exec(
      "CREATE TRIGGER fail_final BEFORE INSERT ON matches BEGIN SELECT RAISE(ABORT,'post-ranking writer failure'); END",
    );
    assert.throws(
      () => finish(db, id, "one", users, result, kstBoundary + 5),
      /post-ranking/,
    );
    check.exec("DROP TRIGGER fail_final");
    for (const table of [
      "rank_results",
      "rank_xp",
      "rank_pairs",
      "rank_awards",
      "results",
    ])
      assert.equal(
        check.prepare("SELECT count(*) n FROM " + table).get()?.n,
        0,
      );
    assert.equal(
      check.prepare("SELECT count(*) n FROM rank_locks").get()?.n,
      2,
    );
    finish(db, id, "one", users, result, kstBoundary + 5);
    finish(db, id, "one", users, result, kstBoundary + 10); // same authoritative outcome, same receipt.
    assert.throws(
      () => finish(db, id, "one", users, winnerOnly(2, 1), kstBoundary + 9),
      /conflict/,
    );
    const receipt = db.rank.personal(id, users[0])!;
    assert.equal(receipt.endedAt, kstBoundary + 5);
    assert.equal(receipt.seasonId, "2026-Q1");
    assert.equal(receipt.before?.rp, undefined);
    assert.equal(receipt.delta, undefined);
    assert.equal(receipt.after?.rp, 2115);
    assert.equal(receipt.after?.highestRp, 2115);
    assert.equal(receipt.xp, 30);
    assert.deepEqual(
      receipt.achievements.map((a) => a.id),
      ["one-last-card", "table-first", "table-placed"],
    );
    assert.equal(
      check.prepare("SELECT day FROM rank_xp LIMIT 1").get()?.day,
      "2026-04-01",
    );
    assert.equal(
      check.prepare("SELECT count(*) n FROM rank_locks").get()?.n,
      0,
    );
    const next = begin(db, users, "one", "ranked", kstBoundary + 30);
    const lineage = JSON.parse(
      String(
        check.prepare("SELECT lineup FROM rank_matches WHERE id=?").get(next)
          ?.lineup,
      ),
    );
    assert.equal(lineage[0].rp, 1333);
    assert.equal(lineage[0].played, 0);
    db.rank.voidMatch(next, "test explicit server void", kstBoundary + 60);
    assert.equal(db.rank.personal(next, users[0]), undefined);
    assert.equal(
      db.rank.profile(users[0], filtered("one", "2026-Q2")).badge.label,
      "미배치",
    );
    assert.equal(db.rank.rival(users[0], "rank_1", filtered())?.versus.win, 1);
    assert.equal(db.rank.rival(users[1], "rank_0", filtered())?.versus.loss, 1);
    assert.equal(db.rank.personal(id, 12345678), undefined);
  } finally {
    check.close();
    db.close();
    file.close();
  }
});
test("daily XP cap, per-division team pairs, opt-out overlap, removals and ranking separation", () => {
  const file = temp(),
    db = openDatabase(file.path),
    raw = new DatabaseSync(file.path);
  const ids = dbUsers(db, 4);
  connected(db, ids[0], ids[1]);
  connected(db, ids[0], ids[2]);
  try {
    const seeded = begin(db, ids.slice(0, 2), "one", "normal");
    finish(db, seeded, "one", ids.slice(0, 2), winnerOnly(2, 1));
    raw.prepare("UPDATE rank_xp SET xp=290 WHERE user_id=?").run(ids[0]);
    const yut = begin(db, ids, "yut", "ranked", sampleDate + 600, "team");
    const outcome: RankCanonical = {
      shape: "ordered",
      units: [
        { group: 1, rank: 1, seats: [0, 2] },
        { group: 2, rank: 2, seats: [1, 3] },
      ],
      results: [
        { seat: 0, rank: 1, outcome: "win" },
        { seat: 1, rank: 2, outcome: "loss" },
        { seat: 2, rank: 1, outcome: "win" },
        { seat: 3, rank: 2, outcome: "loss" },
      ],
    };
    finish(db, yut, "yut", ids, outcome, sampleDate + 1000);
    const f = { ...filtered("yut"), division: "team" as const };
    assert.equal(db.rank.personal(yut, ids[0])?.xp, 10);
    assert.equal(db.rank.profile(ids[0], f).xp, 300);
    assert.equal(db.rank.profile(ids[0], filtered("yut")).stats.matches, 0);
    assert.equal(db.rank.rival(ids[0], "rank_1", f)?.versus.win, 1);
    assert.equal(db.rank.rival(ids[0], "rank_2", f)?.versus.team, 1);
    assert.equal(db.rank.rival(ids[0], "rank_2", f)?.versus.comparable, 0);
    db.rank.setPreferences(ids[1], { friendsVisible: false });
    assert.equal(db.rank.rival(ids[0], "rank_1", f)?.badge, undefined);
    assert.equal(db.rank.rival(ids[0], "rank_1", f)?.versus.win, 1);
    assert.equal(db.rank.seatBadge(ids[1], ids[0], f).profile, "rank_1");
    assert.equal(db.rank.seatBadge(ids[1], ids[2], f).profile, undefined);
    assert.equal(db.rank.seatBadge(ids[1], ids[0], f).recent, undefined);
    assert(!db.rank.standings(ids[0], f).some((x) => x.username === "rank_1"));
    assert(db.friends.change("remove", ids[0], ids[1]));
    assert.equal(db.rank.rival(ids[0], "rank_1", f), undefined);
    assert.equal(db.rank.profile(ids[0], f).stats.matches, 1);
  } finally {
    raw.close();
    db.close();
    file.close();
  }
});
test(
  "two real SQLite writers retry one final result, not two Elo/XP/award writes",
  { timeout: 20000 },
  async () => {
    const file = temp(),
      db = openDatabase(file.path);
    const users = dbUsers(db),
      matchId = begin(db, users);
    const result = winnerOnly(2, 0);
    result.results[0].proof = ["one-last-card"];
    const workerSource = `
    const {parentPort,workerData}=require("node:worker_threads");
    import(workerData.module).then(({openDatabase})=>{
      const db=openDatabase(workerData.file);
      const barrier=new Int32Array(workerData.barrier);
      Atomics.add(barrier,0,1); Atomics.notify(barrier,0);
      while(Atomics.load(barrier,0)<2)Atomics.wait(barrier,0,1,1500);
      db.settleRank(workerData.match,workerData.result); db.close();
      parentPort.postMessage("ok");
    }).catch(e=>{parentPort.postMessage(e.stack);process.exitCode=1;});
  `;
    const barrier = new SharedArrayBuffer(4);
    const workers = new Set<Worker>();
    try {
      await Promise.all(
        Array.from(
          { length: 2 },
          () =>
            new Promise<void>((resolve, reject) => {
              const worker = new Worker(workerSource, {
                eval: true,
                workerData: {
                  module: new URL("../server/database.ts", import.meta.url)
                    .href,
                  file: file.path,
                  barrier,
                  result,
                  match: {
                    id: matchId,
                    game: "one",
                    endedAt: sampleDate + 500,
                    players: users.map((userId, i) => ({
                      userId,
                      outcome: i ? "loss" : "win",
                    })),
                  },
                },
              });
              workers.add(worker);
              worker.once("error", reject);
              worker.once(
                "exit",
                (code) => code && reject(Error("worker exit " + code)),
              );
              worker.once("message", (data) =>
                data === "ok" ? resolve() : reject(Error(String(data))),
              );
            }),
        ),
      );
      const own = db.rank.profile(users[0], filtered());
      assert.equal(own.stats.matches, 1);
      assert.equal(own.xp, 30);
      assert.equal(own.achievements.length, 2);
      assert.equal(own.badge.placed, 1);
    } finally {
      await Promise.all([...workers].map((w) => w.terminate()));
      db.close();
      file.close();
    }
  },
);

test("stale owner releases the account lock as a void, without changing placement, and a true no-ordinal draw pays XP", () => {
  const fixture = temp(),
    crashed = openDatabase(fixture.path);
  const [a, b] = dbUsers(crashed);
  connected(crashed, a, b);
  const old = begin(crashed, [a, b], "chess", "ranked", sampleDate);
  crashed.close(); // Abrupt process exit fixture: no graceful rank.stop callback ran.
  const next = openDatabase(fixture.path),
    raw = new DatabaseSync(fixture.path);
  try {
    next.rank.heartbeat(sampleDate + 181_000);
    const row = raw
      .prepare("SELECT status,void_reason FROM rank_matches WHERE id=?")
      .get(old);
    assert.equal(row?.status, "void");
    assert.match(String(row?.void_reason), /서버가 종료/);
    assert.equal(raw.prepare("SELECT count(*) n FROM rank_locks").get()?.n, 0);
    assert.equal(next.rank.profile(a, filtered("chess")).xp, 0);
    assert.equal(next.rank.profile(a, filtered("chess")).badge.placed, 0);
    const id = begin(next, [a, b], "chess", "ranked", sampleDate + 182_000);
    const canonical: RankCanonical = {
      shape: "ordered",
      units: [
        { group: 1, rank: null, seats: [0] },
        { group: 1, rank: null, seats: [1] },
      ],
      results: [
        { seat: 0, rank: null, outcome: "draw" },
        { seat: 1, rank: null, outcome: "draw" },
      ],
    };
    finish(next, id, "chess", [a, b], canonical, sampleDate + 184_000);
    const own = next.rank.profile(a, filtered("chess"));
    assert.equal(own.badge.placed, 1);
    assert.equal(own.stats.rankedPositions, 0);
    assert.equal(own.stats.sharedWins, 0);
    assert.equal(own.xp, 30);
    assert.equal(
      next.rank.rival(a, "rank_1", filtered("chess"))?.versus.draw,
      1,
    );
    assert.equal(next.rank.personal(id, a)?.rank, null);
  } finally {
    raw.close();
    next.close();
    fixture.close();
  }
});

test("new guest play does not enter the legacy archive, rankings or XP", () => {
  const db = openDatabase(":memory:");
  try {
    const [id] = dbUsers(db);
    db.record({
      id: "v3-existing",
      game: "one",
      endedAt: 10,
      players: [{ userId: id, outcome: "draw" }],
    });
    db.recordUnrankedCompatibility(
      {
        id: "current-guest",
        game: "one",
        endedAt: 20,
        players: [{ userId: id, outcome: "win" }],
      },
      "practice",
    );
    const profile = db.rank.profile(id, filtered());
    assert.deepEqual(profile.legacy, { matches: 1, win: 0, loss: 0, draw: 1 });
    assert.equal(profile.xp, 0);
    assert.equal(profile.stats.matches, 0);
    assert.equal(db.profile(db.findUser("rank_0")!).stats.win, 1);
  } finally {
    db.close();
  }
});
