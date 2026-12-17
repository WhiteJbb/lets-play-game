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
  #nonce = globalThis.crypto.randomUUID();
  #handRevision: number[];
  #pickTurn = 0;
  constructor(names: string[]) {
    super(names);
    this.hands = names.map(() => []);
    this.#handRevision = names.map(() => 0);
    shuffled([...deck(), MONO_JOKER]).forEach((c, i) =>
      pair(this.hands[i % this.n], c),
    );
    this.advance(-1);
  }
  override seatFinished(seat: number) {
    return this.hands[seat]?.length === 0;
  }
  private advance(previous: number) {
    const remaining = seq(this.n)
      .map((i) => (previous + 1 + i) % this.n)
      .filter((i) => this.hands[i].length);
    this.turn = remaining[0];
    if (remaining.length === 1) {
      this.conclude(
        this.names.map((_, i) => (i === this.turn ? "loss" : "win")),
        this.names[this.turn] + " 님에게 조커가 남았어요 · 나머지 모두 승리!",
      );
      return;
    }
    this.target = remaining[1];
    this.#pickTurn++;
  }
  #reorderKey(seat: number) {
    if (this.result || seat === this.target || (this.hands[seat]?.length ?? 0) < 2)
      return;
    return "maidOrder:" + this.#nonce + "." + seat + "." + this.#handRevision[seat];
  }
  #parseOrder(seat: number, key: string) {
    const hand = this.hands[seat], tag = this.#reorderKey(seat);
    if (!hand || !tag || key.length > 160 || !key.startsWith(tag + ":")) return;
    const raw = key.slice(tag.length + 1);
    if (!/^(0|[1-9][0-9]?)(,(0|[1-9][0-9]?))*$/.test(raw)) return;
    const slots = raw.split(",").map(Number);
    if (slots.length !== hand.length || new Set(slots).size !== hand.length ||
        slots.some((slot) => slot >= hand.length) ||
        slots.every((slot, i) => slot === i)) return;
    return slots;
  }
  #drawKey(slot: number) {
    return "draw:" + slot + "@" + this.#nonce + "." + this.#pickTurn + "." + this.#handRevision[this.target];
  }
  /** A different sitter may rearrange even while this pick is on screen.
   * Only its own revision or this exact, current target offer is accepted
   * across unrelated updates to the parent room revision. */
  override acceptsConcurrent(seat: number, key: string) {
    if (this.result) return false;
    if (key.startsWith("maidOrder:")) return !!this.#parseOrder(seat, key);
    return seat === this.turn && seq(this.hands[this.target].length)
      .some((slot) => key === this.#drawKey(slot));
  }
  override act(seat: number, key: string) {
    if (!key.startsWith("maidOrder:")) return super.act(seat, key);
    const order = this.#parseOrder(seat, key);
    if (!order) return false;
    this.hands[seat] = order.map((i) => this.hands[seat][i]);
    this.#handRevision[seat]++;
    // It's a private arrangement, not a draw, turn or public sound cue.
    return true;
  }
  legal() {
    return seq(this.hands[this.target].length).map((slot) =>
      action(this.#drawKey(slot), slot + 1 + "번째 뒷면 뽑기", () => {
        const [card] = this.hands[this.target].splice(slot, 1);
        this.#handRevision[this.target]++;
        const matched = pair(this.hands[this.turn], card);
        this.#handRevision[this.turn]++;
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
        : {
            target: this.target,
            count: this.hands[this.target].length,
            arrangeKey: this.#reorderKey(me),
          },
      hand: [...this.hands[me]],
      stats: this.stats((i) => {
        const count = this.hands[i].length;
        return { value: count ? count + "장" : "카드 없음", hidden: count };
      }),
    };
  }
}
