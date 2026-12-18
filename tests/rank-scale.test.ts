import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openDatabase } from "../server/database.ts";
import {
  LEGACY_RANK_POLICY,
  RANK_POLICY,
  rankBadge,
  ratingDeltas,
  resetRp,
} from "../server/rank-rules.ts";
import {
  RP_SCALE,
  displayRp,
  displayRpDelta,
  displayBadge,
  displayPersonalResult,
  displayTiers,
  nextDisplayRp,
} from "../shared/rank-scale.ts";
import type {
  RankCanonical,
  RankFilter,
  RankPersonalResult,
} from "../shared/rank.ts";

const result = (size: number, winner = 0): RankCanonical => ({
  shape: "winnerOnly",
  units: Array.from({ length: size }, (_, seat) => ({
    group: seat === winner ? 1 : 2,
    rank: seat === winner ? 1 : null,
    seats: [seat],
  })),
  results: Array.from({ length: size }, (_, seat) => ({
    seat,
    rank: seat === winner ? 1 : null,
    outcome: seat === winner ? "win" : "loss",
  })),
});
function displayLabel(rp: number) {
  const t = displayTiers.findLast((t) => rp >= t.min) ?? displayTiers[0];
  return (
    t.name +
    (t.divisions
      ? rp >= t.min + 200
        ? " I"
        : rp >= t.min + 100
          ? " II"
          : " III"
      : "")
  );
}
test("100-point boundaries preserve every original integer rating's tier, division and order, including below bronze/zero", () => {
  for (let raw = -2000; raw <= 6000; raw++) {
    const projected = displayBadge(rankBadge(raw, 5, raw + 100));
    assert.equal(projected.label, displayLabel(displayRp(raw)), String(raw));
    assert.equal(projected.highest, displayLabel(displayRp(raw + 100)));
    assert.equal(projected.highestRp, displayRp(raw + 100));
    assert.equal(projected.rpScale, RP_SCALE);
    assert(displayRp(raw + 1) > displayRp(raw));
    const next = nextDisplayRp(projected.rp!);
    if (next !== undefined) {
      assert.equal(next % 100, 0);
      assert(next > projected.rp!);
    }
  }
  assert.deepEqual(
    [0, -1, 800, 867, 934, 1100, 1200, 1266, 1267, 1333, 1334].map(displayRp),
    [0, -2, 1200, 1300, 1401, 1650, 1800, 1899, 1900, 1999, 2001],
  );
  assert.equal(nextDisplayRp(-200), 1300); // Bronze III has no lower floor.
  assert.equal(nextDisplayRp(1999), 2000);
  assert.equal(nextDisplayRp(2001), 2100);
  assert.equal(nextDisplayRp(2700), 3000);
  assert.equal(nextDisplayRp(3000), undefined);
});
test("endpoint differences telescope, hidden placements stay hidden and repeated projection is idempotent", () => {
  assert.equal(displayRpDelta(1101, 1102), 2);
  assert.equal(displayRpDelta(1102, 1101), -2);
  const path = [1100, 1125, 1101, 1134, 1133, 1100];
  assert.equal(
    path
      .slice(1)
      .reduce((n, after, i) => n + displayRpDelta(path[i], after), 0),
    0,
  );
  const raw: RankPersonalResult = {
    matchId: "immutable",
    game: "one",
    seasonId: "2026-Q4",
    division: "solo",
    mode: "ranked",
    outcome: "win",
    rank: 1,
    endedAt: 1,
    seats: 2,
    xp: 30,
    achievements: [],
    before: rankBadge(1266, 5, 1334),
    after: rankBadge(1267, 6, 1334),
    delta: 1,
    nextRp: 1334,
  };
  const serialized = JSON.stringify(raw),
    shown = displayPersonalResult(raw);
  assert.equal(shown.delta, 1);
  assert.equal(shown.before?.rp, 1899);
  assert.equal(shown.after?.rp, 1900);
  assert.equal(shown.nextRp, 2000); // not projected legacy next=2001
  assert.equal(shown.after?.highestRp, 2001);
  assert.equal(displayPersonalResult(shown), shown);
  assert.equal(displayBadge(shown.after!), shown.after);
  assert.equal(JSON.stringify(raw), serialized);
  const placement = displayPersonalResult({
    ...raw,
    before: rankBadge(1266, 4),
    after: rankBadge(1267, 5),
    delta: undefined,
  });
  assert.equal(placement.before?.rp, undefined);
  assert.equal(placement.delta, undefined);
  assert.equal(placement.after?.rp, 1900);
  assert.equal(
    displayPersonalResult({ ...raw, after: rankBadge(1267, 4) }).nextRp,
    undefined,
  );
});
test("2–6-player repeated rematches preserve raw zero sum and only bounded fractional display residue", () => {
  for (let size = 2; size <= 6; size++) {
    let raw = Array(size).fill(1100);
    for (let round = 0; round < 1200; round++) {
      const d = ratingDeltas("one", result(size, round % size).units, raw);
      const next = raw.map((r, i) => r + d[i]);
      const publicDelta = next.map((r, i) => displayRpDelta(raw[i], r));
      assert.equal(
        publicDelta.reduce((a, b) => a + b, 0),
        next.map(displayRp).reduce((a, b) => a + b, 0) -
          raw.map(displayRp).reduce((a, b) => a + b, 0),
      );
      assert.equal(
        next.reduce((a, b) => a + b, 0),
        size * 1100,
      );
      const residual =
        next.map(displayRp).reduce((a, b) => a + b, 0) - size * 1650;
      assert(residual <= 0 && residual >= -size / 2);
      raw = next;
    }
  }
});
for (const policy of [LEGACY_RANK_POLICY, RANK_POLICY])
  test(`${policy}: old ledgers/receipts/queued results remain byte-identical; all public views use one scale`, () => {
    const folder = mkdtempSync(join(tmpdir(), "rank-scale-")),
      path = join(folder, "test.db");
    let db = openDatabase(path);
    const raw = new DatabaseSync(path);
    const at = Date.parse("2026-12-18T12:00:00Z");
    const f: RankFilter = {
      game: "one",
      division: "solo",
      seasonId: "2026-Q4",
      mode: "all",
      page: 0,
    };
    try {
      const users = Array.from(
        { length: 4 },
        (_, i) => db.createUser("scale_" + i, "unused")!.id,
      );
      assert(db.friends.change("add", users[0], users[1]));
      assert(db.friends.change("accept", users[1], users[0]));
      const ratings = [1267, 1468, 1134, 1133];
      users.forEach((u, i) =>
        raw
          .prepare(
            "INSERT INTO rank_ladders VALUES(?, 'one', 'solo', '2026-Q4',?,?,6,?)",
          )
          .run(u, ratings[i], ratings[i] + 100, at),
      );
      assert.equal(
        db.rank.begin({
          matchId: "pending",
          game: "one",
          division: "solo",
          mode: "ranked",
          users,
          rules: {},
          startedAt: at,
        }),
        undefined,
      );
      raw
        .prepare("UPDATE rank_matches SET policy=? WHERE id='pending'")
        .run(policy);
      const lineupBefore = raw
        .prepare("SELECT lineup FROM rank_matches WHERE id='pending'")
        .get()!.lineup;
      const canonical = result(4);
      db.stageRank(
        {
          id: "pending",
          game: "one",
          endedAt: at + 1,
          players: users.map((userId, seat) => ({
            userId,
            outcome: seat ? "loss" : "win",
          })),
        },
        canonical,
      );
      const queued = raw
        .prepare("SELECT canonical,outcomes FROM rank_settlement_queue")
        .get();
      // Projection reads during a queued finish cannot consume or rewrite it.
      assert.equal(db.rank.profile(users[0], f).badge.rp, 1900);
      assert.equal(db.rank.profile(users[0], f).nextRp, 2000);
      assert.deepEqual(
        raw
          .prepare("SELECT canonical,outcomes FROM rank_settlement_queue")
          .get(),
        queued,
      );
      db.close();
      db = openDatabase(path);
      db.recoverRankResults();
      db.recoverRankResults();
      const records = raw
        .prepare("SELECT * FROM rank_results ORDER BY user_id")
        .all();
      const ladders = raw
        .prepare("SELECT * FROM rank_ladders ORDER BY user_id")
        .all();
      const matches = raw
        .prepare(
          "SELECT lineup,policy,result_hash FROM rank_matches ORDER BY id",
        )
        .all();
      assert.equal(matches[0].lineup, lineupBefore);
      assert.equal(matches[0].policy, policy);
      const ownRecord = records.find((r) => r.user_id === users[0])!;
      const ownRaw = JSON.parse(
        String(ownRecord.personal),
      ) as RankPersonalResult;
      assert.equal(ownRaw.rpScale, undefined);
      assert.equal(ownRaw.before?.rp, 1267);
      const receipt = db.rank.personal("pending", users[0])!;
      assert.equal(receipt.rpScale, RP_SCALE);
      assert.equal(receipt.before?.rp, 1900);
      assert.equal(receipt.after?.rp, displayRp(Number(ownRecord.after_rp)));
      assert.equal(
        receipt.delta,
        displayRpDelta(1267, Number(ownRecord.after_rp)),
      );
      assert.equal(
        receipt.rival?.story,
        "나보다 302 RP 높은 친구에게 앞섰어요.",
      );
      const profile = db.rank.profile(users[0], f);
      assert.equal(profile.rpScale, RP_SCALE);
      assert.equal(profile.badge.rp, receipt.after?.rp);
      assert.equal(profile.recent[0].delta, receipt.delta);
      assert.equal(profile.recent[0].rpScale, RP_SCALE);
      assert.equal(profile.stats.matches, 1);
      const peer = db.rank.rival(users[0], "scale_1", f)!;
      assert.equal(
        peer.badge?.rp,
        displayRp(
          Number(records.find((r) => r.user_id === users[1])!.after_rp),
        ),
      );
      assert.equal(peer.recent[0].delta, receipt.delta);
      const standings = db.rank.standings(users[0], f);
      const friend = standings.find((s) => !s.me)!;
      assert.equal(friend.difference, friend.badge.rp! - profile.badge.rp!);
      const seat = db.rank.seatBadge(users[0], users[1], f);
      assert.equal("rp" in seat, false);
      assert.equal("highestRp" in seat, false);
      db.rank.personal("pending", users[0]);
      db.rank.profile(users[0], f);
      db.recoverRankResults();
      assert.deepEqual(
        raw.prepare("SELECT * FROM rank_results ORDER BY user_id").all(),
        records,
      );
      assert.deepEqual(
        raw.prepare("SELECT * FROM rank_ladders ORDER BY user_id").all(),
        ladders,
      );
      assert.deepEqual(
        raw
          .prepare(
            "SELECT lineup,policy,result_hash FROM rank_matches ORDER BY id",
          )
          .all(),
        matches,
      );
      const prefs = db.rank.preferences(users[1]);
      db.rank.setPreferences(users[1], { ...prefs, friendsVisible: false });
      assert.equal(db.rank.rival(users[0], "scale_1", f)?.badge, undefined);
      assert.equal(db.rank.personal("pending", users[0])?.rival, undefined);
      assert.equal(db.rank.standings(users[0], f).length, 1);
      // Quarter reset continues from raw final RP, not the displayed public value.
      const future = { ...f, seasonId: "2027-Q1" };
      assert.equal(db.rank.profile(users[0], future).badge.rp, undefined);
      db.rank.begin({
        matchId: "new-quarter",
        game: "one",
        division: "solo",
        mode: "ranked",
        users,
        rules: {},
        startedAt: Date.parse("2026-12-31T15:00:00Z"),
      });
      const next = JSON.parse(
        String(
          raw
            .prepare("SELECT lineup FROM rank_matches WHERE id='new-quarter'")
            .get()!.lineup,
        ),
      );
      assert.equal(next[0].rp, resetRp(Number(ownRecord.after_rp)));
      assert.equal(next[0].played, 0);
      assert.equal(raw.prepare("PRAGMA user_version").get()?.user_version, 7);
    } finally {
      raw.close();
      db.close();
      rmSync(folder, { recursive: true, force: true });
    }
  });
