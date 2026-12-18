import { COLOR_JOKER } from "./games.ts";
import type { Id, Table } from "./games.ts";

const games = new Set<Id>(["one", "eights", "hearts", "sevens", "oldmaid"]);
export const supportsCardHints = (game: Id) => games.has(game);

export const cardNotAllowed =
  "그 카드는 지금 낼 수 없어요. 다른 카드를 골라 주세요.";

/** True in the card selection phase, even when the player happens to have no
 * legal card. It deliberately does not inspect their hand or candidate moves. */
export function canTryOwnCard(game: Id, t: Table, seat: number) {
  if (!supportsCardHints(game) || t.result || seat !== t.turn) return false;
  if (game === "hearts")
    return !!t.heartTrick && t.heartTrick.collector === undefined;
  if (game === "sevens") return !!t.lanes;
  if (!t.shedding || t.shedding.choosing) return false;
  // The color joker uses the second slot after the 52 standard cards; it
  // forces a draw. It no longer does so once its public attack ended.
  return !(
    game === "one" &&
    t.shedding.attack > 0 &&
    t.center?.[0] === COLOR_JOKER
  );
}

export function withoutCardHints(
  game: Id,
  t: Table | undefined,
  enabled: boolean,
) {
  if (!t || enabled || !supportsCardHints(game)) return t;
  if (game === "oldmaid" && t.maid)
    return {
      ...t,
      moves: t.moves.filter(({ key }) => !key.startsWith("maidPair:")),
      maid: { ...t.maid, pairs: [] },
    };
  // Hide the aid from the wire too. Draw, pass and choose-suit are real
  // actions, not hints. The engine validates any attempted own-card move.
  return { ...t, moves: t.moves.filter(({ key }) => !key.startsWith("card:")) };
}
