import type { NightMarketView } from "../shared/night-market.ts";
export const ownershipEdge = {
  width: 0.07,
  height: 0.035,
  flashMs: 1050,
} as const;
export function newOwnership(
  before: NightMarketView["titles"],
  after: NightMarketView["titles"],
) {
  return after.flatMap((title, tile) =>
    title && title.owner !== before[tile]?.owner ? [tile] : [],
  );
}
