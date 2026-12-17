import { Chess } from "chess.js";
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
  constructor(names: string[], fen?: string) {
    super(names);
    this.board = new Chess(fen);
    this.settle();
  }
  private settle() {
    const b = this.board;
    this.turn = b.turn() === "w" ? 0 : 1;
    if (b.isCheckmate()) this.winners([1 - this.turn], " · 체크메이트");
    else if (b.isStalemate()) this.winners([], " · 스테일메이트");
    else if (b.isInsufficientMaterial()) this.winners([], " · 기물 부족");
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
