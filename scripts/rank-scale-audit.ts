/** Deterministic actual-policy scale comparison; no DB/network/production data.
 * node scripts/rank-scale-audit.ts > docs/rank-scale-simulation.json */
import assert from "node:assert/strict";
import {
  rankBadge,
  ratingDeltas,
  resetRp,
  RANK_POLICY,
} from "../server/rank-rules.ts";
import {
  displayRp,
  displayRpDelta,
  displayTiers,
  RP_SCALE,
} from "../shared/rank-scale.ts";
import type { Id } from "../shared/games.ts";
const units = (winner: number, n: number) =>
  Array.from({ length: n }, (_, seat) => ({
    group: seat === winner ? 1 : 2,
    rank: seat === winner ? 1 : null,
    seats: [seat],
  }));
function shownLabel(rp: number) {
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
function random() {
  let seed = 593765;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}
function quantiles(values: number[]) {
  values.sort((a, b) => a - b);
  return [0.1, 0.5, 0.9].map(
    (q) => values[Math.floor((values.length - 1) * q)] ?? null,
  );
}
let checkedStates = 0,
  tierOrPromotionMismatches = 0;
const cohorts = [
  ...[2, 3, 4, 5, 6].map((n) => ({
    name: `equal-${n}`,
    weights: Array(n).fill(1),
  })),
  { name: "mixed-6", weights: [4, 2, 1, 1, 0.5, 0.25] },
].map(({ name, weights }) => {
  const rnd = random(),
    n = weights.length,
    final: number[][] = weights.map(() => []),
    gold: number[][] = weights.map(() => []);
  const oldTierCounts: Record<string, number> = {},
    displayedTierCounts: Record<string, number> = {};
  let minGroupResidual = 0,
    maxGroupResidual = 0;
  for (let run = 0; run < 200; run++) {
    let rp = weights.map(() => 1100),
      previous = weights.map(() => ""),
      seen = weights.map(() => false);
    for (let t = 1; t <= 200; t++) {
      let draw = rnd() * weights.reduce((a, b) => a + b, 0),
        winner = n - 1;
      for (let i = 0; i < n; i++) {
        draw -= weights[i];
        if (draw <= 0) {
          winner = i;
          break;
        }
      }
      const d = ratingDeltas("one", units(winner, n), rp);
      const next = rp.map((r, i) => r + d[i]);
      next.forEach((r, i) => {
        const old = rankBadge(r, t).label;
        const scaled = t < 5 ? old : shownLabel(displayRp(r));
        checkedStates++;
        if (
          old !== scaled ||
          (old !== previous[i]) !== (scaled !== previous[i])
        )
          tierOrPromotionMismatches++;
        if (t >= 5 && r >= 1200 && !seen[i]) {
          gold[i].push(t);
          seen[i] = true;
        }
        previous[i] = old;
        assert.equal(displayRpDelta(rp[i], r), displayRp(r) - displayRp(rp[i]));
      });
      rp = next;
      assert.equal(
        rp.reduce((a, b) => a + b, 0),
        n * 1100,
      );
      const residue = rp.map(displayRp).reduce((a, b) => a + b, 0) - n * 1650;
      minGroupResidual = Math.min(minGroupResidual, residue);
      maxGroupResidual = Math.max(maxGroupResidual, residue);
    }
    rp.forEach((r, i) => {
      final[i].push(r);
      const old = rankBadge(r, 200).tier,
        shown =
          displayTiers.findLast((t) => displayRp(r) >= t.min)?.tier ?? "bronze";
      oldTierCounts[old] = (oldTierCounts[old] ?? 0) + 1;
      displayedTierCounts[shown] = (displayedTierCounts[shown] ?? 0) + 1;
    });
  }
  return {
    name,
    groups: 200,
    gamesPerGroup: 200,
    oldTierCounts,
    displayedTierCounts,
    displayedGroupResidualRange: [minGroupResidual, maxGroupResidual],
    players: weights.map((weight, i) => ({
      weight,
      oldFinalP10P50P90: quantiles([...final[i]]),
      displayFinalP10P50P90: quantiles(final[i].map(displayRp)),
      goldAttainment: gold[i].length / 200,
      firstGoldConditionalP10P50P90: quantiles(gold[i]),
    })),
  };
});
const straightWins = (["one", "chess", "yacht"] as Id[]).map((game) => {
  let rp = [1100, 1100];
  const first = {
      goldBefore: 0,
      goldAfter: 0,
      platinumBefore: 0,
      platinumAfter: 0,
    },
    snapshots = [];
  for (let t = 1; t <= 250; t++) {
    const d = ratingDeltas(game, units(0, 2), rp),
      before = [...rp];
    rp = rp.map((r, i) => r + d[i]);
    if (!first.goldBefore && rp[0] >= 1200) first.goldBefore = t;
    if (!first.goldAfter && displayRp(rp[0]) >= 1800) first.goldAfter = t;
    if (!first.platinumBefore && rp[0] >= 1400) first.platinumBefore = t;
    if (!first.platinumAfter && displayRp(rp[0]) >= 2100)
      first.platinumAfter = t;
    if ([1, 5, 10, 25, 100].includes(t))
      snapshots.push({
        games: t,
        old: rp[0],
        displayed: displayRp(rp[0]),
        oldDelta: d[0],
        displayedDelta: displayRpDelta(before[0], rp[0]),
        label: rankBadge(rp[0], t).label,
      });
  }
  return { game, ...first, snapshots };
});
assert.equal(tierOrPromotionMismatches, 0);
console.log(
  JSON.stringify(
    {
      seed: 593765,
      ratingPolicy: RANK_POLICY,
      publicScale: RP_SCALE,
      formula: "floor(3 * ledgerRp / 2)",
      checkedStates,
      tierOrPromotionMismatches,
      placementGames: 5,
      straightWins,
      cohorts,
      seasonExamples: [0, 799, 1100, 1133, 1334, 1512, 2000].map((before) => ({
        oldBefore: before,
        oldAfter: resetRp(before),
        displayBefore: displayRp(before),
        displayAfter: displayRp(resetRp(before)),
      })),
    },
    null,
    2,
  ),
);
