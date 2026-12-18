import type { RankBadge, RankPersonalResult, RankRpScale } from "./rank.ts";

/** Presentation protocol only. The rating ledger, policies and serialized
 * receipts remain in their original integer units. Never feed display RP to
 * ratingDeltas/resetRp or persist a projected receipt back to rank_results. */
export const RP_SCALE: RankRpScale = "table5-rp150.1";
export const RP_SCALE_HELP =
  "브론즈~다이아 100 RP 간격 · 이전 점수의 1.5배, 소수점 버림 · 승급 속도는 그대로";
export const displayRp = (ledgerRp: number) => Math.floor((ledgerRp * 3) / 2);
export const displayRpDelta = (before: number, after: number) =>
  displayRp(after) - displayRp(before);

export const displayTiers = [
  { min: 1200, tier: "bronze", name: "브론즈", divisions: true },
  { min: 1500, tier: "silver", name: "실버", divisions: true },
  { min: 1800, tier: "gold", name: "골드", divisions: true },
  { min: 2100, tier: "platinum", name: "플래티넘", divisions: true },
  { min: 2400, tier: "diamond", name: "다이아", divisions: true },
  { min: 2700, tier: "master", name: "마스터", divisions: false },
  { min: 3000, tier: "grandmaster", name: "그랜드마스터", divisions: false },
] as const;

/** Nominal boundaries, not projected old rounded boundaries: 1267 -> 1900,
 * 1334 -> 2001, but Gold I's boundary is 2000. No integer ledger value maps to
 * 2000; 1333 -> 1999 and 1334 -> 2001 cross it on the very same match. */
export const nextDisplayRp = (rp: number) =>
  displayTiers
    .flatMap(({ min, divisions }) =>
      divisions ? [min, min + 100, min + 200] : [min],
    )
    // Bronze III extends below its nominal 1200 start; no new rating floor.
    .find((min) => min >= 1300 && min > rp);

/** Idempotent at API boundaries, including caches/repeated getter reads. */
export function displayBadge(badge: RankBadge): RankBadge {
  if (badge.rpScale === RP_SCALE) return badge;
  return {
    ...badge,
    rpScale: RP_SCALE,
    rp: badge.rp === undefined ? undefined : displayRp(badge.rp),
    highestRp:
      badge.highestRp === undefined ? undefined : displayRp(badge.highestRp),
  };
}
export function displayPersonalResult(
  raw: RankPersonalResult,
): RankPersonalResult {
  if (raw.rpScale === RP_SCALE) return raw;
  const before = raw.before && displayBadge(raw.before);
  const after = raw.after && displayBadge(raw.after);
  return {
    ...raw,
    rpScale: RP_SCALE,
    before,
    after,
    // Use endpoints: separately rounded deltas would drift after odd changes.
    // Hidden placement values must not leak through a delta or next threshold.
    delta:
      raw.delta !== undefined &&
      before?.rp !== undefined &&
      after?.rp !== undefined
        ? after.rp - before.rp
        : undefined,
    nextRp: after?.rp === undefined ? undefined : nextDisplayRp(after.rp),
  };
}
