import { displayRp } from "../shared/rank-scale.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openDatabase } from "../server/database.ts";
import {
  legacyRatingDeltas,
  LEGACY_RANK_POLICY,
  ratingDeltas,
  rankBadge,
  resetRp,
} from "../server/rank-rules.ts";
import type { RankCanonical, RankFilter } from "../shared/rank.ts";
import type { Id } from "../shared/games.ts";
const at = Date.parse("2026-12-18T12:00:00Z");
const filter: RankFilter = {
  game: "one",
  division: "solo",
  mode: "all",
  seasonId: "2026-Q4",
  page: 0,
};
const result = (n: number, winner = 0): RankCanonical => ({
  shape: "winnerOnly",
  units: Array.from({ length: n }, (_, i) => ({
    group: i === winner ? 1 : 2,
    rank: i === winner ? 1 : null,
    seats: [i],
  })),
  results: Array.from({ length: n }, (_, seat) => ({
    seat,
    rank: seat === winner ? 1 : null,
    outcome: seat === winner ? "win" : "loss",
  })),
});
test("balanced friend rematches never create or destroy RP; ties/teams and permutations conserve", () => {
  for (let n = 2; n <= 6; n++) {
    let rp = Array(n).fill(1100);
    for (let t = 0; t < 1200; t++) {
      const d = ratingDeltas("one", result(n, t % n).units, rp);
      assert.equal(
        d.reduce((a, b) => a + b, 0),
        0,
      );
      rp = rp.map((r, i) => r + d[i]);
    }
    assert.equal(
      rp.reduce((a, b) => a + b, 0),
      n * 1100,
    );
    assert(Math.max(...rp) - Math.min(...rp) < 45);
    for (let t = 0; t < 100; t++) {
      const ratings = Array.from(
        { length: n },
        (_, i) => 700 + ((t * 37 + i * 131) % 1400),
      );
      for (const shape of [
        result(n, t % n).units,
        ratings.map((_, i) => ({
          group: 1 + Math.floor(i / 2),
          rank: 1 + Math.floor(i / 2),
          seats: [i],
        })),
      ]) {
        const d = ratingDeltas("yacht", shape, ratings);
        assert.equal(
          d.reduce((a, b) => a + b, 0),
          0,
        );
        const perm = shape
          .map((u) => ({ ...u, seats: u.seats.map((i) => n - 1 - i) }))
          .reverse();
        assert.deepEqual(
          ratingDeltas("yacht", perm, [...ratings].reverse()).reverse(),
          d,
        );
      }
    }
  }
  assert.deepEqual(
    ratingDeltas("one", result(4).units, [1100, 1100, 1100, 1100]),
    [21, -7, -7, -7],
  );
  assert.deepEqual(
    ratingDeltas(
      "chess",
      [
        { group: 1, rank: 1, seats: [0] },
        { group: 1, rank: 1, seats: [1] },
      ],
      [1500, 900],
    ),
    [0, 0],
  );
  assert.deepEqual(
    ratingDeltas(
      "yut",
      [
        { group: 1, rank: 1, seats: [0, 2] },
        { group: 2, rank: 2, seats: [1, 3] },
      ],
      [1000, 1200, 1400, 1200],
    ),
    [15, -15, 15, -15],
  );
  assert.equal(rankBadge(1199, 5).label, "실버 I");
  assert.equal(rankBadge(1200, 5).label, "골드 III");
  assert.equal(rankBadge(1199, 6, 1200).highest, "골드 III");
  assert.equal(resetRp(1500), 1400);
});
test("legacy queued four-seat result replays with original rounding, once", () => {
  const dir = mkdtempSync(join(tmpdir(), "rank-policy-")),
    path = join(dir, "test.db");
  let db = openDatabase(path);
  const raw = new DatabaseSync(path);
  try {
    const users = Array.from(
        { length: 4 },
        (_, i) => db.createUser("legacy_" + i, "unused")!.id,
      ),
      id = "policy-legacy",
      r = result(4),
      ratings = [1100, 1100, 1100, 1100];
    users.forEach((user, i) =>
      raw
        .prepare(
          "INSERT INTO rank_ladders VALUES(?, 'one', 'solo', '2026-Q4',?,?,6,?)",
        )
        .run(user, ratings[i], ratings[i], at),
    );
    db.rank.begin({
      matchId: id,
      game: "one",
      mode: "ranked",
      division: "solo",
      rules: {},
      users,
      startedAt: at,
    });
    raw
      .prepare("UPDATE rank_matches SET policy=? WHERE id=?")
      .run(LEGACY_RANK_POLICY, id);
    db.stageRank(
      {
        id,
        game: "one",
        endedAt: at + 1,
        players: users.map((userId, i) => ({
          userId,
          outcome: i ? "loss" : "win",
        })),
      },
      r,
    );
    db.close();
    db = openDatabase(path);
    db.recoverRankResults();
    db.recoverRankResults();
    const old = legacyRatingDeltas("one", r.units, ratings);
    assert.deepEqual(old, [20, -7, -7, -7]);
    assert.deepEqual(ratingDeltas("one", r.units, ratings), [21, -7, -7, -7]);
    users.forEach((u, i) =>
      assert.equal(
        db.rank.personal(id, u)?.after?.rp,
        displayRp(ratings[i] + old[i]),
      ),
    );
    assert.equal(
      raw.prepare("SELECT count(*) n FROM rank_results").get()?.n,
      4,
    );
  } finally {
    raw.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test("casual/loss-heavy milestones, locked-title rejection, replay/forfeit exclusions and daily cap", () => {
  const db = openDatabase(":memory:");
  const users = Array.from(
    { length: 4 },
    (_, i) => db.createUser("casual_" + i, "unused")!.id,
  );
  const play = (
    id: string,
    game: Id,
    mode: "normal" | "ranked" = "normal",
    forfeit = false,
    team = false,
  ) => {
    const lineup = team ? users : users.slice(0, 2);
    const r: RankCanonical = team
      ? {
          shape: "ordered" as const,
          units: [
            { group: 1, rank: 1, seats: [0, 2] },
            { group: 2, rank: 2, seats: [1, 3] },
          ],
          results: users.map((_, seat) => ({
            seat,
            rank: seat % 2 ? 2 : 1,
            outcome: seat % 2 ? ("loss" as const) : ("win" as const),
          })),
        }
      : result(2, 1);
    if (forfeit) r.results[0].forfeit = true;
    db.rank.begin({
      matchId: id,
      game,
      mode,
      division: team ? "team" : "solo",
      rules: {},
      users: lineup,
      startedAt: at,
    });
    const match = {
      id,
      game,
      endedAt: at + 1,
      players: lineup.map((userId, i) => ({
        userId,
        outcome: r.results[i].outcome as "win" | "loss",
      })),
    };
    db.settleRank(match, r);
    db.settleRank(match, r);
  };
  try {
    assert.equal(
      db.rank.setPreferences(users[0], { titleId: "table-regular" }),
      undefined,
    );
    play("forfeit", "one", "normal", true);
    assert.equal(db.rank.profile(users[0], filter).achievements.length, 0);
    for (let i = 0; i < 25; i++)
      play(
        "normal-" + i,
        (["one", "yacht", "blackjack", "domino", "chess"] as Id[])[i % 5],
      );
    let p = db.rank.profile(users[0], filter);
    assert.equal(p.xp, 300);
    assert.equal(p.level, 2);
    assert.equal(p.badge.tier, "unplaced");
    assert.equal(p.achievementProgress?.["table-regular"], 25);
    assert.deepEqual(
      p.achievements.map((a) => a.id).sort(),
      ["table-first", "table-regular", "table-explorer"].sort(),
    );
    assert.equal(
      db.rank.setPreferences(users[0], { titleId: "table-explorer" })?.titleId,
      "table-explorer",
    );
    for (let i = 0; i < 10; i++)
      play("team-" + i, "yut", "normal", false, true);
    for (let i = 0; i < 5; i++) play("rank-" + i, "one", "ranked");
    p = db.rank.profile(users[0], filter);
    assert(p.achievements.some((a) => a.id === "table-partner"));
    assert(p.achievements.some((a) => a.id === "table-placed"));
    assert.equal(p.xp, 300);
    assert.equal(p.badge.placed, 5);
    assert.equal(p.title?.id, "table-explorer");
  } finally {
    db.close();
  }
});
