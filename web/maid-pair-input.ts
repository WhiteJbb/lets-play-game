import { isJoker } from "../shared/games.ts";

/** Only owned, visible card faces are inspected. Never supplies matching hints. */
export function maidPairPlacement(
  hand: readonly number[],
  first: number | undefined,
  card: number,
  toggle = false,
): {
  kind: "ignore" | "remove" | "first" | "reject" | "pair";
  cards: number[];
} {
  if (!hand.includes(card))
    return { kind: "ignore", cards: first === undefined ? [] : [first] };
  if (first === undefined || !hand.includes(first))
    return { kind: "first", cards: [card] };
  if (first === card)
    return { kind: toggle ? "remove" : "ignore", cards: toggle ? [] : [first] };
  if (isJoker(first) || isJoker(card) || first % 13 !== card % 13)
    return { kind: "reject", cards: [first] };
  return { kind: "pair", cards: [first, card] };
}
