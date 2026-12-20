import { cardValue as val } from "./card-value.ts";

export const classes = [
  "하이 카드",
  "원 페어",
  "투 페어",
  "트리플",
  "스트레이트",
  "플러시",
  "풀하우스",
  "포카드",
  "스트레이트 플러시",
];
export const studRankBase = 15 ** 5;
// Encode category + descending kickers in base 15. With fewer than five
// exposed cards, only sets and high cards determine the next opening seat.
export function rank(cards: readonly number[]) {
  const values = cards.map(val);
  const groups = [...new Set(values)]
    .map((v) => ({ v, n: values.filter((x) => x === v).length }))
    .sort((a, b) => b.n - a.n || b.v - a.v);
  const flush =
    cards.length === 5 &&
    cards.every((c) => Math.floor(c / 13) === Math.floor(cards[0] / 13));
  const wheel = groups.length === 5 && groups[0].v === 14 && groups[1].v === 5;
  const straight =
    groups.length === 5 && (wheel || groups[0].v - groups[4].v === 4);
  const [a, b] = groups;
  const category =
    flush && straight
      ? 8
      : a.n === 4
        ? 7
        : a.n === 3 && b?.n === 2
          ? 6
          : flush
            ? 5
            : straight
              ? 4
              : a.n === 3
                ? 3
                : a.n === 2 && b?.n === 2
                  ? 2
                  : a.n === 2
                    ? 1
                    : 0;
  const kickers = straight ? [wheel ? 5 : a.v] : groups.map((g) => g.v);
  return (
    category * studRankBase +
    kickers.reduce((total, v, i) => total + v * 15 ** (4 - i), 0)
  );
}
// Skip the first cards before selecting them. For seven cards this preserves
// the original settlement evaluator's order when two subsets have equal scores.
export function bestFive(cards: readonly number[]) {
  let score = -1;
  let best: number[] = [];
  const chosen: number[] = [];
  const visit = (i: number) => {
    if (chosen.length === 5) {
      const candidate = rank(chosen);
      if (candidate > score) {
        score = candidate;
        best = [...chosen];
      }
      return;
    }
    if (cards.length - i > 5 - chosen.length) visit(i + 1);
    chosen.push(cards[i]);
    visit(i + 1);
    chosen.pop();
  };
  visit(0);
  const category = Math.floor(score / studRankBase);
  const ranks = Array.from(
    { length: 5 },
    (_, i) => Math.floor(score / 15 ** (4 - i)) % 15,
  ).filter(Boolean);
  // Put the combination before its kickers. A is low only in a five-high straight.
  const straight = category === 4 || category === 8;
  const order = (c: number) =>
    straight
      ? -(ranks[0] === 5 && val(c) === 14 ? 1 : val(c))
      : ranks.indexOf(val(c));
  return {
    score,
    category,
    ranks,
    cards: best.sort((a, b) => order(a) - order(b)),
  };
}
export const seven = (cards: number[]) => bestFive(cards).score;
export const face = (n: number) =>
  (({ 14: "A", 13: "K", 12: "Q", 11: "J" }) as Record<number, string>)[n] ??
  String(n);

// UI-only description: do not evaluate hidden, duplicated or incomplete cards.
export function studHandPreview(cards: readonly number[]) {
  if (
    cards.length < 5 ||
    cards.length > 7 ||
    cards.some((c) => !Number.isInteger(c) || c < 0 || c >= 52) ||
    new Set(cards).size !== cards.length
  )
    return undefined;
  const best = bestFive(cards);
  const groupSize = [1, 2, 4, 3, 5, 5, 5, 4, 5][best.category];
  const royal = best.category === 8 && best.ranks[0] === 14;
  return {
    ...best,
    royal,
    name: royal ? "로열 플러시" : classes[best.category],
    made: best.cards.slice(0, groupSize),
    kickers: best.cards.slice(groupSize),
  };
}
