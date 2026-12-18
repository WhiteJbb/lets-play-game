import { Game, action, deck, seq, shuffled } from "./core.ts";

import { cardName, MONO_JOKER, isJoker, type Table } from "../shared/games.ts";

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
  phase: "prepare" | "draw" | "discard" = "prepare";
  private discards: { seq: number; actor: number; cards: [number, number] }[] =
    [];
  #nonce = globalThis.crypto.randomUUID();
  #handRevision: number[];
  #pickTurn = 0;
  constructor(names: string[]) {
    super(names);
    this.hands = names.map(() => []);
    this.#handRevision = names.map(() => 0);
    shuffled([...deck(), MONO_JOKER]).forEach((c, i) =>
      this.hands[i % this.n].push(c),
    );
    this.finishPreparation();
  }
  override seatFinished(seat: number) {
    return this.hands[seat]?.length === 0;
  }
  private pairSlots(seat: number) {
    const hand = this.hands[seat] ?? [];
    return hand.flatMap((c, i) =>
      isJoker(c)
        ? []
        : hand.flatMap((d, j) =>
            j > i && !isJoker(d) && c % 13 === d % 13 ? [[i, j] as const] : [],
          ),
    );
  }
  private finishPreparation() {
    const pending = seq(this.n).find((i) => this.pairSlots(i).length);
    if (pending !== undefined) {
      this.turn = pending;
      return;
    }
    this.phase = "draw";
    this.advance(-1);
  }
  #pairKey(seat: number, a: number, b: number) {
    return `${this.#pairBase(seat)}:${a},${b}`;
  }
  #pairBase(seat: number) {
    if (
      this.result ||
      (this.phase !== "prepare" &&
        !(this.phase === "discard" && seat === this.turn)) ||
      (this.hands[seat]?.length ?? 0) < 2
    )
      return;
    return `maidPair:${this.#nonce}.${seat}.${this.#handRevision[seat]}`;
  }
  private pairMoves(seat: number) {
    if (!this.#pairBase(seat)) return [];
    return this.pairSlots(seat).map(([a, b]) =>
      action(
        this.#pairKey(seat, a, b),
        `${cardName(this.hands[seat][a])} · ${cardName(this.hands[seat][b])} 버리기`,
        () => {
          const hand = this.hands[seat];
          this.publishPair(seat, hand[a], hand[b]);
          hand.splice(b, 1);
          hand.splice(a, 1);
          this.#handRevision[seat]++;
          if (this.phase === "prepare") this.finishPreparation();
          else if (!this.pairSlots(seat).length) {
            this.phase = "draw";
            this.advance(seat);
          }
        },
      ),
    );
  }
  private publishPair(actor: number, a: number, b: number) {
    this.discards.push({ seq: this.discards.length + 1, actor, cards: [a, b] });
    this.note = this.names[actor] + " · 한 쌍을 버렸어요";
  }
  #shuffleKey(seat: number) {
    return this.#reorderKey(seat)?.replace("maidOrder:", "maidShuffle:");
  }
  override view(me: number): Table {
    const view = super.view(me);
    if (this.phase === "prepare")
      view.moves = this.pairMoves(me).map(({ key, label }) => ({
        key,
        label,
      }));
    return view;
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
    if (
      this.result ||
      (this.phase === "draw" && seat === this.target) ||
      (this.hands[seat]?.length ?? 0) < 2
    )
      return;
    return (
      "maidOrder:" + this.#nonce + "." + seat + "." + this.#handRevision[seat]
    );
  }
  #parseOrder(seat: number, key: string) {
    const hand = this.hands[seat],
      tag = this.#reorderKey(seat);
    if (!hand || !tag || key.length > 160 || !key.startsWith(tag + ":")) return;
    const raw = key.slice(tag.length + 1);
    if (!/^(0|[1-9][0-9]?)(,(0|[1-9][0-9]?))*$/.test(raw)) return;
    const slots = raw.split(",").map(Number);
    if (
      slots.length !== hand.length ||
      new Set(slots).size !== hand.length ||
      slots.some((slot) => slot >= hand.length) ||
      slots.every((slot, i) => slot === i)
    )
      return;
    return slots;
  }
  #drawKey(slot: number) {
    return (
      "draw:" +
      slot +
      "@" +
      this.#nonce +
      "." +
      this.#pickTurn +
      "." +
      this.#handRevision[this.target]
    );
  }
  /** A different sitter may rearrange even while this pick is on screen.
   * Only its own revision or this exact, current target offer is accepted
   * across unrelated updates to the parent room revision. */
  override acceptsConcurrent(seat: number, key: string) {
    if (this.result) return false;
    if (key.startsWith("maidOrder:")) return !!this.#parseOrder(seat, key);
    if (key.startsWith("maidShuffle:")) return key === this.#shuffleKey(seat);
    if (this.phase !== "draw")
      return this.pairMoves(seat).some((m) => m.key === key);
    return (
      seat === this.turn &&
      seq(this.hands[this.target].length).some(
        (slot) => key === this.#drawKey(slot),
      )
    );
  }
  override act(seat: number, key: string) {
    if (this.result) return false;
    if (key.startsWith("maidShuffle:")) {
      if (key !== this.#shuffleKey(seat)) return false;
      shuffled(this.hands[seat]);
      this.#handRevision[seat]++;
      return true;
    }
    if (this.phase !== "draw" && !key.startsWith("maidOrder:")) {
      const move = this.pairMoves(seat).find((m) => m.key === key);
      if (!move) return false;
      move.run();
      this.cue = { index: this.cue.index + 1, kind: "play", actor: seat };
      return true;
    }
    if (!key.startsWith("maidOrder:")) return super.act(seat, key);
    const order = this.#parseOrder(seat, key);
    if (!order) return false;
    this.hands[seat] = order.map((i) => this.hands[seat][i]);
    this.#handRevision[seat]++;
    // It's a private arrangement, not a draw, turn or public sound cue.
    return true;
  }
  legal() {
    if (this.phase !== "draw") return this.pairMoves(this.turn);
    return seq(this.hands[this.target].length).map((slot) =>
      action(this.#drawKey(slot), slot + 1 + "번째 뒷면 뽑기", () => {
        const [card] = this.hands[this.target].splice(slot, 1);
        this.#handRevision[this.target]++;
        this.hands[this.turn].push(card);
        this.#handRevision[this.turn]++;
        this.receipts[this.turn] = "내가 뽑은 카드 · " + cardName(card);
        this.note = this.names[this.turn] + " · 한 장을 가져갔어요";
        if (this.pairSlots(this.turn).length) this.phase = "discard";
        else this.advance(this.turn);
      }),
    );
  }
  display(me: number) {
    return {
      headline: this.result
        ? "마지막 한 장"
        : this.phase === "prepare"
          ? "먼저 내 패의 짝을 가운데에 버려요"
          : this.phase === "discard"
            ? this.names[this.turn] + " 님이 짝을 직접 버리는 중"
            : this.names[this.target] + " 님의 패에서 한 장 뽑기",
      receipt: this.receipts[me],
      maid: {
        phase: this.phase,
        ready: seq(this.n).map((i) => this.pairSlots(i).length === 0),
        discards: this.discards.map((d) => ({
          ...d,
          cards: [...d.cards] as [number, number],
        })),
        shuffleKey: this.#shuffleKey(me),
        pairKey: this.#pairBase(me),
        pairs:
          this.phase === "prepare" ||
          (this.phase === "discard" && me === this.turn)
            ? this.pairSlots(me).map(([a, b]) => ({
                slots: [a, b] as [number, number],
                key: this.#pairKey(me, a, b),
              }))
            : [],
        target: this.target,
        count: this.hands[this.target].length,
        arrangeKey: this.#reorderKey(me),
      },
      hand: [...this.hands[me]],
      stats: this.stats((i) => {
        const count = this.hands[i].length;
        return {
          value:
            (count ? count + "장" : "카드 없음") +
            (this.phase === "prepare"
              ? this.pairSlots(i).length
                ? " · 정리 중"
                : " · 준비 완료"
              : ""),
          hidden: count,
        };
      }),
    };
  }
}
