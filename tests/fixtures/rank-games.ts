import { Shed } from "../../server/cards.ts";
import { YUT_DONE } from "../../shared/classics.ts";
import { Yut } from "../../server/yut.ts";

export const rankDemoNames = ["모카", "누리", "보름", "유자", "진주", "라떼"];

/** Isolate a late, legal six-seat deal without bypassing result computation. */
export function oneCardSixNearEnd(names = rankDemoNames) {
  if (names.length !== 6) throw new Error("six-demo seats");
  const game = new Shed(names, true);
  game.hands = [
    [4, 5],
    [16, 17],
    [29, 30],
    [42, 43],
    [18, 19],
    [31, 32],
  ];
  game.discard = [3];
  game.suit = 0;
  const used = new Set([3, ...game.hands.flat()]);
  // Other cards were legally shed and recycled into the stock and can be drawn.
  game.stock = Array.from({ length: 54 }, (_, card) => card).filter(
    (card) => !used.has(card),
  );
  return game;
}

export function yutStackNearFinish(names: string[]) {
  const game = new Yut(names);
  game.positions[1] = [19, 19, YUT_DONE, YUT_DONE];
  game.turn = names.length === 4 ? 3 : 1;
  return game;
}
