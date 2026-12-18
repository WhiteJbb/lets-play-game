/** Reproducible policy audit. No DB/server/assets/network; node scripts/rank-balance.ts. */
import {
  ratingDeltas,
  legacyRatingDeltas,
  rankBadge,
} from "../server/rank-rules.ts";
import type { Id } from "../shared/games.ts";
const units = (winner: number, size: number) =>
  Array.from({ length: size }, (_, i) => ({
    group: i === winner ? 1 : 2,
    rank: i === winner ? 1 : null,
    seats: [i],
  }));
function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}
function quantiles(values: number[]) {
  values.sort((a, b) => a - b);
  return [0.1, 0.5, 0.9].map(
    (p) => values[Math.floor((values.length - 1) * p)],
  );
}
const cycles = [2, 3, 4, 5, 6].map((size) => {
  const run = (fn: typeof ratingDeltas) => {
    let rp = Array(size).fill(1100);
    for (let t = 0; t < 1200; t++) {
      const d = fn("one", units(t % size, size), rp);
      rp = rp.map((r, i) => r + d[i]);
    }
    return { rp, totalDrift: rp.reduce((a, b) => a + b, 0) - size * 1100 };
  };
  return {
    size,
    matches: 1200,
    before: run(legacyRatingDeltas),
    after: run(ratingDeltas),
  };
});
const straightWins = (["one", "chess", "yacht"] as Id[]).map((game) => {
  let rp = [1100, 1100];
  const samples = [];
  let gold: number | undefined, platinum: number | undefined;
  for (let t = 1; t <= 250; t++) {
    const d = ratingDeltas(game, units(0, 2), rp);
    rp = rp.map((r, i) => r + d[i]);
    if (!gold && rp[0] >= 1200) gold = t;
    if (!platinum && rp[0] >= 1400) platinum = t;
    if ([5, 10, 25, 100, 250].includes(t))
      samples.push({
        matches: t,
        rp: [...rp],
        tier: rankBadge(rp[0], t).label,
      });
  }
  return { game, gold, platinum, samples };
});
const cohorts = [
  { label: "equal", weights: [1, 1, 1, 1, 1, 1] },
  { label: "mixed", weights: [4, 2, 1, 1, 0.5, 0.25] },
].map(({ label, weights }) => {
  const final: number[][] = weights.map(() => []),
    placed: number[][] = weights.map(() => []),
    firstGold: number[][] = weights.map(() => []);
  const rnd = random(593765);
  const tierCounts: Record<string, number> = {};
  for (let run = 0; run < 200; run++) {
    let rp = weights.map(() => 1100);
    const crossed = weights.map(() => false);
    for (let t = 1; t <= 200; t++) {
      let draw = rnd() * weights.reduce((a, b) => a + b, 0),
        winner = weights.length - 1;
      for (let i = 0; i < weights.length; i++) {
        draw -= weights[i];
        if (draw <= 0) {
          winner = i;
          break;
        }
      }
      const d = ratingDeltas("one", units(winner, weights.length), rp);
      rp = rp.map((r, i) => r + d[i]);
      if (t === 5) rp.forEach((r, i) => placed[i].push(r));
      rp.forEach((r, i) => {
        if (t >= 5 && r >= 1200 && !crossed[i]) {
          firstGold[i].push(t);
          crossed[i] = true;
        }
      });
    }
    rp.forEach((r, i) => {
      final[i].push(r);
      const tier = rankBadge(r, 200).tier;
      tierCounts[tier] = (tierCounts[tier] ?? 0) + 1;
    });
  }
  return {
    label,
    groups: 200,
    matchesPerGroup: 200,
    tierCounts,
    players: weights.map((weight, i) => ({
      weight,
      placementP10P50P90: quantiles(placed[i]),
      finalP10P50P90: quantiles(final[i]),
      goldAttainment: firstGold[i].length / 200,
      firstGoldConditionalP10P50P90: quantiles(firstGold[i]),
    })),
  };
});
console.log(
  JSON.stringify({ seed: 593765, cycles, straightWins, cohorts }, null, 2),
);
