import { action, deck, Game, shuffled, sum, val } from "./core.ts";
import {
  suits,
  cardName,
  isJoker,
  MONO_JOKER,
  COLOR_JOKER,
  SPADE_ACE,
} from "../shared/games.ts";
import type { BlackjackState, Table } from "../shared/games.ts";

export class Shed extends Game {
  one: boolean;
  stock: number[];
  hands: number[][];
  discard: number[];
  suit: number;
  choosing = false;
  attack = 0;
  passes = 0;
  direction = 1;
  static readonly handLimit = 20;
  eliminated = new Set<number>();
  private eliminationCounts = new Map<number, number>();
  private ending?: "empty" | "last" | "blocked";
  seatFinished(seat: number) {
    return this.one && this.eliminated.has(seat);
  }
  get activeSeats() {
    return this.names.flatMap((_, seat) =>
      this.eliminated.has(seat) ? [] : [seat],
    );
  }
  rankTerminal() {
    return this.ending;
  }
  private receive(seat: number, requested: number) {
    let drawn = 0;
    while (drawn < requested && !this.eliminated.has(seat)) {
      if (!this.stock.length && this.discard.length > 1)
        this.stock = shuffled(this.discard.splice(0, this.discard.length - 1));
      if (!this.stock.length) break;
      this.hands[seat].push(this.stock.pop()!);
      drawn++;
      if (this.one && this.hands[seat].length >= Shed.handLimit) {
        this.eliminated.add(seat);
        this.eliminationCounts.set(seat, this.hands[seat].length);
        this.clearCall(seat);
        this.#oneNext.delete(seat);
        // Recycle privately, without revealing or changing the public top/suit.
        this.stock = shuffled([...this.stock, ...this.hands[seat].splice(0)]);
        break;
      }
    }
    return drawn;
  }
  #oneNext = new Set<number>();
  #callNonce = globalThis.crypto.randomUUID();
  #callSequence = 0;
  #calls = new Map<number, string>();
  #declared = new Set<number>();
  #callResult?: { target: number; actor: number; drawn: number; index: number };
  private clearCall(seat: number) {
    this.#calls.delete(seat);
    this.#declared.delete(seat);
  }
  private openCall(seat: number) {
    this.clearCall(seat);
    if (this.one && this.hands[seat].length === 1)
      this.#calls.set(
        seat,
        `oneCall:${this.#callNonce}.${++this.#callSequence}.${seat}`,
      );
  }
  private callMoves(seat: number) {
    if (
      !this.one ||
      this.result ||
      !Number.isInteger(seat) ||
      seat < 0 ||
      seat >= this.n ||
      this.eliminated.has(seat)
    )
      return [];
    return [...this.#calls]
      .filter(([target]) => this.hands[target].length === 1)
      .map(([target, key]) =>
        action(
          key,
          target === seat ? "원카드!" : `${this.names[target]} 원카드 잡기`,
          () => {
            // Resolve before any mutation. Node processes the first valid request atomically.
            this.#calls.delete(target);
            let drawn = 0;
            if (target === seat) {
              this.#declared.add(target);
              this.note = `${this.names[target]} · 원카드! 세이프`;
            } else {
              drawn = this.receive(target, 1);
              if (drawn) {
                this.passes = 0;
                this.#oneNext.delete(target);
              }
              this.note = `${this.names[seat]} · 원카드! ${this.names[target]} ${drawn ? "한 장 받음" : "더미가 없어 벌칙 면제"}`;
            }
            this.#callResult = {
              target,
              actor: seat,
              drawn,
              index: this.cue.index + 1,
            };
          },
        ),
      );
  }
  override acceptsConcurrent(seat: number, key: string) {
    return this.callMoves(seat).some((move) => move.key === key);
  }
  override act(seat: number, key: string) {
    if (!key.startsWith("oneCall:")) return super.act(seat, key);
    const move = this.callMoves(seat).find((move) => move.key === key);
    if (!move) return false;
    move.run();
    this.cue = {
      index: this.cue.index + 1,
      kind: this.#callResult!.drawn ? "draw" : "turn",
      actor: this.#callResult!.drawn ? this.#callResult!.target : seat,
    };
    return true;
  }
  override view(seat: number): Table {
    const view = super.view(seat);
    if (seat !== this.turn)
      view.moves = this.callMoves(seat).map(({ key, label }) => ({
        key,
        label,
      }));
    return view;
  }
  #playedEight = new Set<number>();
  #oneCardWinner?: number;
  rankWonOnNextSelfTurn(seat: number) {
    return this.#oneCardWinner === seat;
  }
  rankPlayedEight(seat: number) {
    return this.#playedEight.has(seat);
  }
  constructor(names: string[], one: boolean) {
    super(names);
    this.one = one;
    this.stock = one ? shuffled([...deck(), MONO_JOKER, COLOR_JOKER]) : deck();
    const ix = this.stock.findIndex((c) =>
      one
        ? !isJoker(c) && ![0, 1, 6, 10, 11, 12].includes(c % 13)
        : c % 13 !== 7,
    );
    // Reserve a normal starting card before dealing: a full six-player
    // table can otherwise be left with only attack/wild cards in stock.
    this.discard = this.stock.splice(ix, 1);
    this.hands = names.map(() => this.stock.splice(0, one ? 7 : 5));
    this.suit = Math.floor(this.top / 13);
  }
  get top() {
    return this.discard.at(-1)!;
  }
  next(steps = 1) {
    if (!this.activeSeats.length) return;
    for (let step = 0; step < steps; step++) {
      do {
        this.turn = (this.turn + this.direction + this.n) % this.n;
      } while (this.eliminated.has(this.turn));
    }
  }
  private canCancel(c: number) {
    return (
      this.one &&
      this.attack > 0 &&
      !isJoker(this.top) &&
      this.top % 13 === 1 &&
      !isJoker(c) &&
      c % 13 === 2 &&
      Math.floor(c / 13) === Math.floor(this.top / 13)
    );
  }
  private canRespond(c: number) {
    if (!this.one || this.top === COLOR_JOKER) return false;
    if (this.top === MONO_JOKER) return c === SPADE_ACE || c === COLOR_JOKER;
    if (this.top === SPADE_ACE) return isJoker(c);
    return isJoker(c) || c % 13 <= 1 || this.canCancel(c);
  }
  private attackCards(c: number) {
    if (c === COLOR_JOKER) return 12;
    if (c === MONO_JOKER) return 7;
    if (c === SPADE_ACE) return 5;
    if (c % 13 === 0) return 3;
    if (c % 13 === 1) return 2;
    return 0;
  }
  legal() {
    return [...this.callMoves(this.turn), ...this.turnMoves()];
  }
  private turnMoves() {
    if (this.result || this.eliminated.has(this.turn)) return [];
    if (this.choosing)
      return suits.map((s, i) =>
        action("suit:" + i, s + " 선택", () => {
          this.suit = i;
          this.choosing = false;
          this.note += " · " + s + " 선택";
          this.next();
        }),
      );
    const hand = this.hands[this.turn];
    const wild = this.one ? 6 : 7;
    const moves = hand
      .filter(
        () => !(this.one && hand.length === 1 && this.#calls.has(this.turn)),
      )
      .filter((c) =>
        this.attack
          ? this.canRespond(c)
          : (this.one && isJoker(c)) ||
            c % 13 === wild ||
            (!isJoker(this.top) && c % 13 === this.top % 13) ||
            Math.floor(c / 13) === this.suit,
      )
      .map((c) =>
        action("card:" + c, cardName(c), () => {
          const r = c % 13,
            joker = this.one && isJoker(c),
            cancel = this.canCancel(c);
          const seat = this.turn;
          const startedWithOne = this.#oneNext.delete(seat);
          this.clearCall(seat);
          hand.splice(hand.indexOf(c), 1);
          this.openCall(seat);
          if (this.one && hand.length === 1) this.#oneNext.add(seat);
          if (!this.one && r === 7) this.#playedEight.add(seat);
          this.passes = 0;
          this.discard.push(c);
          if (!joker) this.suit = Math.floor(c / 13);
          this.note =
            this.names[this.turn] +
            " · " +
            cardName(c) +
            (hand.length === 1 ? " · 이제 한 장!" : "");
          if (!hand.length) {
            if (this.one && startedWithOne) this.#oneCardWinner = seat;
            this.ending = "empty";
            this.winners([this.turn]);
            return;
          }
          if (cancel) {
            this.attack = 0;
            this.note += " · 공격 취소";
            this.next();
            return;
          }
          if (joker) {
            this.attack += this.attackCards(c);
            this.next();
            return;
          }
          if (r === wild) {
            this.choosing = true;
            return;
          }
          if (this.one) {
            this.attack += this.attackCards(c);
            if (r === 11) this.direction *= -1;
            if (r === 10) {
              this.note += " · 다음 차례 건너뜀";
              this.next(2);
              return;
            }
            if (r === 12) {
              this.note += " · 한 번 더";
              return;
            }
          }
          this.next();
        }),
      );
    const available = this.stock.length + this.discard.length - 1;
    if (available || !moves.length || this.attack)
      moves.push(
        action(
          "draw",
          available
            ? this.attack
              ? "공격 받기 · " +
                Math.min(
                  available,
                  this.attack,
                  this.one ? Shed.handLimit - hand.length : Infinity,
                ) +
                "장"
              : "한 장 뽑기"
            : "패스",
          () => {
            this.#oneNext.delete(this.turn);
            const seat = this.turn;
            const n = this.receive(seat, this.attack || 1);
            if (n) this.clearCall(seat);
            const busted = this.eliminated.has(seat);
            this.note =
              this.names[seat] +
              (busted
                ? ` · ${Shed.handLimit}장 탈락` +
                  (this.attack ? " · 남은 공격 면제" : "")
                : n
                  ? " · " + n + "장 받음"
                  : " · 패스");
            this.attack = 0;
            this.passes = n ? 0 : this.passes + 1;
            const active = this.activeSeats;
            if (busted && active.length === 1) {
              this.ending = "last";
              this.winners(active, " · 마지막 생존");
            } else if (this.passes >= active.length) {
              this.ending = "blocked";
              const least = Math.min(
                ...active.map((i) => this.hands[i].length),
              );
              this.winners(
                active.filter((i) => this.hands[i].length === least),
              );
            }
            this.next();
          },
        ),
      );
    return moves;
  }
  display(me: number) {
    return {
      headline: this.choosing
        ? "다음 무늬 선택"
        : this.attack
          ? "공격 " +
            this.attack +
            "장" +
            (this.top === COLOR_JOKER ? " · 막을 수 없어요" : "")
          : "현재 무늬 " +
            suits[this.suit] +
            (this.one
              ? " · " + (this.direction === 1 ? "정방향" : "역방향")
              : ""),
      shedding: {
        suit: this.suit,
        choosing: this.choosing,
        attack: this.attack,
        reversed: this.direction < 0,
        ...(this.one && {
          handLimit: Shed.handLimit,
          eliminated: [...this.eliminated],
          calls: this.result
            ? []
            : [...this.#calls]
                .filter(([target]) => this.hands[target].length === 1)
                .map(([target, key]) => ({ target, key })),
          declared: [...this.#declared].filter(
            (seat) => this.hands[seat].length === 1,
          ),
          callResult:
            this.#callResult && this.cue.index <= this.#callResult.index + 1
              ? this.#callResult
              : undefined,
        }),
      },
      center: [this.top],
      count: this.stock.length,
      hand: this.hands[me],
      stats: this.stats((i) => ({
        value: this.eliminated.has(i)
          ? `${this.eliminationCounts.get(i)}장 · 탈락`
          : this.hands[i].length + "장",
        hidden: this.hands[i].length,
      })),
    };
  }
}
export class Sevens extends Game {
  stock = deck();
  hands = this.names.map((_, i) =>
    this.stock.filter((_, j) => j % this.n === i).sort((a, b) => a - b),
  );
  lanes = suits.map((): number[] => []);
  turn = this.hands.findIndex((h) => h.includes(19));
  start = true;
  legal() {
    const hand = this.hands[this.turn];
    const moves = hand
      .filter((c) => {
        const line = this.lanes[Math.floor(c / 13)];
        return this.start
          ? c === 19
          : line.length
            ? line[0] === c + 1 || line.at(-1) === c - 1
            : c % 13 === 6;
      })
      .map((c) =>
        action("card:" + c, cardName(c), () => {
          this.start = false;
          hand.splice(hand.indexOf(c), 1);
          this.lanes[Math.floor(c / 13)].push(c);
          this.lanes[Math.floor(c / 13)].sort((a, b) => a - b);
          this.note = this.names[this.turn] + " · " + cardName(c);
          if (!hand.length) this.winners([this.turn]);
          this.turn = (this.turn + 1) % this.n;
        }),
      );
    return moves.length
      ? moves
      : [
          action("pass", "패스", () => {
            this.note = this.names[this.turn] + " · 패스";
            this.turn = (this.turn + 1) % this.n;
          }),
        ];
  }
  display(me: number) {
    return {
      headline: this.start
        ? "다이아몬드 7부터 시작해요"
        : "같은 무늬를 이어 놓으세요",
      lanes: this.lanes,
      hand: this.hands[me],
      stats: this.stats((i) => ({
        value: this.hands[i].length + "장",
        hidden: this.hands[i].length,
      })),
    };
  }
}

const penalty = (c: number) =>
  c === 50 ? 13 : Math.floor(c / 13) === 2 ? 1 : 0;
export class Hearts extends Game {
  stock = deck();
  hands = this.names.map(() => this.stock.splice(0, 13).sort((a, b) => a - b));
  points = [0, 0, 0, 0];
  turn = this.hands.findIndex((h) => h.includes(1));
  trick: number[] = [];
  trickSeats: number[] = [];
  broken = false;
  round = 1;
  legal() {
    if (this.trick.length === 4)
      return [
        action("next", "다음 트릭", () => {
          this.trick = [];
          this.trickSeats = [];
          this.round++;
        }),
      ];
    const hand = this.hands[this.turn];
    let allowed = hand;
    if (!this.trick.length) {
      if (this.round === 1) allowed = [1];
      else if (!this.broken)
        allowed = hand.filter((c) => Math.floor(c / 13) !== 2);
    } else {
      allowed = hand.filter(
        (c) => Math.floor(c / 13) === Math.floor(this.trick[0] / 13),
      );
      if (!allowed.length && this.round === 1)
        allowed = hand.filter((c) => !penalty(c));
    }
    return (allowed.length ? allowed : hand).map((c) =>
      action("card:" + c, cardName(c), () => {
        hand.splice(hand.indexOf(c), 1);
        this.trick.push(c);
        this.trickSeats.push(this.turn);
        if (Math.floor(c / 13) === 2) this.broken = true;
        this.note = this.names[this.turn] + " · " + cardName(c);
        this.turn = (this.turn + 1) % 4;
        if (this.trick.length === 4) {
          const suit = Math.floor(this.trick[0] / 13);
          const high = this.trick.reduce((a, c) =>
            Math.floor(c / 13) === suit && val(c) > val(a) ? c : a,
          );
          this.turn = (this.turn + this.trick.indexOf(high)) % 4;
          const p = sum(this.trick.map(penalty));
          this.points[this.turn] += p;
          this.note =
            this.names[this.turn] +
            " · " +
            cardName(high) +
            "로 획득 · 벌점 +" +
            p;
          if (this.round === 13) {
            if (this.points.includes(26)) {
              this.points = this.points.map((n) => (n ? 0 : 26));
              this.note += " · 독점 역전!";
            }
            this.best(this.points, true);
          }
        }
      }),
    );
  }
  display(me: number) {
    return {
      headline:
        this.round +
        " / 13 트릭 · " +
        (this.broken ? "하트 열림" : "하트 잠금"),
      center: this.trick,
      heartTrick: {
        round: this.round,
        open: this.broken,
        seats: [...this.trickSeats],
        collector: this.trick.length === 4 ? this.turn : undefined,
      },
      hand: this.hands[me],
      stats: this.stats((i) => ({
        value: "벌점 " + this.points[i] + " · " + this.hands[i].length + "장",
        hidden: this.hands[i].length,
      })),
    };
  }
}
export function total(cards: number[]) {
  let v = sum(cards.map((c) => Math.min(10, (c % 13) + 1)));
  if (v <= 11 && cards.some((c) => c % 13 === 0)) v += 10;
  return v;
}
export class Blackjack extends Game {
  stock: number[];
  hands: number[][];
  states: BlackjackState[];
  constructor(names: string[], deckOrder = deck(6)) {
    super(names);
    this.stock = [...deckOrder];
    this.hands = this.names.map(() => this.stock.splice(0, 2));
    // Resolve each opening hand independently before handing out the first turn.
    // A natural 21 locks just that seat; it neither reveals the cards nor ends
    // the round while another seat still has a decision.
    this.states = this.hands.map((hand) =>
      total(hand) === 21 ? "held" : "playing",
    );
    this.advance();
  }
  advance() {
    // Always examine the actual hand, including the initial two cards.
    // Exactly 21 ends the turn without busting and is not a bonus rank.
    while (this.turn < this.n) {
      const score = total(this.hands[this.turn]);
      if (score < 21 && this.states[this.turn] === "playing") return;
      this.states[this.turn] = score > 21 ? "bust" : "held";
      this.turn++;
    }
    const scores = this.hands.map(total);
    const survivors = scores
      .map((score, i) => (score <= 21 ? i : -1))
      .filter((i) => i >= 0);
    if (!survivors.length) this.winners([], " · 모두 21점 초과");
    else {
      const best = Math.max(...survivors.map((i) => scores[i]));
      this.winners(
        survivors.filter((i) => scores[i] === best),
        " · " + best + "점",
      );
    }
    // Keep the finished snapshot's turn at a valid seat for the common HUD.
    this.turn = 0;
  }
  legal() {
    return [
      action("hit", "한 장 더", () => {
        this.hands[this.turn].push(this.stock.pop()!);
        this.advance();
      }),
      action("stand", "그만 받기", () => {
        this.states[this.turn] = "held";
        this.advance();
      }),
    ];
  }
  display(me: number) {
    const finished = !!this.result;
    // Mark early 21s for their holders without advertising a future seat's
    // exact score by showing it as held before that seat's nominal turn.
    const states = this.states.map((state, i) =>
      !finished && i > this.turn && i !== me ? "playing" : state,
    );
    return {
      headline: finished
        ? "모두의 카드 공개"
        : states[me] === "bust"
          ? "21점 초과"
          : states[me] === "held"
            ? "내 점수 확정 · 다른 참가자가 진행 중"
            : this.turn === me
              ? "받을지, 멈출지 고르세요"
              : "친구가 고르는 중",
      blackjack: {
        score: total(this.hands[me]),
        states: [...states],
        revealed: finished,
      },
      hand: [...this.hands[me]],
      stats: this.stats((i) => {
        const hand = this.hands[i];
        const state = states[i];
        const stateLabel =
          state === "bust"
            ? " · 버스트"
            : state === "held" && !finished
              ? " · 확정"
              : "";
        return finished
          ? { cards: [...hand], value: total(hand) + "점" + stateLabel }
          : {
              hidden: hand.length,
              value:
                (me === i ? total(hand) + "점" : hand.length + "장") +
                stateLabel,
            };
      }),
    };
  }
}
