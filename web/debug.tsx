import { Gomoku } from "../server/boards.ts";
import { ChessTable } from "../server/chess.ts";
import { isChessClock, type ChessClock } from "../shared/chess-control.ts";
import { TableSelect } from "./table-select.tsx";
import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import { FlaskConical, RotateCcw, SkipForward } from "lucide-react";
import { catalog, ids, playerCounts } from "../shared/games.ts";
import type { Id, Request, Snapshot } from "../shared/games.ts";
import { start } from "../server/engine.ts";
import type { Game } from "../server/core.ts";
import { total } from "../server/cards.ts";
import { Brand } from "./brand.tsx";
import { Card } from "./cards-art.tsx";
import type { RoomViewProps } from "./room.tsx";
import "./debug.css";

const names = ["민트", "망고", "누리", "모카", "여울", "유자"];
function sampleMove(game: Id, board: Game, seat = board.turn) {
  const table = board.view(seat);
  if (game === "oldmaid" && table.maid?.phase === "draw")
    return table.moves[Math.floor(Math.random() * table.moves.length)];
  if (game === "yacht") {
    const options = table.moves.filter((m) => m.key.startsWith("score:"));
    if (options.length)
      return options.sort((a, b) => Number(b.label) - Number(a.label))[0];
  }
  if (game === "blackjack" && table.hand && total(table.hand) >= 16)
    return table.moves.find((m) => m.key === "stand");
  if (game === "chess" || game === "janggi") {
    const choices = table.moves.filter((m) => m.key.startsWith("put:"));
    const captures = choices.filter(
      (m) => table.duel?.pieces[Number(m.key.split(":")[2])],
    );
    const options = captures.length ? captures : choices;
    if (options.length)
      return options[Math.floor(Math.random() * options.length)];
  }
  if (table.nightMarket) {
    const wanted =
      table.nightMarket.phase === "build"
        ? "marketBuild"
        : table.nightMarket.phase === "purchase"
          ? "marketBuy"
          : undefined;
    return (
      (wanted &&
        table.moves.find((move) => move.key.startsWith(wanted + "@"))) ||
      table.moves[0]
    );
  }
  return table.moves[0];
}

