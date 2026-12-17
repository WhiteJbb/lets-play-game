import type { CSSProperties, ReactNode, Ref } from "react";
import { lazy, Suspense, useRef, useState } from "react";
import { ChevronDown, Dices, NotebookPen } from "lucide-react";
import type { Table, Snapshot, Move } from "../shared/games.ts";
import { cardName, YACHT_UPPER_TARGET } from "../shared/games.ts";
import { canTryOwnCard, supportsCardHints } from "../shared/card-hints.ts";
import { MotionCard, useTableMotion } from "./table-motion.tsx";
import type { ActiveCue } from "./cues.ts";
import {
  Cup,
  BlackjackScene,
  DominoScene,
  GomokuScene,
  HeartScene,
  LiarScene,
  SevenScene,
  ShedScene,
  StudScene,
  YachtScene,
} from "./table-scenes.tsx";

import { SuitPicker } from "./suit-picker.tsx";
import "./card-table.css";
import "./card-court.css";

const ClassicBoards = lazy(() => import("./classic-boards.tsx"));
type Play = (key: string) => void;
const cardTables = new Set([
  "one",
  "eights",
  "sevens",
  "hearts",
  "blackjack",
  "stud",
  "oldmaid",
]);
const seatCourts: Record<number, string[]> = {
  1: ["far"],
  2: ["left-far", "right-far"],
  3: ["left", "far", "right"],
  4: ["left", "left-far", "right-far", "right"],
  5: ["left", "left-far", "far", "right-far", "right"],
};

