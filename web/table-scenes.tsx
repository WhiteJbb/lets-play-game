import { ChessTime } from "./chess-controls.tsx";
import type { ReactNode } from "react";
import { ArrowDown, ArrowLeftRight, RotateCcw, RotateCw } from "lucide-react";
import { renjuFoulNames } from "../shared/renju.ts";
import { cardName, ranks, suits } from "../shared/games.ts";
import type { Id, Move, Snapshot, Table, Tile } from "../shared/games.ts";
import { Pips } from "./art.tsx";
import { MaterialBone } from "./tabletop-props.tsx";
import { Card } from "./cards-art.tsx";
import { DiceCourt, DiceFace } from "./dice-court.tsx";
import { YachtTray } from "./yacht-tray.tsx";
import { MovingPiece, MotionCard } from "./table-motion.tsx";
import type { ActiveCue } from "./cues.ts";
import type { LiveSnapshot } from "./session.ts";
import "./physical-boards.css";
import "./handcrafted-tables.css";
import "./classic-readability.css";
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { suitNames } from "./suit-picker.tsx";

import { StudHandResult } from "./stud-hand-result.tsx";
import { StudChips } from "./stud-chips.tsx";

export const tableLabels: Record<Id, string> = {
  journey: "열 해의 여행 지도",
  yacht: "굴림과 점수 기록",
  one: "무늬 맞추기 · 순서와 공격",
  stud: "공개 패와 모인 칩",
  blackjack: "목표 21",
  liar: "컵 아래 숨은 주사위",
  gomoku: "흑과 백, 다섯 돌 잇기",
  hearts: "트릭과 벌점",
  sevens: "무늬별 숫자 줄",
  eights: "8로 무늬 바꾸기",
  domino: "양끝의 눈 맞추기",
  yut: "윷가락과 말판",
  "world-trip": "골목 상권",
  oldmaid: "짝을 찾는 카드 테이블",
  chess: "백과 흑의 대국",
  janggi: "초와 한의 대국",
};

export const resultLabels: Record<Id, string> = {
  journey: "열 해의 최종 기록",
  yacht: "최종 점수",
  one: "남은 카드",
  stud: "참가자",
  blackjack: "최종 점수",
  liar: "남은 주사위",
  gomoku: "참가자",
  hearts: "최종 벌점",
  sevens: "남은 카드",
  eights: "남은 카드",
  domino: "남은 눈",
  yut: "참가자",
  "world-trip": "최종 자산",
  oldmaid: "남은 카드",
  chess: "참가자",
  janggi: "참가자",
};

const motion = (cue: ActiveCue | undefined, kind: ActiveCue["kind"]) =>
  cue?.kind === kind ? cue.id : "still";
type Props = { t: Table; s: Snapshot; cue?: ActiveCue };
type Actions = { move: (key: string) => void; locked: boolean };

export function ScenePlaque({ children }: { children: ReactNode }) {
  return <div className="scenePlaque">{children}</div>;
}

function TurnPegs({ count }: { count: number }) {
  return (
    <div className="turnPegs" aria-label={3 - count + "회 남음"}>
      {[0, 1, 2].map((i) => (
        <span key={i} data-used={i < count} aria-hidden="true">
          {i + 1}
        </span>
      ))}
    </div>
  );
}

export function YachtScene({
  t,
  s,
  cue,
  move,
  locked,
}: Props & Actions & { s: LiveSnapshot }) {
  const yacht = t.yacht!;
  const mine = t.turn === s.me && !t.result;
  const dice = t.dice?.length ? t.dice : [0, 0, 0, 0, 0];
  const roll = t.moves.some((m) => m.key === "roll");
  return (
    <div className="yachtStation" aria-label="주사위 굴림 트레이">
      <div className="yachtBrass">
        <strong>굴림판</strong>
        {!t.result && <TurnPegs count={yacht.rolls} />}
      </div>
      <YachtTray
        dice={dice}
        table={t}
        cue={cue}
        // A keep and its motion token must commit together. The global cue
        // is emitted one effect later and would let Three paint the destination early.
        shift={!s.silent && t.cue.kind === "keep" ? s.rev : undefined}
        locked={locked}
        move={move}
      />
      {!t.result && mine && (
        <p className="yachtHint">
          {!t.dice?.length
            ? "주사위 다섯 개를 굴려요."
            : roll
              ? "남길 주사위를 누르면 킵돼요. 다시 누르면 풀려요."
              : "이제 점수판에서 기록할 조합을 골라요."}
        </p>
      )}
    </div>
  );
}

