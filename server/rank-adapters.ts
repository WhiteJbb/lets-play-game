import { playerCounts, type Id } from "../shared/games.ts";
import { journeyTotal } from "../shared/journey.ts";
import { nightRules } from "../shared/night-market.ts";
import { YUT_DONE } from "../shared/classics.ts";
import type {
  RankCanonical,
  RankFinishSeat,
  RankShape,
} from "../shared/rank.ts";
import { Domino, Gomoku } from "./boards.ts";
import { Blackjack, Hearts, Sevens, Shed, total } from "./cards.ts";
import { ChessTable } from "./chess.ts";
import { Liar, Yacht } from "./dice.ts";
import { Janggi } from "./janggi.ts";
import { JourneyCity } from "./journey-city.ts";
import { Journey } from "./journey.ts";
import { Market } from "./market.ts";
import { NightMarket } from "./night-market.ts";
import { OldMaid } from "./oldmaid.ts";
import { Stud } from "./stud.ts";
import { Yut } from "./yut.ts";
import { type Game, seq, sum } from "./core.ts";

type Unit = RankCanonical["units"][number];
type Outcome = RankFinishSeat["outcome"];

export function rankEligibility(game: Id, seats: number): string | undefined {
  if (!playerCounts(game).includes(seats))
    return "이 게임에서 지원하는 인원수로 플레이해야 해요.";
  if (game === "stud" && seats > 2)
    return "세븐 카드 스터드 3인 이상은 참가자별 순위가 확정되지 않아 일반전만 할 수 있어요.";
  return undefined;
}

function competition(
  scores: readonly (number | null)[],
  direction: 1 | -1 = 1,
) {
  const known = scores
    .map((score, seat) => ({ score, seat }))
    .filter(
      (item): item is { score: number; seat: number } => item.score !== null,
    )
    .sort((a, b) => direction * (b.score - a.score) || a.seat - b.seat);
  const units: Unit[] = [];
  let rank = 0;
  known.forEach(({ score, seat }, i) => {
    if (i === 0 || score !== known[i - 1].score) rank = i + 1;
    units.push({ group: rank, rank, seats: [seat] });
  });
  // A bust or bankruptcy objectively loses to every eligible participant,
  // but neither the score sheet nor elimination time ranks excluded seats.
  scores.forEach((score, seat) => {
    if (score === null)
      units.push({ group: known.length + 1, rank: null, seats: [seat] });
  });
  return units;
}

function result(
  game: Id | "market",
  board: Game,
  shape: RankShape,
  units: Unit[],
): RankCanonical | undefined {
  const seats = units.flatMap(({ seats }) => seats);
  if (
    seats.length !== board.n ||
    new Set(seats).size !== board.n ||
    seats.some((seat) => !Number.isInteger(seat) || seat < 0 || seat >= board.n)
  )
    return;
  const rows = new Map<number, Unit>();
  units.forEach((unit) => unit.seats.forEach((seat) => rows.set(seat, unit)));
  const top = units.filter((unit) => unit.rank === 1);
  const soloWinner =
    top.length === 1 && top[0].seats.length === 1 ? top[0].seats[0] : undefined;
  const outcomes = board.outcomes!;
  const expected = game === "oldmaid" ? 2 : 1;
  // Sanity check each comparable band against the engine's official outcome.
  if (
    seats.some(
      (seat) =>
        (outcomes[seat] === "loss") !==
        (game === "oldmaid"
          ? rows.get(seat)!.group === expected
          : rows.get(seat)!.group !== expected),
    )
  )
    return;
  return {
    shape,
    units,
    results: seq(board.n).map((seat) => {
      let outcome: Outcome = outcomes[seat];
      const rank = rows.get(seat)!.rank;
      const sharedWin =
        top.length > 1 &&
        rank === 1 &&
        (game !== "stud" || top.length < board.n);
      if (game === "oldmaid" && outcome === "win") outcome = "survived";
      else if (top.length > 1 && rank === 1) outcome = "draw";
      const proof = evidence(game, board, seat, outcome, soloWinner === seat);
      return {
        seat,
        outcome,
        ...(board instanceof ChessTable && board.resignedSeat === seat ? { forfeit: true } : {}),
        rank,
        ...(sharedWin ? { sharedWin: true } : {}),
        ...(proof.length ? { proof } : {}),
      };
    }),
  };
}

function topOnly(board: Game) {
  return seq(board.n).map((seat) => {
    const top = board.outcomes![seat] !== "loss";
    return { group: top ? 1 : 2, rank: top ? 1 : null, seats: [seat] };
  });
}

