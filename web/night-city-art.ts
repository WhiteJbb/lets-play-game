/** Only the interactive World Trip chunks use these imports. Full artwork is
 * resolved when a deed or its visible thumbnail actually mounts. */
const byTile = {
  2: "seoul",
  3: "taipei",
  4: "hong-kong",
  5: "hanoi",
  7: "bangkok",
  8: "singapore",
  10: "jakarta",
  11: "sydney",
  13: "honolulu",
  15: "san-francisco",
  17: "rio",
  18: "new-york",
  20: "london",
  21: "paris",
  23: "barcelona",
  24: "rome",
  26: "athens",
  28: "istanbul",
  29: "cairo",
  31: "cape-town",
} as const;
const indices = new Map(Object.keys(byTile).map((tile, i) => [Number(tile), i]));
const hero = import.meta.glob<string>(["./media/world-cities/city-*.webp", "!./media/world-cities/city-tiles-atlas.webp"], {
  import: "default",
  query: "?url",
});
const stage = import.meta.glob<string>(
  ["./media/world-cities/city-tiles-atlas.webp", "./media/world-cities/world-marks.webp"],
  { import: "default", query: "?url", eager: true },
);
export const cityTilesAtlas = stage["./media/world-cities/city-tiles-atlas.webp"];
export const worldMarksAtlas = stage["./media/world-cities/world-marks.webp"];
export function cityArtwork(tile: number) {
  const tag = byTile[tile as keyof typeof byTile];
  return tag && hero[`./media/world-cities/city-${tag}.webp`];
}
/** Logical top-down atlas coordinates, shared by CSS and UV derivation. */
export function cityPrintCell(tile: number) {
  const i = indices.get(tile);
  return i === undefined ? undefined : { col: i % 5, row: Math.floor(i / 5) };
}
export const nightMarkIndex = {
  airport: 0,
  travel_card: 1,
  transfer: 2,
  expo: 3,
  auction: 4,
  cruise: 5,
  bank: 6,
  deed: 7,
} as const;
