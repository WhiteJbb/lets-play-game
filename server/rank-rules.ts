import type { Id } from "../shared/games.ts";
import type {
  RankBadge,
  RankCanonical,
  RankPairOutcome,
  RankTierKey,
} from "../shared/rank.ts";
export const LEGACY_RANK_POLICY = "table5-s1-proposal.1";
export const RANK_POLICY = "table5-s1-conserved.2";
export const supportedRankPolicy = (policy: string) =>
  policy === RANK_POLICY || policy === LEGACY_RANK_POLICY;
export const RANK_BASE = 1100;
const kst = 9 * 60 * 60 * 1000;
export const dayKst = (at: number) =>
  new Date(at + kst).toISOString().slice(0, 10);
export const seasonKst = (at: number) => {
  const date = new Date(at + kst);
  return (
    date.getUTCFullYear() + "-Q" + (1 + Math.floor(date.getUTCMonth() / 3))
  );
};
export function seasonBefore(season: string) {
  const year = Number(season.slice(0, 4));
  const q = Number(season.at(-1));
  return q === 1 ? `${year - 1}-Q4` : `${year}-Q${q - 1}`;
}
export const ratingRound = (n: number) =>
  Math.sign(n) * Math.floor(Math.abs(n) + 0.5 + 1e-10) || 0;
export const resetRp = (rp: number) =>
  RANK_BASE + ratingRound((rp - RANK_BASE) * 0.75);
const tiers: readonly [number, RankTierKey, string][] = [
  [800, "bronze", "브론즈"],
  [1000, "silver", "실버"],
  [1200, "gold", "골드"],
  [1400, "platinum", "플래티넘"],
  [1600, "diamond", "다이아"],
  [1800, "master", "마스터"],
  [2000, "grandmaster", "그랜드마스터"],
];
export function nextRp(rp: number) {
  return tiers
    .flatMap(([min, key]) =>
      key === "master" || key === "grandmaster"
        ? [min]
        : [min, min + 67, min + 134],
    )
    .find((min) => min > rp && min >= 867);
}
export function rankBadge(
  rp: number,
  played: number,
  high?: number,
  showRp = true,
): RankBadge {
  if (played < 5)
    return {
      tier: "unplaced",
      label: played ? "배치 " + played + "/5" : "미배치",
      placed: Math.max(0, played),
      placementGoal: 5,
    };
  const [min, tier, label] = tiers.findLast(([min]) => rp >= min) ?? tiers[0];
  return {
    tier,
    label:
      label +
      (min >= 1800
        ? ""
        : rp - min >= 134
          ? " I"
          : rp - min >= 67
            ? " II"
            : " III"),
    placed: 5,
    placementGoal: 5,
    rp: showRp ? rp : undefined,
    highest: high === undefined ? undefined : rankBadge(high, 5).label,
    highestRp: showRp ? high : undefined,
  };
}
export const equalWin: Record<Id, number> = {
  yacht: 15,
  one: 20,
  stud: 15,
  blackjack: 15,
  liar: 20,
  gomoku: 25,
  hearts: 20,
  sevens: 20,
  eights: 20,
  domino: 20,
  yut: 15,
  "world-trip": 15,
  oldmaid: 15,
  chess: 25,
  janggi: 25,
  journey: 15,
};
type Unit = RankCanonical["units"][number];
export function pair(a: Unit, b: Unit, officialDraw = false): RankPairOutcome {
  if (a === b) return "team";
  if (a.group !== b.group) return a.group < b.group ? "win" : "loss";
  return officialDraw || (a.rank !== null && a.rank === b.rank)
    ? "draw"
    : "unknown";
}
export function legacyRatingDeltas(
  game: Id,
  units: readonly Unit[],
  rating: readonly number[],
) {
  const out = rating.map(() => 0);
  const expected = units.map(
    (u) => u.seats.reduce((sum, i) => sum + rating[i], 0) / u.seats.length,
  );
  const allDraw = units.every(
    (u) =>
      u.group === units[0].group && u.rank !== null && u.rank === units[0].rank,
  );
  if (allDraw) return out;
  for (const [i, a] of units.entries()) {
    let residual = 0;
    for (const [j, b] of units.entries()) {
      const p = pair(a, b);
      if (p === "team" || p === "unknown") continue;
      const s = p === "win" ? 1 : p === "draw" ? 0.5 : 0;
      const e = 1 / (1 + 10 ** ((expected[j] - expected[i]) / 400));
      residual += s - e;
    }
    const delta = ratingRound(
      (2 * equalWin[game] * residual) / (units.length - 1),
    );
    for (const seat of a.seats) out[seat] = delta;
  }
  return out;
}
/** Round each confirmed pair once, then transfer the same integer in both
 * directions. Rounding totals independently created +1 RP per rematch cycle.
 * Equal teams have equal seat counts (validated by validCanonical). */
export function ratingDeltas(
  game: Id,
  units: readonly Unit[],
  rating: readonly number[],
) {
  const out = rating.map(() => 0);
  if (units.length < 2) return out;
  const expected = units.map(
    (u) => u.seats.reduce((sum, i) => sum + rating[i], 0) / u.seats.length,
  );
  if (
    units.every(
      (u) =>
        u.group === units[0].group &&
        u.rank !== null &&
        u.rank === units[0].rank,
    )
  )
    return out;
  for (let i = 0; i < units.length; i++) {
    for (let j = i + 1; j < units.length; j++) {
      const p = pair(units[i], units[j]);
      if (p === "unknown" || p === "team") continue;
      const score = p === "win" ? 1 : p === "draw" ? 0.5 : 0;
      const expectedScore = 1 / (1 + 10 ** ((expected[j] - expected[i]) / 400));
      const transfer = ratingRound(
        (2 * equalWin[game] * (score - expectedScore)) / (units.length - 1),
      );
      for (const seat of units[i].seats) out[seat] += transfer;
      for (const seat of units[j].seats) out[seat] -= transfer;
    }
  }
  return out;
}
/** Check the adapter's side partition independently of its gameplay proof. */
export function validCanonical(
  result: RankCanonical,
  size: number,
  teams: boolean,
) {
  if (
    !["ordered", "winnerOnly", "lastOnly"].includes(result.shape) ||
    result.results.length !== size ||
    result.units.length < 2
  )
    return false;
  const seats = result.units.flatMap((u) => u.seats);
  if (
    seats.length !== size ||
    new Set(seats).size !== size ||
    seats.some((i) => !Number.isInteger(i) || i < 0 || i >= size) ||
    result.units.some(
      (u) =>
        !Number.isInteger(u.group) ||
        u.group < 1 ||
        u.group > size ||
        (u.rank !== null &&
          (!Number.isInteger(u.rank) || u.rank < 1 || u.rank > size)) ||
        u.seats.length !== (teams ? 2 : 1),
    ) ||
    result.results.some(
      (p) => !["win", "loss", "draw", "survived"].includes(p.outcome),
    ) ||
    new Set(result.results.map((p) => p.seat)).size !== size
  )
    return false;
  return result.results.every((p) =>
    result.units.some((u) => u.seats.includes(p.seat) && u.rank === p.rank),
  );
}
