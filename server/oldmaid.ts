import { Game, action, deck, seq, shuffled } from "./core.ts";

import { cardName, MONO_JOKER, isJoker } from "../shared/games.ts";

// Discard matching ranks immediately. Four of a kind disappears as two pairs.
export function pair(hand: number[], card: number) {
  const at = isJoker(card)
    ? -1
    : hand.findIndex((c) => !isJoker(c) && c % 13 === card % 13);
  if (at < 0) hand.push(card);
  else hand.splice(at, 1);
  return at >= 0;
}

export class OldMaid extends Game {
  private receipts: string[] = [];
  hands: number[][];
  target = 0;
  order: number[] = [];
  constructor(names: string[]) {
    super(names);
    this.hands = names.map(() => []);
    shuffled([...deck(), MONO_JOKER]).forEach((c, i) =>
      pair(this.hands[i % this.n], c),
    );
    this.advance(-1);
  }
  private advance(previous: number) {
    const remaining = seq(this.n)
      .map((i) => (previous + 1 + i) % this.n)
      .filter((i) => this.hands[i].length);
    this.turn = remaining[0];
    if (remaining.length === 1) {
      this.order = [];
      this.conclude(
        this.names.map((_, i) => (i === this.turn ? "loss" : "win")),
        this.names[this.turn] + " 님에게 조커가 남았어요 · 나머지 모두 승리!",
      );
      return;
    }
    this.target = remaining[1];
    // Draw positions are a fresh permutation, independent of the participant's visible order.
    this.order = shuffled(seq(this.hands[this.target].length));
  }
  legal() {
    return this.order.map((index, slot) =>
      action("draw:" + slot, slot + 1 + "번째 뒷면 뽑기", () => {
        const [card] = this.hands[this.target].splice(index, 1);
        const matched = pair(this.hands[this.turn], card);
        this.receipts[this.turn] =
          "내가 뽑은 카드 · " + cardName(card) + (matched ? " · 짝 완성!" : "");
        this.note =
          this.names[this.turn] +
          " · " +
          (matched ? "한 쌍을 버렸어요" : "한 장을 가져갔어요");
        this.advance(this.turn);
      }),
    );
  }
  display(me: number) {
    return {
      headline: this.result
        ? "마지막 한 장"
        : this.names[this.target] + " 님의 패에서 한 장 뽑기",
      receipt: this.receipts[me],
      maid: this.result
        ? undefined
        : { target: this.target, count: this.order.length },
      hand: [...this.hands[me]],
      stats: this.stats((i) => {
        const count = this.hands[i].length;
        return { value: count ? count + "장" : "카드 없음", hidden: count };
      }),
    };
  }
}