function outcomeOrder(board: Game) {
  const draw = board.outcomes!.every((outcome) => outcome === "draw");
  return seq(board.n).map((seat) => {
    const group = board.outcomes![seat] === "loss" ? 2 : 1;
    return { group, rank: draw ? null : group, seats: [seat] };
  });
}

function evidence(
  game: Id | "market",
  board: Game,
  seat: number,
  outcome: Outcome,
  soloWin: boolean,
): string[] {
  let proof: string | undefined;
  switch (game) {
    case "one":
      if (board instanceof Shed && soloWin && board.rankWonOnNextSelfTurn(seat))
        proof = "one-last-card";
      break;
    case "eights":
      if (board instanceof Shed && soloWin && board.rankPlayedEight(seat))
        proof = "eights-played-eight";
      break;
    case "yacht":
      if (board instanceof Yacht && board.sheet[seat][11] === 50)
        proof = "yacht-yacht";
      break;
    case "stud":
      if (board instanceof Stud && board.reveal && soloWin)
        proof = "stud-showdown-win";
      break;
    case "blackjack":
      if (
        board instanceof Blackjack &&
        soloWin &&
        total(board.hands[seat]) === 21
      )
        proof = "blackjack-exact-21";
      break;
    case "liar":
      if (board instanceof Liar && board.rankCorrectCalls(seat) >= 2)
        proof = "liar-two-calls";
      break;
    case "gomoku":
      if (board instanceof Gomoku && soloWin && board.winningLine)
        proof = "gomoku-solo-win";
      break;
    case "hearts":
      if (board instanceof Hearts && board.points[seat] === 0)
        proof = "hearts-zero";
      break;
    case "sevens":
      if (board instanceof Sevens && soloWin && !board.hands[seat].length)
        proof = "sevens-solo-win";
      break;
    case "domino":
      if (board instanceof Domino && soloWin && !board.hands[seat].length)
        proof = "domino-empty-hand";
      break;
    case "yut":
      if (
        board instanceof Yut &&
        outcome === "win" &&
        board.rankWonWithStack(seat)
      )
        proof = "yut-stack-finish";
      break;
    case "world-trip":
      if (board instanceof NightMarket && board.rankLandmarkCount(seat) >= 3)
        proof = "world-three-landmarks";
      break;
    case "oldmaid":
      if (board instanceof OldMaid && outcome === "survived")
        proof = "oldmaid-survived";
      break;
    case "chess":
      if (board instanceof ChessTable && soloWin && board.board.isCheckmate())
        proof = "chess-checkmate";
      break;
    case "janggi":
      if (board instanceof Janggi && soloWin) proof = "janggi-win";
      break;
    case "journey":
      if (
        board instanceof JourneyCity &&
        board.players[seat].retired &&
        board.players[seat].passengers.length >= 5
      )
        proof = "journey-five-riders";
      break;
  }
  return proof ? [proof] : [];
}

/**
 * Read only the authoritative terminal engine instance. No views, nicknames,
 * unknown order reconstruction, account data, RP, client claims or writes.
 * Legacy in-memory editions normalize only their own confirmed boundaries.
 */