type Model = {
  game: Id;
  count: number;
  board?: Game;
  rev: number;
  boardVersion?: number;
};
export function Debug({
  RoomView,
}: {
  RoomView: ComponentType<RoomViewProps>;
}) {
  const [model, setModel] = useState<Model>({
    game: "yacht",
    count: 2,
    rev: 0,
  });
  const [gomokuClock, setGomokuClock] = useState<ChessClock>("unlimited");
  const [chessClock, setChessClock] = useState<ChessClock>("unlimited");
  const [me, seat] = useState(0);
  const [auto, automatic] = useState(true);
  const [notice, message] = useState("");
  const { game, count, board, rev } = model;
  const roster = names.slice(0, count);
  const active = !!board && !board.result;
  const auction = board?.view(me).nightMarket?.auction;
  const preparing = board?.view(me).maid;
  const automaticSeat =
    (preparing?.phase === "prepare" ? preparing.ready.findIndex((ready, i) => !ready && i !== me) : undefined) ??
    auction?.replied.findIndex((replied, i) => !replied && i !== me) ??
    board?.turn;
  const deadline = board?.timeoutAt?.();
  const snapshot: Snapshot = {
    code: "PREVIEW",
    chessClock,
    gomokuClock,
    game,
    rev,
    me,
    host: 0,
    players: roster.map((name) => ({ name, online: true })),
    // A live multiplayer snapshot has already crossed JSON's value boundary.
    // Clone the isolated preview too, so motion can compare prior public state.
    table: board ? structuredClone(board.view(me)) : undefined,
    boardVersion: model.boardVersion,
  };

  useEffect(() => {
    if (
      !auto ||
      !board ||
      board.result ||
      automaticSeat === undefined ||
      automaticSeat < 0 ||
      automaticSeat === me
    )
      return;
    const timer = window.setTimeout(() => {
      const next = auction
        ? board
            .view(automaticSeat)
            .moves.find((move) => move.key.startsWith("marketPassBid@"))
        : sampleMove(game, board, automaticSeat);
      if (next && board.act(automaticSeat, next.key))
        setModel((current) =>
          current.board === board
            ? { ...current, rev: current.rev + 1 }
            : current,
        );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [auto, automaticSeat, board, game, me, rev, deadline]);
  useEffect(() => {
    if (!board || deadline === undefined) return;
    const timer = window.setTimeout(
      () => {
        if (board.expire?.(Date.now()))
          setModel((current) =>
            current.board === board
              ? { ...current, rev: current.rev + 1 }
              : current,
          );
      },
      Math.max(0, deadline - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [board, deadline]);

  function choose(next: Id) {
    if (!ids.includes(next)) return;
    const range = catalog[next];
    seat(0);
    message("");
    setModel({
      game: next,
      count: playerCounts(next).find((n) => n >= count) ?? range.max,
      rev: rev + 1,
    });
  }
  function newGame() {
    message("");
    const next = start[game](roster);
    if (next instanceof ChessTable) next.setClock(chessClock);
    if (next instanceof Gomoku) next.setClock(gomokuClock);
    setModel({
      ...model,
      board: next,
      rev: rev + 1,
      boardVersion: rev + 1,
    });
  }
  function back() {
    message("");
    setModel({ ...model, board: undefined, rev: rev + 1 });
  }
  function send(m: Request) {
    if (m.kind === "chessClock" && !board && isChessClock(m.chessClock)) setChessClock(m.chessClock);
    else if (m.kind === "gomokuClock" && !board && isChessClock(m.gomokuClock)) setGomokuClock(m.gomokuClock);
    else if (m.kind === "move" && board && m.key && board.act(me, m.key))
      setModel({ ...model, rev: rev + 1 });
    else if (m.kind === "start" && !active) newGame();
    else if (m.kind === "cancel" || m.kind === "leave") {
      seat(0);
      back();
    }
  }
  function step(finish: boolean) {
    if (!board || board.result) return;
    let turns = 0;
    for (; turns < (finish ? 2000 : 1) && !board.result; turns++) {
      const currentAuction = board.view(me).nightMarket?.auction;
      const actor = currentAuction?.replied.indexOf(false) ?? board.turn;
      const next =
        currentAuction && actor >= 0
          ? board
              .view(actor)
              .moves.find((move) => move.key.startsWith("marketPassBid@"))
          : sampleMove(game, board, actor);
      if (!next || !board.act(actor, next.key)) break;
    }
    if (finish && !board.result)
      message("자동 진행을 멈췄어요. 자리를 선택해 계속할 수 있어요.");
    if (turns > 0) setModel({ ...model, rev: rev + turns });
  }

  return (
    <div className="frame soloFrame">
      <header>
        <Brand />
        <span className="soloBadge">
          <FlaskConical size={16} />
          개발용
        </span>
      </header>
      <section className="panel soloControls" aria-labelledby="soloTitle">
        <div className="soloIntro">
          <div>
            <h1 id="soloTitle">혼자 플레이 미리보기</h1>
            <p>
              실제 게임 규칙과 화면을 가상 플레이어로 체험해요. 방이나 전적에는
              저장되지 않아요.
            </p>
          </div>
          <button
            type="button"
            className="light"
            onClick={back}
            disabled={!board}
          >
            <RotateCcw size={15} /> 초기화
          </button>
        </div>
        <div className="soloSettings">
          <label>
            미리볼 게임
            <TableSelect
              label="미리볼 게임"
              value={game}
              onValueChange={(value) => choose(value as Id)}
            >
              {ids.map((id) => (
                <option key={id} value={id}>
                  {catalog[id].name}
                </option>
              ))}
            </TableSelect>
          </label>
          <label>
            플레이 인원
            <TableSelect
              label="플레이 인원"
              value={count}
              onValueChange={(value) => {
                seat(0);
                message("");
                setModel({ game, count: Number(value), rev: rev + 1 });
              }}
            >
              {playerCounts(game).map((n) => (
                <option key={n} value={n}>
                  {n}명
                </option>
              ))}
            </TableSelect>
          </label>
          <label className="soloToggle">
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) => automatic(e.target.checked)}
            />{" "}
            다른 좌석 자동 진행
          </label>
        </div>
        <div className="soloSeats" role="group" aria-label="조작할 좌석">
          <span>내 시점</span>
          {roster.map((name, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={me === i}
              onClick={() => seat(i)}
            >
              {name}
              {i === 0 ? " · 방장" : ""}
              {active && board.turn === i ? " · 차례" : ""}
            </button>
          ))}
        </div>
        <div className="soloTools">
          {!board && me !== 0 && (
            <button type="button" className="primary" onClick={newGame}>
              미리보기 시작
            </button>
          )}
          {active && (
            <>
              <button
                type="button"
                className="light"
                onClick={() => step(false)}
              >
                <SkipForward size={16} /> 한 수 자동 진행
              </button>
              <button
                type="button"
                className="light"
                onClick={() => step(true)}
              >
                결과까지 진행
              </button>
            </>
          )}
          {notice && <p role="status">{notice}</p>}
        </div>
      </section>
      <RoomView s={snapshot} send={send} locked={false} solo />
      <details className="panel cardCatalogue">
        <summary>테스트용 카드 52장 보기</summary>
        <div>
          {Array.from({ length: 52 }, (_, c) => (
            <Card key={c} c={c} />
          ))}
        </div>
      </details>
      <footer>
        개발 전용 <span>✦</span> 이 탭을 새로고침하면 미리보기가 초기화돼요.
      </footer>
    </div>
  );
}