export function Cup({
  count,
  mini = false,
}: {
  count: number;
  mini?: boolean;
}) {
  return (
    <span
      className={"leatherCup" + (mini ? " leatherMini" : "")}
      role="img"
      aria-label={count + "개 비공개 주사위"}
    >
      <span className="cupPhoto" aria-hidden="true" />
      <b aria-hidden="true">{count}</b>
    </span>
  );
}

export function LiarScene({ t, s, cue, identity }: Props & { identity?: ReactNode }) {
  const bid = t.liarBid;
  const revealed = t.stats.some((p) => p.dice);
  const tally = t.liarReveal;
  return (
    <section
      className="liarScene"
      aria-label="선언과 내 주사위"
      data-reveal={revealed}
    >
      <div
        className="bidSlate"
        key={revealed ? motion(cue, "reveal") : bid ? cue?.id : "none"}
      >
        <div>
          <span>
            {revealed
              ? "도전 결과"
              : bid
                ? `${s.players[bid.by].name} 님의 선언`
                : "첫 선언"}
          </span>
          {bid ? (
            <strong>
              <Pips num={bid.face} />{" "}
              <span className="bidSpoken">
                {bid.face}
                {[1, 3, 6].includes(bid.face) ? "이" : "가"} {bid.qty}개 이상
              </span>
            </strong>
          ) : (
            <strong>
              {revealed
                ? "컵을 모두 열었어요"
                : s.me === t.turn
                  ? "눈과 개수를 골라 선언하세요"
                  : "아직 선언이 없어요"}
            </strong>
          )}
        </div>
        {!tally && (
          <small className="diceTotal">
            <b>{t.count}</b> 전체 주사위
          </small>
        )}
      </div>
      {revealed ? (
        <div className="liarEvidence">
          {identity}
          {tally && (
            <div
              className="liarTally"
              aria-label={`${tally.face} 눈, 선언 ${tally.qty}개, 실제 ${tally.actual}개`}
            >
              <span className="liarCalledFace">
                <Pips num={tally.face} />
              </span>
              <span>
                <small>선언</small>
                <strong>{tally.qty}개</strong>
              </span>
              <span aria-hidden="true">↔</span>
              <span>
                <small>실제</small>
                <strong>{tally.actual}개</strong>
              </span>
              <b>
                {tally.actual >= tally.qty
                  ? "선언이 맞았어요"
                  : "선언보다 적어요"}
              </b>
            </div>
          )}
          <div className="reveals" key={motion(cue, "reveal")}>
            {t.stats.map((p, i) => (
              <div
                key={i}
                className="liarEvidenceRow"
                data-lost={tally?.loser === i}
                style={{ "--row": i } as import("react").CSSProperties}
              >
                <strong>
                  {p.name}
                  {i === s.me && " (나)"}
                  {tally?.loser === i && <small>주사위 1개를 잃었어요</small>}
                </strong>
                <span>
                  {p.dice?.map((n, j) => (
                    <span
                      key={j}
                      role="img"
                      data-matches={n === tally?.face}
                      aria-label={n + " 눈"}
                    >
                      <Pips num={n} />
                    </span>
                  ))}
                  {!p.dice?.length && <small>남은 주사위가 없어요</small>}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="liarMyCup">
          <div className="liarCoaster" aria-hidden="true">
            <Cup count={t.dice?.length ?? 0} />
          </div>
          <div className="liarCupOpen">
            {identity || <strong>내 주사위</strong>}
            {!!t.dice?.length && <small>나만 볼 수 있어요</small>}
            <DiceCourt
              className="liarDice"
              values={t.dice ?? []}
              roll={cue?.kind === "roll" ? cue.id : undefined}
            >
              {t.dice?.map((n, i) => (
                <span
                  className="liarSingleDie"
                  key={i}
                  role="img"
                  aria-label={n + " 눈"}
                >
                  <DiceFace value={n} ordinal={i} />
                </span>
              ))}
              {!t.dice?.length && <small>이번 판에서 탈락했어요.</small>}
            </DiceCourt>
          </div>
        </div>
      )}
    </section>
  );
}

export function ShedScene({
  t,
  s,
  cue,
  stockAction,
  suitChoice,
  locked,
  move,
  capture,
}: Props &
  Actions & {
    stockAction?: Move;
    suitChoice?: ReactNode;
    capture: (node: HTMLElement) => void;
  }) {
  const row = t.shedding!;
  const eights = s.game === "eights";
  const top = t.center?.[0];
  return (
    <section
      className={
        "tableCards shedScene " + (eights ? "switchEight" : "oneCircle")
      }
      aria-label={eights ? "카드 더미와 현재 무늬" : "카드 더미와 공격"}
    >
      {!eights && !t.result && !!row.calls?.length && (
        <div className="oneCallRace" aria-label="원카드 선언">
          {row.calls.map(({ target, key }) => (
            <div className="oneCallOffer" key={key}>
              <span>
                <strong>
                  {target === s.me ? "내 카드" : s.players[target].name}
                </strong>{" "}
                한 장!
              </span>
              <button
                disabled={locked || !t.moves.some((m) => m.key === key)}
                onClick={() => move(key)}
                aria-label={
                  target === s.me
                    ? "원카드 선언하기"
                    : `${s.players[target].name} 원카드 잡기`
                }
              >
                원카드
                <span>
                  {target === s.me
                    ? "먼저 외치면 세이프"
                    : "먼저 누르면 상대 +1"}
                </span>
              </button>
            </div>
          ))}
        </div>
      )}
      {!eights && row.callResult && (
        <p className="oneCallReceipt" role="status" key={row.callResult.index}>
          {row.callResult.actor === row.callResult.target
            ? `${s.players[row.callResult.target].name} · 원카드! 세이프`
            : `${s.players[row.callResult.actor].name} 원카드! · ${s.players[row.callResult.target].name} ${row.callResult.drawn ? "+1장" : "더미 없음 · 벌칙 면제"}`}
        </p>
      )}
      <div className="center shedStations">
        <div className="deck stationsPocket">
          <small>카드 더미</small>
          {stockAction && stockAction.label !== "패스" ? (
            <button
              className="cardStockAction stackedDeck"
              data-empty={!t.count}
              data-motion-anchor="deck"
              disabled={locked}
              aria-label={stockAction.label}
              onClick={(event) => {
                capture(event.currentTarget);
                move(stockAction.key);
              }}
            >
              <Card c={-1} />
            </button>
          ) : (
            <span
              className="stackedDeck"
              data-empty={!t.count}
              data-motion-anchor="deck"
            >
              {t.count ? <Card c={-1} /> : <span aria-hidden="true">–</span>}
            </span>
          )}
          <small>
            {stockAction && stockAction.label !== "패스"
              ? stockAction.label
              : t.count
                ? t.count + "장 남음"
                : "남은 카드 없음"}
          </small>
        </div>
        <div className="stationsPocket stationsDiscard">
          <small>마지막으로 낸 카드</small>
          <div className="discardPad">
            {top !== undefined && (
              <MotionCard
                value={top}
                kind={cue?.kind === "play" ? "play" : undefined}
                key={top}
              />
            )}
          </div>
        </div>
        {!eights && (
          <div className="circulation">
            {row.reversed ? (
              <RotateCcw size={25} aria-hidden="true" />
            ) : (
              <RotateCw size={25} aria-hidden="true" />
            )}
            <strong>{row.reversed ? "역방향" : "정방향"}</strong>
            {row.attack > 0 && (
              <b className="attackBaton" role="status">
                +{row.attack}
                <span> 공격</span>
              </b>
            )}
          </div>
        )}
      </div>
      {suitChoice ? (
        <div className="suitAtDiscard">{suitChoice}</div>
      ) : (
        <div className="suitRouting">
          {!eights && !row.choosing && (
            <div aria-hidden="true">
              <span data-on="true" data-suit={row.suit}>
                {suits[row.suit]}
              </span>
            </div>
          )}
          <strong>
            {row.choosing
              ? `${s.players[t.turn].name} 님이 다음 무늬를 고르고 있어요.`
              : "현재 무늬 · " + suitNames[row.suit]}
          </strong>
          {eights && !row.choosing && (
            <div aria-hidden="true">
              {suits.map((symbol, i) => (
                <span key={symbol} data-on={i === row.suit} data-suit={i}>
                  {symbol}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function BlackjackScene({ t, s }: Props) {
  const round = t.blackjack!;
  const mine = round.states[s.me];
  return (
    <section
      className="tableCards blackjackScene"
      aria-label="블랙잭 점수"
      data-bust={mine === "bust"}
    >
      <div className="blackjackSeal" aria-hidden="true">
        <span>목표</span>
        <strong>21</strong>
      </div>
      <p className="blackjackScore">
        <span>{round.revealed ? "내 최종 점수" : "내 점수"}</span>
        <strong>
          {round.score}
          <small>점</small>
        </strong>
      </p>
    </section>
  );
}

export function HeartScene({ t, s, cue }: Props) {
  const trick = t.heartTrick!;
  const round = String(trick.round).padStart(2, "0");
  const laid = trick.seats.length;
  return (
    <section className="tableCards heartScene" aria-label="이번 트릭">
      <div className="trickTitle">
        <span>
          이번 트릭 <b>{round}</b> / 13
        </span>
        <strong>
          <i aria-hidden="true">♥</i> {trick.open ? "하트 열림" : "하트 잠금"}
        </strong>
        <small>{laid}/4장</small>
      </div>
      <div className="center trickWells">
        <span className="trickSeal" aria-hidden="true">
          ♥
        </span>
        {s.players.map((p, i) => {
          const slot = (i + 4 - s.me) % 4;
          const cardIndex = trick.seats.indexOf(i);
          const card = t.center?.[cardIndex];
          const gained = trick.collector === i;
          return (
            <div
              className="trickWell"
              key={i}
              data-slot={slot}
              data-gained={gained}
            >
              <div className="wellCard">
                {card === undefined ? (
                  <span aria-hidden="true">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                ) : (
                  <MotionCard
                    value={card}
                    kind={
                      cue?.kind === "play" &&
                      cardIndex === trick.seats.length - 1
                        ? "play"
                        : undefined
                    }
                    key={card}
                  />
                )}
              </div>
              <strong>
                {p.name}
                {i === s.me && " · 나"}
              </strong>
              {gained && <small>가져갔어요</small>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function SevenScene({ t, cue }: Props) {
  return (
    <section className="sevenScene" aria-label="무늬별 카드 레일">
      <ScenePlaque>
        <ArrowLeftRight size={18} aria-hidden="true" />
        <strong>7부터 양쪽으로 이어 놓기</strong>
        <small>
          {t.lanes!.reduce((sum, lane) => sum + lane.length, 0)}/52장
        </small>
      </ScenePlaque>
      <div className="lanes">
        {t.lanes!.map((lane, i) => (
          <div key={i}>
            <b aria-label={suits[i] + " 줄"}>{suits[i]}</b>
            {ranks.map((r, j) => {
              const id = i * 13 + j;
              const laid = lane.includes(id);
              return (
                <span
                  key={r}
                  className={laid ? "laid" : ""}
                  data-anchor={j === 6}
                  data-suit={i}
                  aria-label={cardName(id) + (laid ? " 놓임" : " 비어 있음")}
                >
                  {laid ? (
                    <>
                      <MotionCard
                        value={id}
                        kind={cue?.laid === id ? "play" : undefined}
                      />
                      <i aria-hidden="true" className="laneIndex">
                        {r}
                        <span>{suits[i]}</span>
                      </i>
                    </>
                  ) : (
                    r
                  )}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

export function StudScene({ t, s, cue, move, locked }: Props & Actions) {
  const { street, pot } = t.stud!;
  if (t.stud?.between)
    return (
      <section className="studScene studBetween" aria-label="핸드 정산">
        <StudHandResult
          key={t.stud.handNumber}
          s={s}
          t={t}
          move={move}
          locked={locked}
        />
      </section>
    );
  return (
    <section className="studScene" aria-label="모인 칩과 진행 순서">
      <div className="studHalo" aria-hidden="true" />
      <div className="studTray">
        <StudChips pot={pot} cue={cue} finished={!!t.result} revision={s.rev} />
        <div className="studLedger">
          <span>
            {t.result
              ? "게임 종료"
              : `핸드 ${t.stud?.handNumber ?? 1} · 앤티 ${t.stud?.ante ?? 1}`}
          </span>
          {!t.result && (
            <strong>
              {pot}
              <small>칩</small>
            </strong>
          )}
        </div>
      </div>
      <div className="streetTrack" aria-label={street + "번째 카드"}>
        {[3, 4, 5, 6, 7].map((n) => (
          <span
            key={n}
            data-passed={n <= street}
            aria-current={n === street ? "step" : undefined}
          >
            {n}
          </span>
        ))}
      </div>
      <div className="studKey">
        <span>
          비공개 <b>1 · 2 · 7</b>
        </span>
        <span>
          공개 <b>3 · 4 · 5 · 6</b>
        </span>
      </div>
    </section>
  );
}

const gridSteps: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export function GomokuScene({ t, s, cue, move, locked }: Props & Actions) {
  const grid = t.grid!;
  const forbidden = t.forbidden ?? {};
  const [hoverPoint, inspectPoint] = useState<number>();
  const moves = grid.filter(Boolean).length;
  const mine = t.turn === s.me && !t.result;
  const run = t.winningLine;
  const [cursor, focusAt] = useState(112);
  const [precise, setPrecise] = useState(false);
  const [preview, aimAt] = useState<number>();
  const aim =
    mine &&
    !locked &&
    preview !== undefined &&
    !grid[preview] &&
    !forbidden[preview]
      ? preview
      : undefined;
  const coord = (i: number) => `${(i % 15) + 1}열 ${Math.floor(i / 15) + 1}행`;
  const inspected = hoverPoint ?? cursor;
  const foul = forbidden[inspected];
  const tabIndex =
    mine && !locked ? (grid[cursor] === 0 ? cursor : grid.indexOf(0)) : -1;
  function navigate(event: KeyboardEvent<HTMLButtonElement>, i: number) {
    const step = gridSteps[event.key];
    if (!step) return;
    event.preventDefault();
    let x = i % 15,
      y = Math.floor(i / 15);
    for (let n = 0; n < 14; n++) {
      x += step[0];
      y += step[1];
      if (x < 0 || x >= 15 || y < 0 || y >= 15) break;
      const index = y * 15 + x;
      if (grid[index] === 0) {
        event.currentTarget.parentElement
          ?.querySelector<HTMLButtonElement>(`button[data-point="${index}"]`)
          ?.focus();
        break;
      }
    }
  }
  return (
    <section className="gomokuScene" aria-label="오목판">
      <div className="gomokuKey" data-timed={t.gomokuControl?.preset !== "unlimited" && !!t.gomokuControl}>
        <div className="gomokuClockPlayer">
          <span><i className="dark" aria-hidden="true" /> {s.players[0].name}</span>
          {t.gomokuControl && <ChessTime control={t.gomokuControl} side={0} colorLabel="흑" />}
        </div>
        <strong>
          {run
            ? `돌 ${run.length}개를 이었어요`
            : t.result
              ? `${moves}수 · 대국 끝`
              : moves
                ? `${moves + 1}번째 수`
                : "첫 수"}
        </strong>
        <div className="gomokuClockPlayer">
          <span><i className="white" aria-hidden="true" /> {s.players[1].name}</span>
          {t.gomokuControl && <ChessTime control={t.gomokuControl} side={1} colorLabel="백" />}
        </div>
      </div>
      <div
        className="grid woodGrid"
        data-stone={mine ? (t.turn === 0 ? "black" : "white") : undefined}
        data-line={!!run || undefined}
        data-aim={aim !== undefined || undefined}
        role="group"
        aria-label="돌을 둘 위치 · 방향키로 이동"
      >
        <svg
          className="woodLines"
          viewBox="0 0 15 15"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d={Array.from({ length: 15 }, (_, i) => {
              const n = i + 0.5;
              return `M.5,${n}h14M${n},.5v14`;
            }).join(" ")}
            vectorEffect="non-scaling-stroke"
          />
          {aim !== undefined && (
            <path
              className="aimRails"
              vectorEffect="non-scaling-stroke"
              d={`M.5,${Math.floor(aim / 15) + 0.5}h14M${(aim % 15) + 0.5},.5v14`}
            />
          )}
          {run && (
            <polyline
              className="winningRail"
              points={run
                .map((i) => `${(i % 15) + 0.5},${Math.floor(i / 15) + 0.5}`)
                .join(" ")}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {grid.map((n, i) => {
          const column = i % 15;
          const row = Math.floor(i / 15);
          const stone = n === 1 ? "흑돌" : "백돌";
          return (
            <button
              aria-label={
                coord(i) +
                (n
                  ? " · " + stone
                  : forbidden[i]
                    ? ` · ${renjuFoulNames[forbidden[i]]} 금수`
                    : "")
              }
              aria-disabled={forbidden[i] ? true : undefined}
              title={
                forbidden[i]
                  ? `${renjuFoulNames[forbidden[i]]} · 흑돌은 여기에 둘 수 없어요`
                  : undefined
              }
              key={i}
              data-star={
                i === 112 ||
                ((column === 3 || column === 11) && (row === 3 || row === 11))
              }
              data-hit={t.last === i}
              data-preview={aim === i || undefined}
              data-winning={run?.includes(i) || undefined}
              data-forbidden={forbidden[i]}
              data-point={i}
              tabIndex={i === tabIndex ? 0 : -1}
              onFocus={() => {
                focusAt(i);
                inspectPoint(undefined);
              }}
              onPointerEnter={() => inspectPoint(i)}
              onPointerLeave={() => inspectPoint(undefined)}
              onKeyDown={(event) => navigate(event, i)}
              disabled={locked || !mine || n !== 0}
              onClick={(event) => {
                if (forbidden[i]) {
                  focusAt(i);
                  aimAt(undefined);
                  return;
                }
                if (precise && event.detail !== 0 && aim !== i) {
                  aimAt(i);
                  return;
                }
                aimAt(undefined);
                move("put:" + i);
              }}
            >
              {row === 0 && (
                <small className="stoneFile" aria-hidden="true">
                  {column + 1}
                </small>
              )}
              {column === 0 && (
                <small className="stoneRank" aria-hidden="true">
                  {row + 1}
                </small>
              )}
              {n > 0 ? (
                <MovingPiece
                  material="stone"
                  kind={
                    cue?.kind === "place" && t.last === i ? "pawn" : undefined
                  }
                >
                  <i
                    className={
                      (n === 1 ? "dark" : "white") +
                      (t.last === i ? " recent" : "")
                    }
                  />
                </MovingPiece>
              ) : forbidden[i] ? (
                <span className="renjuMark" aria-hidden="true">
                  ×
                </span>
              ) : aim === i ? (
                <i className="stonePreview" aria-hidden="true" />
              ) : null}
            </button>
          );
        })}
      </div>
      <div className="gomokuFoot">
        <span className="renjuLegend">
          렌주 · 흑 금수 <b>×</b>
        </span>
        <span className="renjuStatus" aria-live="polite">
          {foul
            ? `${coord(inspected)} · ${renjuFoulNames[foul]} 금수예요`
            : aim !== undefined
              ? `${coord(aim)} · 한 번 더 누르면 둬요`
              : t.last !== undefined
                ? `마지막 돌 · ${coord(t.last)}`
                : "교차점에 돌을 놓으세요"}
        </span>
        {!t.result && (
          <button
            type="button"
            aria-pressed={precise}
            onClick={() => {
              aimAt(undefined);
              setPrecise((on) => !on);
            }}
          >
            두 번 눌러 두기
          </button>
        )}
      </div>
    </section>
  );
}

export function DominoScene({ t, cue, move, locked, identity }: Props & Actions & { identity?: ReactNode }) {
  const [selected, select] = useState<number>();
  const chain = t.chain!;
  const possible = t.moves.filter((m) => m.key.startsWith("tile:"));
  const choices = (i?: number) =>
    possible.filter((m) => m.key.startsWith("tile:" + i + ":"));
  const pickEnd = choices(selected);
  const track = useRef<HTMLDivElement>(null);
  const lastEnd = t.cue.kind === "place" ? t.cue.side : undefined;
  useLayoutEffect(() => {
    const rail = track.current;
    if (!rail || !lastEnd) return;
    const focusEnd = () => {
      rail.scrollLeft = lastEnd === "left" ? 0 : rail.scrollWidth;
    };
    focusEnd();
    const frame = requestAnimationFrame(focusEnd);
    return () => cancelAnimationFrame(frame);
  }, [lastEnd, chain.length]);
  function end(side: "left" | "right", value: number | undefined) {
    const m = pickEnd.find((x) => x.key.endsWith(":" + side));
    const name = side === "left" ? "왼쪽" : "오른쪽";
    const face = (
      <>
        <Pips num={value ?? 0} />
        <b>{value ?? "–"}</b>
      </>
    );
    const tile = selected !== undefined ? t.tiles?.[selected] : undefined;
    const preview: Tile | undefined =
      tile &&
      (side === "left"
        ? tile[1] === value
          ? tile
          : [tile[1], tile[0]]
        : tile[0] === value
          ? tile
          : [tile[1], tile[0]]);
    return m ? (
      <button
        type="button"
        className="dominoConnect"
        aria-label={m.label}
        disabled={locked}
        onClick={() => move(m.key)}
      >
        <span>{name} 끝에 붙이기</span>
        {preview && (
          <span className="dominoGhost" aria-hidden="true">
            <MaterialBone tile={preview} />
          </span>
        )}
      </button>
    ) : (
      <div>
        <small>{name}</small>
        {face}
      </div>
    );
  }
  return (
    <section className="dominoScene" aria-label="도미노 연결대">
      <div
        className={"dominoEnds" + (pickEnd.length ? " endChoices" : "")}
        aria-label="양쪽 끝"
      >
        {end("left", chain[0]?.[0])}
        <strong>
          {pickEnd.length
            ? "고른 패를 붙일 쪽을 선택하세요"
            : chain.length
              ? `놓인 패 ${chain.length}개`
              : "아무 패로 시작할 수 있어요"}
        </strong>
        {end("right", chain.at(-1)?.[1])}
      </div>
      <div
        className="chain dominoTrack"
        ref={track}
        tabIndex={chain.length >= 5 ? 0 : undefined}
        aria-label="이어 놓은 패 · 가로로 볼 수 있어요"
      >
        {chain.length ? (
          chain.map((tile, i) => (
            <div
              className="dominoJoint"
              key={i}
              data-motion-square={"domino" + i}
              role="img"
              aria-label={tile.join(" · ")}
            >
              <MovingPiece
                kind={
                  cue?.kind === "place" &&
                  (cue.side === "left" ? i === 0 : i === chain.length - 1)
                    ? "pawn"
                    : undefined
                }
                material="tile"
                from="dominoHand"
                to={"domino" + i}
              >
                <MaterialBone tile={tile} />
              </MovingPiece>
            </div>
          ))
        ) : (
          <span className="dominoEmpty" aria-hidden="true">
            <MaterialBone tile={[0, 0]} />
            <ArrowDown size={16} />
          </span>
        )}
      </div>
      <div className="boneRail" data-motion-square="dominoHand">
        <div className="dominoRackHeader">
          {identity || <strong>내 패 {t.tiles?.length ?? 0}개</strong>}
          <span className="dominoStock">
            <i aria-hidden="true" /> 더미 {t.count}개
          </span>
        </div>
        <div className="bones">
          {t.tiles?.map((tile, i) => {
            const m = choices(i);
            return (
              <button
                key={i}
                aria-label={tile.join(" · ") + " 도미노 패"}
                aria-pressed={selected === i}
                disabled={locked || !m.length}
                className={selected === i ? "picked" : ""}
                onClick={() =>
                  m.length === 1
                    ? move(m[0].key)
                    : select(selected === i ? undefined : i)
                }
              >
                <MaterialBone tile={tile} />
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