function Bid({ moves, move }: { moves: Move[]; move: Play }) {
  const [choice, set] = useState(moves[0].key);
  const q = choice.split(":")[1],
    qs = [...new Set(moves.map((m) => m.key.split(":")[1]))];
  const faces = moves.filter((m) => m.key.split(":")[1] === q);
  return (
    <div className="bid">
      <label>
        개수
        <select
          value={q}
          onChange={(e) =>
            set(moves.find((m) => m.key.split(":")[1] === e.target.value)!.key)
          }
        >
          {qs.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label>
        눈
        <select value={choice} onChange={(e) => set(e.target.value)}>
          {faces.map((m) => (
            <option value={m.key} key={m.key}>
              {m.key.split(":")[2]}
            </option>
          ))}
        </select>
      </label>
      <button className="gold" onClick={() => move(choice)}>
        선언
      </button>
    </div>
  );
}
function Sheet({
  t,
  s,
  move,
  locked,
  open,
  toggle,
  headingRef,
}: {
  t: Table;
  s: Snapshot;
  move: Play;
  locked: boolean;
  open: boolean;
  toggle: () => void;
  headingRef: Ref<HTMLButtonElement>;
}) {
  const sheet = t.sheet!;
  const active = t.moves.some((m) => m.key.startsWith("score:"));
  return (
    <section className={"sheet " + (!open ? "collapsed" : "")}>
      <button
        className="sheetHead"
        ref={headingRef}
        aria-expanded={open}
        onClick={toggle}
      >
        점수판 <span>{active ? "기록할 점수를 골라요" : "12개 항목"}</span>
        <ChevronDown size={17} />
      </button>
      {open && (
        <div className="sheetBody">
          <table>
            <thead>
              <tr>
                <th>조합</th>
                {s.players.map((p, i) => (
                  <th
                    className={i === t.turn ? "mark" : ""}
                    title={p.name}
                    key={i}
                  >
                    {i === s.me ? "나" : p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.labels.map((label, j) => {
                const m = t.moves.find((m) => m.key === "score:" + j);
                return (
                  <tr key={label}>
                    <th>{label}</th>
                    {sheet.rows.map((row, i) => (
                      <td key={i} className={i === t.turn ? "mark" : ""}>
                        {i === s.me && m ? (
                          <button
                            disabled={locked}
                            aria-label={label + " " + m.label + "점"}
                            className={m.label === "0" ? "zero" : ""}
                            onClick={() => {
                              if (
                                m.label !== "0" ||
                                window.confirm(label + "에 0점을 기록할까요?")
                              )
                                move(m.key);
                            }}
                          >
                            {m.label}
                          </button>
                        ) : (
                          (row[j] ?? "·")
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="yachtSummary">
                <th scope="row">상단 소계</th>
                {sheet.upper.map(({ subtotal }, i) => (
                  <td key={i}>{subtotal}</td>
                ))}
              </tr>
              <tr className="yachtSummary">
                <th scope="row">
                  상단 보너스 <small>{YACHT_UPPER_TARGET}점 이상</small>
                </th>
                {sheet.upper.map(({ bonus }, i) => (
                  <td key={i} data-bonus={bonus > 0}>
                    {bonus > 0 ? "+" + bonus : 0}
                  </td>
                ))}
              </tr>
              <tr>
                <th>합계</th>
                {t.stats.map((p, i) => (
                  <td key={i}>{p.value}</td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
function Cards({
  hand,
  moves,
  move,
  locked,
  cue,
  capture,
  stud = false,
  blind = false,
  canTry = false,
  hintSwitch,
  cardError,
}: {
  hand: number[];
  moves: Move[];
  move: Play;
  locked: boolean;
  cue?: ActiveCue;
  capture: (node: HTMLElement) => void;
  stud?: boolean;
  blind?: boolean;
  canTry?: boolean;
  hintSwitch?: ReactNode;
  cardError?: string;
}) {
  const playable = blind
    ? canTry
    : moves.some((m) => m.key.startsWith("card:"));
  return (
    <div
      className="hand"
      data-hints={blind ? "off" : undefined}
      data-dense={hand.length > 8}
      data-hand-size={hand.length}
    >
      <p className="handCaption">
        <strong>내 손패</strong>
        <span>
          {hand.length}장{playable ? " · 낼 카드 고르기" : ""}
          {blind && !hintSwitch && " · 힌트 꺼짐"}
        </span>
        {hintSwitch}
      </p>
      {cardError && (
        <p className="cardHintError" role="alert">
          {cardError}
        </p>
      )}
      <div className="cards" data-motion-anchor="hand">
        {hand.map((c, i) => {
          const key = "card:" + c;
          const ok = blind ? canTry : moves.some((m) => m.key === key);
          const kind =
            cue?.kind === "deal" && (!cue.street || i === hand.length - 1)
              ? "deal"
              : cue?.kind === "draw" && i >= (cue.heldBefore ?? hand.length)
                ? "draw"
                : undefined;
          return (
            <button
              key={c + ":" + i}
              className={"paper " + (playable && !ok ? "dim" : "")}
              style={
                {
                  "--fan-angle": (i - (hand.length - 1) / 2) * 2.8 + "deg",
                  "--fan-drop":
                    Math.pow(i - (hand.length - 1) / 2, 2) * 1.4 + "px",
                  "--hand-order": i + 1,
                } as CSSProperties
              }
              data-visibility={
                stud ? (i < 2 || i === 6 ? "private" : "open") : undefined
              }
              disabled={!ok || locked}
              onClick={(event) => {
                capture(event.currentTarget);
                move(key);
              }}
              aria-label={cardName(c)}
            >
              <MotionCard
                value={c}
                kind={kind}
                ordinal={kind === "draw" ? i - (cue?.heldBefore ?? i) : i}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
function Opponents({ s, t, cue }: { s: Snapshot; t: Table; cue?: ActiveCue }) {
  const order = Array.from(
    { length: s.players.length - 1 },
    (_, i) => (s.me + i + 1) % s.players.length,
  );
  const cardMode = cardTables.has(s.game);
  return (
    <div
      className={"tableSeats " + (s.game === "stud" ? "stud" : "")}
      data-opponents={order.length}
      role="group"
      aria-label="상대 자리"
    >
      {order.map((i, j) => {
        const player = s.players[i],
          stat = t.stats[i];
        const cardCount = stat.cards?.length ?? stat.hidden ?? 0;
        const active = !t.result && t.turn === i;
        const visible = stat.cards;
        return (
          <div
            className={
              "tableSeat " +
              (active ? "seatTurn " : "") +
              (!player.online ? "seatOffline" : "")
            }
            key={i}
            data-motion-seat={i}
            data-court-slot={
              cardMode ? seatCourts[order.length]?.[j] : undefined
            }
          >
            <div className="seatTop">
              <span
                className="seatNumber"
                aria-hidden={cardMode || undefined}
                data-seat-token={cardMode ? i : undefined}
              >
                {cardMode
                  ? [...player.name][0]
                  : String(i + 1).padStart(2, "0")}
              </span>
              <div>
                <strong>{player.name}</strong>
                <small>{player.online ? stat.value : "연결 끊김"}</small>
              </div>
              {active && <b className="seatSignal" aria-label="현재 차례" />}
            </div>
            {visible && (
              <div className="seatHand publicHand" aria-label="상대 공개 카드">
                {visible.map((c, j) => (
                  <MotionCard
                    value={c}
                    kind={
                      cue?.reveal &&
                      c >= 0 &&
                      (s.game === "blackjack" || j < 2 || j === 6)
                        ? "reveal"
                        : cue?.kind === "deal" &&
                            (!cue.street || j === visible.length - 1)
                          ? "deal"
                          : undefined
                    }
                    ordinal={j}
                    key={j + ":" + c}
                  />
                ))}
              </div>
            )}
            {!visible &&
              stat.hidden !== undefined &&
              (s.game === "liar" ? (
                stat.dice ? (
                  <span className="cupRevealed">주사위 공개</span>
                ) : (
                  <Cup count={stat.hidden} mini />
                )
              ) : s.game === "domino" ? (
                <div
                  className="seatHand"
                  aria-label={stat.hidden + "개 비공개 패"}
                >
                  {Array.from({ length: Math.min(stat.hidden, 6) }, (_, j) => (
                    <span className="tileBack" key={j} />
                  ))}
                </div>
              ) : (
                <div
                  className="seatHand hiddenHand"
                  aria-label={cardCount + "장 비공개 카드"}
                >
                  {Array.from({ length: Math.min(8, cardCount) }, (_, j) => (
                    <MotionCard
                      key={j}
                      value={-1}
                      ordinal={j}
                      kind={
                        cue?.kind === "deal" && j < 3
                          ? "deal"
                          : cue?.kind === "draw" &&
                              cue.actor === i &&
                              j === Math.min(8, cardCount) - 1
                            ? "draw"
                            : undefined
                      }
                    />
                  ))}
                  {cardCount > 8 && <small>+{cardCount - 8}</small>}
                </div>
              ))}
          </div>
        );
      })}
    </div>
  );
}
export function Playfield({
  s,
  t,
  locked,
  move,
  cue,
  result,
  board,
  hintSwitch,
  cardError,
}: {
  s: Snapshot;
  t: Table;
  locked: boolean;
  move: Play;
  cue?: ActiveCue;
  result?: ReactNode;
  board: string;
  hintSwitch?: ReactNode;
  cardError?: string;
}) {
  const mine = s.me === t.turn && !t.result;
  const name = s.players[t.turn].name;
  const [scoreOpen, setScoreOpen] = useState(true);
  const scoreHead = useRef<HTMLButtonElement>(null);
  const canScore = t.moves.some((m) => m.key.startsWith("score:"));
  function openScore() {
    setScoreOpen(true);
    window.requestAnimationFrame(() => {
      scoreHead.current?.focus({ preventScroll: true });
      scoreHead.current?.scrollIntoView({ block: "start" });
    });
  }
  const bids = t.moves.filter((m) => m.key.startsWith("bid:"));
  const classic = t.duel || t.yut || s.game === "oldmaid";
  const suitMoves = t.moves.filter((m) => m.key.startsWith("suit:"));
  const stockAction = t.shedding
    ? t.moves.find((m) => m.key === "draw" && m.label !== "패스")
    : undefined;
  const simple = t.moves.filter((m) =>
    classic
      ? m.key === "pass"
      : m !== stockAction &&
        !/^(bid|card|put|keep|score|tile|suit):/.test(m.key),
  );
  const hint = t.result ? "게임 종료" : mine ? "내 차례" : name + " 님 차례";
  const inactive = !!t.result;
  const boardTable = !!(t.grid || t.duel || t.yut);
  const motion = useTableMotion(cue, s.me);
  const props = { t, s, cue };
  const actions = { move, locked };
  const cardMode = cardTables.has(s.game);
  const selfSeat = (
    <div className={"selfSeat " + (mine ? "selfActive" : "")}>
      <div className="selfTag">
        <span
          data-seat-token={cardMode ? s.me : undefined}
          aria-hidden={cardMode || undefined}
        >
          {cardMode ? [...s.players[s.me].name][0] : "나"}
        </span>
        <strong>
          {s.players[s.me].name}
          {cardMode && <i className="mySeatLabel">나</i>}
        </strong>
        <small>{t.stats[s.me].value}</small>
      </div>
      {t.receipt && (
        <p className="privateReceipt" role="status">
          {t.receipt}
        </p>
      )}
      {t.hand && (
        <Cards
          hand={t.hand}
          moves={t.moves}
          move={move}
          locked={locked}
          stud={s.game === "stud"}
          blind={s.cardHints === false && supportsCardHints(s.game)}
          canTry={canTryOwnCard(s.game, t, s.me)}
          hintSwitch={hintSwitch}
          cardError={cardError}
          capture={(node) => motion.capture(node, s.rev, "play")}
          cue={cue?.actor === s.me || cue?.kind === "deal" ? cue : undefined}
        />
      )}
    </div>
  );
  const stage = (
    <>
      <Opponents s={s} t={t} cue={cue} />
      <div className="tableBody">
        {classic && (
          <Suspense fallback={<p role="status">게임판을 불러오고 있어요…</p>}>
            <ClassicBoards
              key={
                s.game === "yut"
                  ? "yut:" + s.boardVersion + ":" + s.me
                  : s.rev + ":" + s.me
              }
              t={t}
              s={s}
              locked={locked}
              move={move}
              cue={cue}
              capture={(node) => motion.capture(node, s.rev, "draw")}
            />
          </Suspense>
        )}
        {t.grid && <GomokuScene {...props} {...actions} />}
        {t.chain && <DominoScene key={s.rev} {...props} {...actions} />}
        {t.yacht && <YachtScene {...props} {...actions} />}
        {s.game === "liar" && <LiarScene {...props} />}
        {t.shedding && (
          <ShedScene
            {...props}
            {...actions}
            stockAction={stockAction}
            capture={(node) => motion.capture(node, s.rev, "draw")}
          />
        )}
        {t.blackjack && <BlackjackScene {...props} />}
        {t.heartTrick && <HeartScene {...props} />}
        {t.lanes && <SevenScene {...props} />}
        {t.stud && <StudScene {...props} />}
        {!cardMode && selfSeat}
      </div>
    </>
  );
  return (
    <section
      className={"play " + (t.sheet ? "yacht" : "")}
      data-game={s.game}
      data-card-table={cardMode || undefined}
      data-layout={boardTable ? "board" : "table"}
      data-finished={inactive}
      data-local-turn={mine}
    >
      {result}
      <div
        className="felt"
        id={board}
        tabIndex={-1}
        ref={motion.ref}
        data-cue={cue?.kind}
        data-side={cue?.side}
        data-game={s.game}
      >
        {inactive ? (
          <div className="fieldTop finalBoardLabel">
            <strong>마지막 판</strong>
          </div>
        ) : (
          <div className="fieldTop" aria-live="polite" aria-atomic="true">
            <span className={"turn " + (mine ? "your" : "")}>{hint}</span>
            <div className="tableBrief">
              <strong>{t.headline}</strong>
              {t.note && t.note !== t.headline && (
                <small className="matchNote">{t.note}</small>
              )}
            </div>
          </div>
        )}
        {cardMode ? (
          <div className="cardCourt">
            {stage}
            {selfSeat}
          </div>
        ) : (
          stage
        )}
        {!inactive &&
          mine &&
          (cardMode
            ? simple.length > 0 || suitMoves.length > 0
            : !classic || simple.length > 0) && (
            <div
              className="dock"
              data-choose-suit={suitMoves.length || undefined}
            >
              <fieldset className="buttons" disabled={locked}>
                {!!bids.length && <Bid key={s.rev} moves={bids} move={move} />}
                {!!suitMoves.length && (
                  <SuitPicker
                    moves={suitMoves}
                    locked={locked}
                    move={move}
                    focus={cue?.kind === "play" && cue.actor === s.me}
                  />
                )}
                {simple.map((m) => (
                  <button
                    key={m.key}
                    data-action={m.key.split(":")[0]}
                    className={
                      ["fold", "stand", "doubt", "draw"].includes(m.key)
                        ? "light"
                        : "gold"
                    }
                    onClick={() => move(m.key)}
                  >
                    {m.key === "roll" && <Dices size={20} />}
                    {m.label}
                  </button>
                ))}
                {canScore && (
                  <button
                    className="light scoreJump"
                    type="button"
                    onClick={openScore}
                  >
                    <NotebookPen size={17} aria-hidden="true" /> 점수 기록
                  </button>
                )}
                {mine &&
                  !canScore &&
                  !simple.length &&
                  !bids.length &&
                  !suitMoves.length && (
                    <span className="dockHint">
                      {t.grid
                        ? "돌을 놓을 자리를 골라요."
                        : t.chain
                          ? "놓을 패를 골라요."
                          : "낼 카드를 골라요."}
                    </span>
                  )}
              </fieldset>
            </div>
          )}
      </div>
      {t.sheet && (
        <Sheet
          t={t}
          s={s}
          move={move}
          locked={locked}
          open={scoreOpen}
          toggle={() => setScoreOpen(!scoreOpen)}
          headingRef={scoreHead}
        />
      )}
    </section>
  );
}
