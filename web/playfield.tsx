import { TableSelect } from "./table-select.tsx";
import type { CSSProperties, ReactNode } from "react";
import { lazy, Suspense, useRef, useState } from "react";
import { Dices, NotebookPen } from "lucide-react";
import type { Table, Snapshot, Move } from "../shared/games.ts";
import { cardName } from "../shared/games.ts";
import { canTryOwnCard, supportsCardHints } from "../shared/card-hints.ts";
import { studHandPreview } from "../shared/stud-ranking.ts";
import { StudGuideControls, useStudAssist, type StudPreview } from "./stud-guide.tsx";
import { MotionCard, useTableMotion } from "./table-motion.tsx";
import type { ActiveCue } from "./cues.ts";
import type { NightMarketFinish } from "./night-market-ui.tsx";
import type { JourneyFinishActions } from "./journey-city-session.tsx";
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

import { SeatAvatar } from "./seat-avatar.tsx";
import { PlayerIdentity } from "./player-identity.tsx";
import { SuitPicker } from "./suit-picker.tsx";
import { YachtScorebook } from "./yacht-scorebook.tsx";
import "./card-table.css";
import "./card-court.css";
import "./tabletop-materials.css";
import "./pc-turn-actions.css";

const MarketBoard = lazy(() => import("./market-board.tsx"));
const NightMarketSession = lazy(() => import("./night-market-ui.tsx"));
const ClassicBoards = lazy(() => import("./classic-boards.tsx"));
const MaidOwnHand = lazy(() => import("./maid-own-hand.tsx").then((module) => ({ default: module.MaidOwnHand })));
const JourneyBoard = lazy(() => import("./journey-board.tsx"));
const JourneyCitySession = lazy(() => import("./journey-city-session.tsx"));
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
        <TableSelect
          label="개수"
          value={q}
          onValueChange={(value) =>
            set(moves.find((m) => m.key.split(":")[1] === value)!.key)
          }
        >
          {qs.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </TableSelect>
      </label>
      <label>
        눈
        <TableSelect
          label="눈"
          value={choice}
          onValueChange={(value) => set(value)}
        >
          {faces.map((m) => (
            <option value={m.key} key={m.key}>
              {m.key.split(":")[2]}
            </option>
          ))}
        </TableSelect>
      </label>
      <button className="gold" onClick={() => move(choice)}>
        선언
      </button>
    </div>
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
  studPreview,
  studAssist,
  blind = false,
  canTry = false,
  hintSwitch,
  cardError,
  compactMeta,
}: {
  hand: number[];
  moves: Move[];
  move: Play;
  locked: boolean;
  cue?: ActiveCue;
  capture: (node: HTMLElement) => void;
  stud?: boolean;
  studPreview?: StudPreview;
  studAssist?: ReturnType<typeof useStudAssist>;
  blind?: boolean;
  canTry?: boolean;
  hintSwitch?: ReactNode;
  cardError?: string;
  compactMeta?: boolean;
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
      {studAssist ? (
        <StudGuideControls
          handLength={hand.length}
          preview={studPreview}
          assist={studAssist}
        />
      ) : (!compactMeta || playable || (blind && !hintSwitch) || hintSwitch) && (
        <p className="handCaption">
          <strong>내 손패</strong>
          <span>
            {!compactMeta && hand.length + "장"}
            {playable && (!compactMeta ? " · " : "") + "낼 카드 고르기"}
            {blind &&
              !hintSwitch &&
              (!compactMeta || playable ? " · " : "") + "힌트 꺼짐"}
          </span>
          {hintSwitch}
        </p>
      )}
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
          const pick = studPreview?.made.includes(c)
            ? "made"
            : studPreview?.kickers.includes(c)
              ? "kicker"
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
              data-stud-pick={pick}
              disabled={!ok || locked}
              onClick={(event) => {
                capture(event.currentTarget);
                move(key);
              }}
              aria-label={
                cardName(c) +
                (pick === "made" ? " · 족보 조합" : pick === "kicker" ? " · 베스트 5의 키커" : "")
              }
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
  const refreshed = s.game !== "one" && s.game !== "yacht";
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
        const active = !t.result && (t.maid?.phase === "prepare" ? !t.maid.ready[i] : t.turn === i);
        const visible = stat.cards;
        return (
          <div
            className={
              "tableSeat " +
              (active ? "seatTurn " : "") +
              (!player.online ? "seatOffline" : "")
            }
            key={i}
            data-eliminated={t.shedding?.eliminated?.includes(i) || undefined}
            data-motion-seat={i}
            data-court-slot={
              cardMode ? seatCourts[order.length]?.[j] : undefined
            }
          >
            <div className="seatTop" aria-current={active ? "step" : undefined}>
              {refreshed ? <PlayerIdentity s={s} t={t} seat={i} /> : <>
              <SeatAvatar avatar={player.avatar} className="seatNumber" playSeat={i} />
              <div className="playSeatIdentity">
                <strong title={player.name}>{player.name}</strong>
                <span className="playSeatMeta">
                  <small>{player.departed ? "플레이 완료 · 나감" : player.online ? stat.value : "연결 끊김"}</small>
                  {active && (
                    <span className="playSeatTurn" aria-label="현재 차례">
                      차례
                    </span>
                  )}
                </span>
              </div>
              </>}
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
  board,
  hintSwitch,
  cardError,
  nightFinish,
  journeyFinish,
}: {
  s: Snapshot & { silent?: boolean };
  t: Table;
  locked: boolean;
  move: Play;
  cue?: ActiveCue;
  board: string;
  hintSwitch?: ReactNode;
  cardError?: string;
  nightFinish?: NightMarketFinish;
  journeyFinish?: JourneyFinishActions;
}) {
  const mine = !t.result && (t.maid?.phase === "prepare" ? !t.maid.ready[s.me] : s.me === t.turn);
  const name = s.players[t.turn].name;
  const [scoreOpen, setScoreOpen] = useState(true);
  const scoreHead = useRef<HTMLButtonElement>(null);
  const studAssist = useStudAssist();
  // Only the viewer's dealt hand is used; no opponent or stock data is read.
  const studPreview = t.stud && studAssist.enabled && t.hand
    ? studHandPreview(t.hand)
    : undefined;
  const canScore = t.moves.some((m) => m.key.startsWith("score:"));
  function openScore() {
    setScoreOpen(true);
    window.requestAnimationFrame(() => {
      scoreHead.current?.focus({ preventScroll: true });
      scoreHead.current?.scrollIntoView({ block: "start" });
    });
  }
  const bids = t.moves.filter((m) => m.key.startsWith("bid:"));
  const classic = t.duel || t.yut || t.market || s.game === "oldmaid";
  const suitMoves = t.moves.filter((m) => m.key.startsWith("suit:"));
  const stockAction = t.shedding
    ? t.moves.find((m) => m.key === "draw" && m.label !== "패스")
    : undefined;
  const simple = t.moves.filter((m) =>
    classic
      ? m.key === "pass"
      : m !== stockAction &&
        !/^(bid|card|put|keep|score|tile|suit|oneCall):/.test(m.key),
  );
  const hint = t.result ? "게임 종료" : t.maid?.phase === "prepare" ? "모두 함께 패 정리" : mine ? "내 차례" : name + " 님 차례";
  const inactive = !!t.result;
  const boardTable = !!(t.grid || t.duel || t.yut || t.market || t.journey);
  const motion = useTableMotion(cue, s.me);
  if (t.nightMarket) {
    return (
      <Suspense fallback={<p role="status">야경 보드를 펼치고 있어요…</p>}>
        <NightMarketSession
          key={s.code + ":" + (s.boardVersion ?? 0) + ":" + s.me}
          s={s}
          t={t}
          view={t.nightMarket}
          locked={locked}
          move={move}
          board={board}
          finish={nightFinish}
        />
      </Suspense>
    );
  }
  if (t.journeyCity) {
    return (
      <Suspense fallback={<p role="status">도시를 펼치고 있어요…</p>}>
        <JourneyCitySession
          key={s.code + ":" + (s.boardVersion ?? 0) + ":" + s.me}
          s={s}
          t={t}
          view={t.journeyCity}
          locked={locked}
          silent={!!s.silent}
          move={move}
          board={board}
          finish={journeyFinish}
        />
      </Suspense>
    );
  }
  const props = { t, s, cue };
  const actions = { move, locked };
  const cardMode = cardTables.has(s.game);
  const refreshed = s.game !== "one" && s.game !== "yacht";
  const inlineIdentity = s.game === "liar" || s.game === "domino";
  const playerMark = <div className={"selfTag scenePlayer " + (mine ? "selfActive" : "")} aria-current={mine ? "step" : undefined}>
    <PlayerIdentity s={s} t={t} seat={s.me} self />
  </div>;
  const selfSeat = (
    <div className={"selfSeat " + (mine ? "selfActive" : "")}>
      {!inlineIdentity && <div className="selfTag" aria-current={mine ? "step" : undefined}>
        {refreshed ? <PlayerIdentity s={s} t={t} seat={s.me} self /> : <>
        <SeatAvatar avatar={s.players[s.me].avatar} playSeat={s.me} />
        <strong>
          <span
            className={s.game === "one" ? "oneSelfName" : "playSelfName"}
            title={s.players[s.me].name}
          >
            {s.players[s.me].name}
          </span>
          <i className="mySeatLabel">나</i>
        </strong>
        <small>{t.stats[s.me].value}</small>
        </>}
      </div>}
      {t.receipt && (
        <p className="privateReceipt" role="status">
          {t.receipt}
        </p>
      )}
      {t.shedding?.eliminated?.includes(s.me) ? (
        <p className="oneBustNotice" role="status"><strong>{t.shedding.handLimit}장 · 탈락</strong><span>남은 친구들의 경기를 관전하고 있어요.</span></p>
      ) : s.game === "oldmaid" && t.hand ? (
        <Suspense fallback={<p role="status">내 패를 펼치고 있어요…</p>}>
          <MaidOwnHand key={s.boardVersion + ":" + s.me} hand={t.hand}
            maid={t.maid} hints={s.cardHints !== false} hintSwitch={hintSwitch} ownReady={t.maid?.ready[s.me] ?? false} arrangeKey={t.maid?.arrangeKey} offered={t.maid?.phase === "draw" && t.maid?.target === s.me}
            locked={locked} move={move} player={s.players[t.turn]?.name}
            cue={cue?.actor === s.me || cue?.kind === "deal" ? cue : undefined} />
        </Suspense>
      ) : t.hand && (
        <Cards
          hand={t.hand}
          compactMeta={
            s.game === "one" || t.stats[s.me].value === t.hand.length + "장"
          }
          moves={t.moves}
          move={move}
          locked={locked}
          stud={s.game === "stud"}
          studPreview={studPreview}
          studAssist={t.stud ? studAssist : undefined}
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
        {t.market && (
          <Suspense fallback={<p role="status">골목을 펼치는 중…</p>}>
            <MarketBoard {...props} {...actions} />
          </Suspense>
        )}
        {classic && !t.market && (
          <Suspense fallback={<p role="status">게임판을 불러오고 있어요…</p>}>
            <ClassicBoards
              key={
                s.game === "yut" || s.game === "oldmaid"
                  ? s.game + ":" + s.boardVersion + ":" + s.me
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
        {t.journey && (
          <Suspense fallback={<p role="status">여정 지도를 펼치고 있어요…</p>}>
            <JourneyBoard {...props} {...actions} />
          </Suspense>
        )}
        {t.chain && <DominoScene key={s.rev} {...props} {...actions} identity={playerMark} />}
        {t.yacht && <YachtScene {...props} {...actions} />}
        {s.game === "liar" && <LiarScene {...props} identity={playerMark} />}
        {t.shedding && (
          <ShedScene
            {...props}
            {...actions}
            stockAction={stockAction}
            suitChoice={
              mine &&
              !!suitMoves.length && (
                <SuitPicker moves={suitMoves} locked={locked} move={move} />
              )
            }
            capture={(node) => motion.capture(node, s.rev, "draw")}
          />
        )}
        {t.blackjack && <BlackjackScene {...props} />}
        {t.heartTrick && <HeartScene {...props} />}
        {t.lanes && <SevenScene {...props} />}
        {t.stud && <StudScene {...props} move={move} locked={locked} />}
        {!cardMode && (!inlineIdentity || t.receipt) && selfSeat}
      </div>
    </>
  );
  return (
    <section
      className={"play " + (t.sheet ? "yacht" : "") + (refreshed ? " seatEdition" : "")}
      data-game={s.game}
      data-card-table={cardMode || undefined}
      data-layout={boardTable ? "board" : "table"}
      data-finished={inactive}
      data-local-turn={mine}
    >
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
              {!t.market && <strong>{t.headline}</strong>}
              {t.note && (t.market || t.note !== t.headline) && (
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
          !t.journey &&
          mine &&
          (cardMode ? simple.length > 0 : !classic || simple.length > 0) && (
            <div className="dock">
              <fieldset className="buttons" disabled={locked}>
                {!!bids.length && <Bid key={s.rev} moves={bids} move={move} />}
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
        <YachtScorebook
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
