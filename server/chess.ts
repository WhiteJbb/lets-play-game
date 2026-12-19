import { Chess } from "chess.js";
import { chessClocks, type ChessClock } from "../shared/chess-control.ts";
import { cannotMate, lockedPawnDraw } from "../shared/chess-dead.ts";
import type { Table } from "../shared/games.ts";
import type { Square } from "chess.js";
import { Game, action, type Action } from "./core.ts";
import type { Duel } from "../shared/classics.ts";
import { chessPieces } from "../shared/classics.ts";

const at = (s: Square) => (8 - Number(s[1])) * 8 + "abcdefgh".indexOf(s[0]);

export class ChessTable extends Game {
  private choices?: Action[];
  board: Chess;
  last?: [number, number];
  captures: Duel["captures"] = [[], []];
  ply = 0;
  resignedSeat?: number;
  terminalReason?: "resign" | "agreement" | "timeout" | "dead";
  private preset: ChessClock = "unlimited";
  private remaining: [number, number] = [0, 0];
  private tick: number;
  private offer?: { seat: number; key: number };
  private offerSerial = 0;
  private lastOfferPly = [-10, -10];
  private now: () => number;
  constructor(names: string[], fen?: string, now = () => performance.now()) {
    super(names);
    this.now = now;
    this.tick = now();
    this.board = new Chess(fen);
    this.settle();
  }
  setClock(preset: ChessClock) {
    if (this.ply || this.result) return;
    this.preset = preset;
    this.remaining = [
      chessClocks[preset].minutes * 60000,
      chessClocks[preset].minutes * 60000,
    ];
    this.tick = this.now();
  }
  private clock() {
    const value: [number, number] = [...this.remaining];
    if (this.preset !== "unlimited" && !this.result)
      value[this.turn] = Math.max(
        0,
        value[this.turn] - Math.max(0, this.now() - this.tick),
      );
    return value;
  }
  timeoutAt() {
    return this.preset !== "unlimited" && !this.result
      ? Date.now() + this.clock()[this.turn]
      : undefined;
  }
  expire(_wallNow?: number) {
    if (
      this.result ||
      this.preset === "unlimited" ||
      this.clock()[this.turn] > 0
    )
      return false;
    this.remaining = this.clock();
    this.terminalReason = "timeout";
    this.offer = undefined;
    const other = 1 - this.turn;
    this.winners(
      cannotMate(this.board, other ? "b" : "w") ? [] : [other],
      " · 시간 초과",
    );
    return true;
  }
  private extras(me: number): Action[] {
    if (this.result || me < 0 || me > 1) return [];
    const actions = [
      action("chessResign", "기권", () => {
        this.resignedSeat = me;
        this.terminalReason = "resign";
        this.winners(
          cannotMate(this.board, me ? "w" : "b") ? [] : [1 - me],
          " · 기권",
        );
      }),
    ];
    if (this.offer && this.offer.seat !== me) {
      actions.push(
        action("chessAccept:" + this.offer.key, "무승부 수락", () => {
          this.terminalReason = "agreement";
          this.winners([], " · 합의 무승부");
        }),
        action("chessDecline:" + this.offer.key, "계속 두기", () => {
          this.offer = undefined;
        }),
      );
    } else if (
      !this.offer &&
      this.ply >= 2 &&
      this.ply - this.lastOfferPly[me] >= 4
    ) {
      actions.push(
        action("chessOffer", "무승부 제안", () => {
          this.lastOfferPly[me] = this.ply;
          this.offer = { seat: me, key: ++this.offerSerial };
        }),
      );
    }
    return actions;
  }
  override view(me: number): Table {
    const view = super.view(me);
    view.moves.push(
      ...this.extras(me).map(({ key, label }) => ({ key, label })),
    );
    return view;
  }
  override act(me: number, key: string) {
    if (this.expire()) return true;
    if (this.result || !Number.isInteger(me) || me < 0 || me > 1) return false;
    const extra = this.extras(me).find((a) => a.key === key);
    if (extra) {
      this.remaining = this.clock();
      this.tick = this.now();
      extra.run();
      if (this.result) this.offer = undefined;
      return true;
    }
    const before = this.clock(),
      actor = this.turn;
    const success = super.act(me, key);
    if (success) {
      this.remaining = before;
      if (this.preset !== "unlimited")
        this.remaining[actor] += chessClocks[this.preset].increment * 1000;
      this.tick = this.now();
      if (this.offer?.seat !== actor || this.result) this.offer = undefined;
    }
    return success;
  }
  private settle() {
    const b = this.board;
    this.turn = b.turn() === "w" ? 0 : 1;
    if (b.isCheckmate()) this.winners([1 - this.turn], " · 체크메이트");
    else if (b.isStalemate()) this.winners([], " · 스테일메이트");
    else if (lockedPawnDraw(b)) {
      this.terminalReason = "dead";
      this.winners([], " · 더는 체크메이트할 수 없는 배치");
    } else if (b.isInsufficientMaterial()) this.winners([], " · 기물 부족");
    else if (b.isThreefoldRepetition()) this.winners([], " · 같은 배치 3회");
    else if (b.isDrawByFiftyMoves()) this.winners([], " · 50수 규칙");
  }
  legal() {
    return (this.choices ??= this.board.moves({ verbose: true }).map((m) => {
      const from = at(m.from),
        to = at(m.to);
      const label =
        chessPieces[m.piece] +
        " " +
        m.from +
        " → " +
        m.to +
        (m.promotion
          ? " · " + chessPieces[m.promotion] + "으로 승격"
          : m.isKingsideCastle() || m.isQueensideCastle()
            ? " · 캐슬링"
            : m.isEnPassant()
              ? " · 앙파상"
              : "");
      return action(
        "put:" + from + ":" + to + (m.promotion ? ":" + m.promotion : ""),
        label,
        () => {
          this.board.move({ from: m.from, to: m.to, promotion: m.promotion });
          if (m.captured)
            this.captures[this.turn].push(
              m.color === "w" ? m.captured : m.captured.toUpperCase(),
            );
          this.ply++;
          this.choices = undefined;
          this.note = label;
          this.last = [from, to];
          this.settle();
        },
      );
    }));
  }
  display() {
    const pieces = this.board
      .board()
      .flat()
      .map((p) => (p ? (p.color === "w" ? p.type.toUpperCase() : p.type) : ""));
    const check = this.board.inCheck()
      ? pieces.indexOf(this.turn ? "k" : "K")
      : undefined;
    const duel: Duel = {
      pieces,
      last: this.last,
      check,
      ply: this.ply,
      captures: [[...this.captures[0]], [...this.captures[1]]],
    };
    return {
      duel,
      chessControl: {
        preset: this.preset,
        remaining: this.clock(),
        running:
          !this.result && this.preset !== "unlimited" ? this.turn : undefined,
        offer: this.offer,
      },
      stats: this.stats((i) => ({ value: i ? "흑" : "백" })),
      headline: this.result
        ? "대국 종료"
        : (this.turn ? "흑" : "백") +
          " · " +
          (check !== undefined ? "체크! " : "") +
          this.board.moveNumber() +
          "수",
    };
  }
}