export function rankResult(
  game: Id | "market",
  board: Game,
): RankCanonical | undefined {
  if (!board.result || board.outcomes?.length !== board.n || board.n < 2)
    return;
  if (game !== "market" && !playerCounts(game).includes(board.n)) return;

  // Gates for normal as well as ranked results are deliberately on the actual
  // engine class and official terminal facts, not on user-controlled game IDs.
  const build = (shape: RankShape, units: Unit[]) =>
    result(game, board, shape, units);
  switch (game) {
    case "yacht":
      if (
        board instanceof Yacht &&
        board.sheet.every((r) => r.every((v) => v !== null))
      )
        return build("ordered", competition(board.totals));
      return;
    case "one":
    case "eights":
      if (!(board instanceof Shed) || board.one !== (game === "one")) return;
      if (game === "one" && board.eliminated.size && board.rankTerminal())
        return build("winnerOnly", topOnly(board));
      if (board.passes >= board.n)
        return build(
          "ordered",
          competition(
            board.hands.map((h) => h.length),
            -1,
          ),
        );
      if (board.hands.filter((h) => !h.length).length === 1)
        return build("winnerOnly", topOnly(board));
      return;
    case "hearts":
      if (
        board instanceof Hearts &&
        board.round === 13 &&
        board.hands.every((h) => !h.length)
      )
        return build("ordered", competition(board.points, -1));
      return;
    case "sevens":
      if (
        board instanceof Sevens &&
        board.hands.filter((h) => !h.length).length === 1
      )
        return build("winnerOnly", topOnly(board));
      return;
    case "domino":
      if (!(board instanceof Domino)) return;
      if (board.passes === board.n)
        return build(
          "ordered",
          competition(
            board.hands.map((h) => sum(h.flat())),
            -1,
          ),
        );
      if (board.hands.filter((h) => !h.length).length === 1)
        return build("winnerOnly", topOnly(board));
      return;
    case "liar": {
      if (!(board instanceof Liar)) return;
      const survivor = board.cups.findIndex((cup) => cup.length > 0);
      const sequence = [survivor, ...[...board.rankEliminated].reverse()];
      if (board.cups.filter((cup) => cup.length > 0).length !== 1) return;
      return build(
        "ordered",
        sequence.map((seat, i) => ({
          group: i + 1,
          rank: i + 1,
          seats: [seat],
        })),
      );
    }
    case "gomoku":
      if (
        board instanceof Gomoku &&
        (board.winningLine || board.grid.every(Boolean) || board.terminalReason === "timeout")
      )
        return build("ordered", outcomeOrder(board));
      return;
    case "chess":
      if (board instanceof ChessTable && (board.board.isGameOver() || board.terminalReason !== undefined))
        return build("ordered", outcomeOrder(board));
      return;
    case "janggi":
      if (board instanceof Janggi && board.ply > 0)
        return build("ordered", outcomeOrder(board));
      return;
    case "stud":
      if (
        !(board instanceof Stud) ||
        (!board.reveal && board.active.length !== 1) ||
        (board.reveal && board.street !== 7)
      )
        return;
      // Do not use remaining chips to break equal hands or place folds.
      return board.n === 2
        ? build("ordered", outcomeOrder(board))
        : build("winnerOnly", topOnly(board));
    case "blackjack": {
      if (
        !(board instanceof Blackjack) ||
        board.states.some((state) => state === "playing")
      )
        return;
      const scores = board.hands.map((hand) => {
        const score = total(hand);
        return score <= 21 ? score : null;
      });
      // An all-bust conclusion is an explicit draw, not a fictitious winner.
      return build(
        "ordered",
        scores.every((score) => score === null)
          ? outcomeOrder(board)
          : competition(scores),
      );
    }
    case "yut": {
      if (!(board instanceof Yut)) return;
      const side = board.positions.findIndex((p) =>
        p.every((x) => x === YUT_DONE),
      );
      if (side < 0) return;
      return build(
        "ordered",
        [side, 1 - side].map((side, place) => ({
          group: place + 1,
          rank: place + 1,
          seats: seq(board.n).filter((seat) => seat % 2 === side),
        })),
      );
    }
    case "oldmaid": {
      if (!(board instanceof OldMaid)) return;
      const nonempty = board.hands
        .map((hand, seat) => ({ hand, seat }))
        .filter(({ hand }) => hand.length);
      if (nonempty.length !== 1 || board.outcomes[nonempty[0].seat] !== "loss")
        return;
      return build(
        "lastOnly",
        seq(board.n).map((seat) => ({
          group: seat === nonempty[0].seat ? 2 : 1,
          // One official last-place finisher; no numeric first between survivors.
          rank: seat === nonempty[0].seat ? board.n : null,
          seats: [seat],
        })),
      );
    }
    case "world-trip":
    case "market": {
      if (board instanceof NightMarket && board.phase === "done") {
        const scores = board.wallets.map((cash, seat) =>
          board.bankrupt[seat]
            ? null
            : cash + board.assets(seat, nightRules.endgame.propertyPercent),
        );
        return build(
          "ordered",
          scores.every((score) => score === null)
            ? outcomeOrder(board)
            : competition(scores),
        );
      }
      if (board instanceof Market)
        return build(
          "ordered",
          competition(seq(board.n).map((seat) => board.worth(seat))),
        );
      return;
    }
    case "journey":
      if (
        board instanceof JourneyCity &&
        board.players.every((p) => p.retired && p.settlement)
      )
        return build(
          "ordered",
          competition(board.players.map((p) => p.settlement!.net)),
        );
      if (board instanceof Journey && board.phase === "finish")
        return build("ordered", competition(board.people.map(journeyTotal)));
      return;
  }
}
