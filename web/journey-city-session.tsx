import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import {
  Archive,
  ArrowRight,
  Camera,
  CircleDot,
  Compass,
  Flag,
  Focus,
  Map as MapIcon,
  Route,
  Wallet,
} from "lucide-react";
import type { Snapshot, Table } from "../shared/games.ts";
import {
  JOURNEY_CELLS,
  JOURNEY_FORKS,
  JOURNEY_START,
  type JourneyCityCard,
  type JourneyCityView,
  type JourneyLane,
  type JourneyPending,
} from "../shared/journey-city.ts";
import { JOURNEY_SEAT_COLORS } from "../shared/journey-city-spatial.ts";
import { JourneyCity } from "./journey-city.tsx";
import { JourneyVault } from "./journey-vault.tsx";
import "./journey-city-session.css";

export type JourneyFinishActions = {
  next?: () => void;
  nextDisabled: boolean;
  back?: () => void;
};
type VaultMode = "cards" | "settlement" | "passengers";
type Camera = { mode: "overview" | "turn"; seat?: number; node?: string };
type Choice = JourneyPending["options"][number];
const follow: Camera = { mode: "turn" };
const reelDuration = 360;
const currency = new Intl.NumberFormat("ko-KR");
const cash = (value: number) => currency.format(value) + "만";
const signedCash = (value: number) => (value > 0 ? "+" : "") + cash(value);
function cellName(id: string) {
  const node = JOURNEY_CELLS[id];
  return node
    ? node.id === JOURNEY_START
      ? node.label
      : node.label + " · " + node.id
    : "위치 미표시";
}
const branchOf = (key: string): JourneyLane | undefined =>
  key === "journeyPath:A" ? "A" : key === "journeyPath:B" ? "B" : undefined;
const wheelDigits = Array.from({ length: 10 }, (_, i) => i + 1);

function Wheel({ value, spinning }: { value?: number; spinning?: boolean }) {
  return (
    <i
      className="journeyWheel"
      data-spinning={spinning || undefined}
      aria-hidden="true"
      style={
        {
          "--wheel-end": 720 - ((value ?? 1) - 1) * 36 + "deg",
        } as CSSProperties
      }
    >
      <i className="journeyWheelRotor">
        {wheelDigits.map((digit) => (
          <span
            key={digit}
            style={
              { "--wheel-slot": (digit - 1) * 36 + "deg" } as CSSProperties
            }
          >
            <b>{digit}</b>
          </span>
        ))}
      </i>
      <i className="journeyWheelPin" />
    </i>
  );
}

function useConfirmedIllustrations(
  s: Snapshot,
  view: JourneyCityView,
  silent: boolean,
) {
  const priorTravel = useRef(view.movement?.id);
  const priorCards = useRef(new Set(view.cards.map((c) => c.id)));
  const [motion, setMotion] = useState<number>();
  const [reveal, setReveal] = useState<{
    card: JourneyCityCard;
    wait: number;
  }>();
  const movement = view.movement;
  useEffect(() => {
    const hasNewTravel =
      movement !== undefined && movement.id !== priorTravel.current;
    priorTravel.current = movement?.id;
    const freshCards = view.cards.filter((c) => !priorCards.current.has(c.id));
    priorCards.current = new Set(view.cards.map((c) => c.id));
    if (silent) {
      setMotion(undefined);
      setReveal(undefined);
      return;
    }

    const minimal = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (hasNewTravel && movement && !minimal) setMotion(movement.id);
    if (freshCards.length) {
      const wait =
        hasNewTravel && movement && !minimal
          ? Math.min(1510, 465 + movement.path.length * 90)
          : 0;
      setReveal({ card: freshCards.at(-1)!, wait });
    }
  }, [movement, s.rev, silent, view.cards]);
  useEffect(() => {
    if (motion === undefined) return;
    const timer = window.setTimeout(
      () => setMotion(undefined),
      reelDuration + 60,
    );
    return () => window.clearTimeout(timer);
  }, [motion]);
  useEffect(() => {
    if (!reveal) return;
    const timer = window.setTimeout(
      () => setReveal(undefined),
      reveal.wait + 1350,
    );
    return () => window.clearTimeout(timer);
  }, [reveal]);
  return { motion, reveal };
}

export default function JourneyCitySession({
  s,
  t,
  view,
  locked,
  silent,
  move,
  board,
  finish,
}: {
  s: Snapshot;
  t: Table;
  view: JourneyCityView;
  locked: boolean;
  silent: boolean;
  move: (key: string) => void;
  board: string;
  finish?: JourneyFinishActions;
}) {
  const [camera, setCamera] = useState<Camera>(follow);
  const [hover, setHover] = useState<JourneyLane>();
  const [vault, setVault] = useState<VaultMode>();
  const [passengerSeat, setPassengerSeat] = useState(s.me);
  const [initialCard, setInitialCard] = useState<string>();
  const [rankSeat, setRankSeat] = useState(s.me);
  const [capture, setCapture] =
    useState<(seat: number) => Promise<string | undefined>>();
  const [portraits, setPortraits] = useState<Record<string, string | null>>({});
  const photoJobs = useRef(new Map<string, Promise<string | undefined>>());
  const [movesFast, setMovesFast] = useState(false);
  const actionRail = useRef<HTMLElement>(null);
  const chooseFocus = useRef<number | undefined>(undefined);
  const lastSent = useRef<number | undefined>(undefined);
  const resultShown = useRef(false);
  const labelId = useId();
  const commandId = useId();
  const accepted = useConfirmedIllustrations(s, view, silent || movesFast);
  const allDone = Boolean(t.result);
  const names = s.players.map((p) => p.name);
  const current = view.players.find((p) => p.seat === t.turn);
  const my = view.players.find((p) => p.seat === s.me);
  const photoSeat =
    vault === "passengers"
      ? passengerSeat
      : vault === "settlement"
        ? rankSeat
        : undefined;
  const photoCar = view.players.find((p) => p.seat === photoSeat);
  const photoKey = photoCar
    ? photoCar.seat +
      ":" +
      photoCar.carSeats +
      ":" +
      photoCar.passengers.map((p) => p.id).join("|")
    : undefined;
  const photo = photoKey ? portraits[photoKey] : undefined;
  const pending = view.pending;
  const isMyTurn = s.me === t.turn && !allDone && !my?.retired;
  const ownDecision = pending?.actor === s.me && isMyTurn ? pending : undefined;
  const legal = new Set(t.moves.map((option) => option.key));
  const optionSet = ownDecision?.options ?? [];
  const exposedCards = view.cards
    .filter((card) => card.zone === "table")
    .slice(-3);
  const cardsInHand = view.cards
    .filter((card) => card.zone === "hand")
    .slice(-3);
  const choiceIdentity = ownDecision
    ? ownDecision.kind + ":" + ownDecision.cell + ":" + ownDecision.actor
    : "";
  const fork =
    pending?.kind === "path"
      ? JOURNEY_FORKS.find((f) => f.at === pending.cell)
      : undefined;
  const routes =
    pending?.kind === "path"
      ? pending.options.flatMap((option) => {
          const branch = branchOf(option.key);
          return branch
            ? [
                {
                  key: option.key,
                  branch,
                  label: option.label,
                  detail:
                    fork &&
                    [
                      fork[branch].cells.length + 1 + "칸째 합류",
                      option.cash ? signedCash(option.cash) + " 원" : "",
                      option.detail ?? fork[branch].description,
                    ]
                      .filter(Boolean)
                      .join(" · "),
                  disabled:
                    locked ||
                    !isMyTurn ||
                    !legal.has(option.key) ||
                    !!option.blocked,
                },
              ]
            : [];
        })
      : [];
  const motion = view.movement;
  const roll = legal.has("journeyRoll");
  const extraMoves = t.moves.filter(
    (m) => !/^journey(?:Roll|Path:|Pick:|Use:)/.test(m.key),
  );
  const status = allDone
    ? "모두 은퇴했습니다"
    : isMyTurn
      ? "내 차례"
      : (names[t.turn] ?? "친구") + " 님 차례";
  const showResult = allDone || !!my?.settlement;
  const receipt = motion?.cues
    .filter((mark) => mark.kind === "salary" || mark.kind === "board")
    .at(-1);
  const spinning =
    !movesFast && accepted.motion === motion?.id && motion !== undefined;

  useEffect(() => {
    if (!locked) lastSent.current = undefined;
  }, [locked, s.rev]);
  useEffect(() => {
    setHover(undefined);
  }, [choiceIdentity, pending?.actor, pending?.cell, pending?.kind]);
  useEffect(() => {
    if (
      chooseFocus.current === undefined ||
      chooseFocus.current === s.rev ||
      locked ||
      vault
    )
      return;
    chooseFocus.current = undefined;
    if (
      document.activeElement !== document.body &&
      !actionRail.current?.contains(document.activeElement)
    )
      return;
    const first = actionRail.current?.querySelector<HTMLButtonElement>(
      "[data-journey-command]:not(:disabled)",
    );
    first?.focus({ preventScroll: true });
  }, [choiceIdentity, locked, s.rev, vault]);
  useEffect(() => {
    if (
      !allDone ||
      resultShown.current ||
      vault ||
      document.querySelector("dialog[open]")
    )
      return;
    resultShown.current = true;
    setRankSeat(s.me);
    setVault("settlement");
  }, [allDone, s.me, vault]);
  useEffect(() => {
    if (!capture || photoSeat === undefined || !photoKey || photo !== undefined)
      return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      let job = photoJobs.current.get(photoKey);
      if (!job) {
        job = new Promise<string | undefined>((resolve) => {
          const bound = window.setTimeout(() => resolve(undefined), 10000);
          void capture(photoSeat)
            .then(resolve, () => resolve(undefined))
            .finally(() => window.clearTimeout(bound));
        });
        photoJobs.current.set(photoKey, job);
      }
      void job.then((image) => {
        if (!cancelled)
          setPortraits((current) => ({
            ...current,
            [photoKey]: image ?? null,
          }));
      });
    }, 90); // paint the usable dialog before scheduling the separate photo
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [capture, photo, photoKey, photoSeat]);

  function dispatch(key: string, returnFocus = true) {
    if (locked || !isMyTurn || !legal.has(key) || lastSent.current === s.rev)
      return;
    lastSent.current = s.rev;
    if (returnFocus) chooseFocus.current = s.rev;
    move(key);
  }
  function openCards(id?: string) {
    setInitialCard(id);
    setVault("cards");
  }
  function followPlayer(seat: number) {
    setCamera({ mode: "turn", seat });
  }
  function openPassengers(seat: number) {
    setPassengerSeat(seat);
    setVault("passengers");
  }
  function moveChoiceFocus(event: KeyboardEvent<HTMLElement>) {
    const backward = event.key === "ArrowLeft" || event.key === "ArrowUp";
    const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
    if (!backward && !forward) return;
    const options = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>(
        "[data-journey-command]:not(:disabled)",
      ),
    );
    const index = options.findIndex(
      (button) => button === document.activeElement,
    );
    if (index < 0 || options.length < 2) return;
    event.preventDefault();
    options[
      (index + (backward ? -1 : 1) + options.length) % options.length
    ]?.focus();
  }

  function choiceControl(option: Choice) {
    const branch = branchOf(option.key);
    const road = branch ? fork?.[branch] : undefined;
    const disabled = locked || !legal.has(option.key) || !!option.blocked;
    return (
      <div className="journeyChoice" data-branch={branch} key={option.key}>
        <button
          type="button"
          data-journey-command
          data-journey-choice={option.key}
          data-highlight={branch !== undefined && hover === branch}
          disabled={disabled}
          onMouseEnter={() => branch && setHover(branch)}
          onMouseLeave={() => branch && setHover(undefined)}
          onFocus={() => branch && setHover(branch)}
          onBlur={() => branch && setHover(undefined)}
          onClick={() => dispatch(option.key)}
        >
          <span className="journeyChoiceTitle">
            {branch && <span className="journeyBranchMark">{branch}</span>}
            <strong>{option.label}</strong>
            {road && <small>{road.cells.length + 1}칸째 합류</small>}
          </span>
          <span className="journeyChoiceDetail">
            {ownDecision?.kind !== "home" && !!option.cash && (
              <b data-cost={option.cash < 0}>{signedCash(option.cash)} 원</b>
            )}
            {!!option.skill && !road && (
              <b>
                역량 {option.skill > 0 ? "+" : ""}
                {option.skill}
              </b>
            )}
            {!!option.memory && !road && (
              <b>
                추억 {option.memory > 0 ? "+" : ""}
                {option.memory}
              </b>
            )}
            {option.detail ??
              road?.description ??
              (disabled ? "지금은 선택할 수 없어요." : null)}
          </span>
        </button>
        {!!option.loan && (
          <details className="journeyLoan">
            <summary>대출과 상환</summary>
            <span>
              {cash(option.loan)} 원 대출 · {cash(option.repay ?? 0)} 원 상환
            </span>
          </details>
        )}
      </div>
    );
  }

  if (!my) return <p role="status">자동차와 좌석 정보를 맞추고 있어요…</p>;
  return (
    <section
      className="journeyCityTable"
      id={board}
      tabIndex={-1}
      aria-label="인생여정 도시 테이블"
      data-journey-phase={allDone ? "result" : (pending?.kind ?? "travel")}
      data-camera={camera.mode}
    >
      <div className="journeyMap" aria-labelledby={labelId}>
        <header className="journeyMapBar">
          <div className="journeyMapPosition">
            <p id={labelId} className="journeyNow" role="status">
              <span
                className="journeySeatDot"
                aria-hidden="true"
                style={{ backgroundColor: JOURNEY_SEAT_COLORS[t.turn] }}
              />
              <strong>{status}</strong>
              {current && !allDone && <span>{cellName(current.position)}</span>}
            </p>
            {motion && receipt && (
              <p className="journeyMapReceipt" aria-live="polite">
                {names[motion.actor]} ·{" "}
                {receipt.kind === "salary"
                  ? "급여 " + signedCash(receipt.amount ?? 0) + " 원"
                  : receipt.passenger?.role === "spouse"
                    ? "배우자 탑승"
                    : "아이 탑승"}
                <span>{receipt.cell}</span>
              </p>
            )}
          </div>
          <div className="journeyMapTools" role="group" aria-label="도시 보기">
            <button
              type="button"
              aria-pressed={camera.mode === "overview"}
              onClick={() => setCamera({ mode: "overview" })}
            >
              <MapIcon size={16} aria-hidden="true" /> 전체 지도
            </button>
            <button
              type="button"
              aria-pressed={camera.mode === "turn" && camera.seat === s.me}
              onClick={() => followPlayer(s.me)}
            >
              <Focus size={16} aria-hidden="true" /> 내 차
            </button>
            <button
              type="button"
              aria-label="현재 차례 따라가기"
              aria-pressed={
                camera.mode === "turn" &&
                camera.seat === undefined &&
                !camera.node
              }
              title="현재 차례 따라가기"
              onClick={() => setCamera(follow)}
            >
              <Compass size={16} aria-hidden="true" />
            </button>
          </div>
        </header>
        <div className="journeyMapViewport">
          <JourneyCity
            view={view}
            viewerSeat={s.me}
            activeSeat={t.turn}
            names={names}
            camera={camera.mode}
            focusSeat={camera.seat}
            focusNode={camera.node}
            highlight={hover}
            routeChoices={routes}
            onRoute={(key) => dispatch(key)}
            onHighlight={setHover}
            onCar={openPassengers}
            fast={movesFast}
            silent={silent}
            motionDelayMs={!silent && !movesFast ? reelDuration : 0}
            onPortraitReady={(renderPortrait) =>
              setCapture(() => renderPortrait)
            }
          />
        </div>
        {spinning && (
          <div className="journeyMotionWheel" key={motion.id}>
            <Wheel value={motion.roll} spinning />
            <span>{motion.roll}칸</span>
          </div>
        )}
        {accepted.reveal && (
          <div
            className="journeyNewCard"
            role="status"
            key={accepted.reveal.card.id}
            style={{ animationDelay: accepted.reveal.wait + "ms" }}
          >
            <span>새로 받은 카드</span>
            <strong>{accepted.reveal.card.title}</strong>
          </div>
        )}
      </div>
      <aside className="journeyPlayers" aria-label="참가자">
        <header>
          <h2>자동차</h2>
          <span>{view.players.length}대</span>
        </header>
        <ol>
          {view.players.map((p) => (
            <li
              key={p.seat}
              data-current={p.seat === t.turn && !allDone}
              data-retired={p.retired}
              style={
                {
                  "--journey-player": JOURNEY_SEAT_COLORS[p.seat],
                } as CSSProperties
              }
            >
              <button
                type="button"
                onClick={() => followPlayer(p.seat)}
                aria-current={
                  p.seat === t.turn && !allDone ? "step" : undefined
                }
                aria-label={(names[p.seat] ?? "플레이어") + " 차 보기"}
              >
                <span className="journeyCarToken" aria-hidden="true">
                  {p.seat + 1}
                </span>
                <span
                  className="journeyPlayerBody"
                  title={[
                    p.job?.title,
                    p.home?.title,
                    p.handCount ? "손패 " + p.handCount + "장" : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                >
                  <strong>
                    {names[p.seat]}
                    {p.seat === s.me && <small>나</small>}
                  </strong>
                  <span>
                    {p.retired ? "은퇴" : (p.job?.title ?? "진로 선택 전")}
                    {s.players[p.seat]?.online === false && " · 연결 끊김"}
                  </span>
                  {(p.home || (p.seat !== s.me && p.handCount > 0)) && (
                    <span className="journeyPlayerGear">
                      {p.home?.title}
                      {p.seat !== s.me && p.handCount > 0 && (
                        <span
                          className="journeyHiddenCards"
                          aria-label={"손패 " + p.handCount + "장"}
                        >
                          <i aria-hidden="true" />
                          {p.handCount}
                        </span>
                      )}
                    </span>
                  )}
                </span>
                <b>{cash(p.cash)}</b>
              </button>
            </li>
          ))}
        </ol>
        <div className="journeyPlayerFoot">
          <button
            type="button"
            aria-pressed={movesFast}
            onClick={() => setMovesFast((fast) => !fast)}
          >
            빠른 진행
          </button>
          <button type="button" onClick={() => openPassengers(s.me)}>
            <Camera size={16} aria-hidden="true" /> 탑승 기록
          </button>
        </div>
      </aside>
      <footer className="journeyActionBar">
        <div className="journeyPocket">
          <dl>
            <div>
              <dt>
                <Wallet size={13} aria-hidden="true" /> 내 현금
              </dt>
              <dd>{cash(my.cash)} 원</dd>
            </div>
            <div>
              <dt>급여</dt>
              <dd>{cash(my.salary)} 원</dd>
            </div>
            <div>
              <dt>역량</dt>
              <dd>{my.skill}</dd>
            </div>
            <div>
              <dt>추억</dt>
              <dd>{my.memory}</dd>
            </div>
          </dl>
          {(exposedCards.length > 0 || cardsInHand.length > 0) && (
            <div className="journeyCardCorners" aria-label="카드 미리보기">
              {exposedCards.map((card) => (
                <button
                  type="button"
                  key={card.id}
                  data-card-zone="table"
                  onClick={() => openCards(card.id)}
                  title={card.title}
                >
                  <span>
                    {card.kind === "job"
                      ? "직업"
                      : card.kind === "home"
                        ? "주택"
                        : "투자"}
                  </span>
                  <strong>{card.title}</strong>
                </button>
              ))}
              {cardsInHand.length > 0 && (
                <button
                  type="button"
                  data-card-zone="hand"
                  onClick={() => openCards(cardsInHand.at(-1)?.id)}
                  aria-label="손패 펼치기"
                >
                  <i aria-hidden="true" />
                  <span>손패 {my.handCount}장</span>
                </button>
              )}
            </div>
          )}
          <div className="journeyPocketTools">
            <button type="button" onClick={() => openCards()}>
              <Archive size={17} aria-hidden="true" /> 내 카드{" "}
              {view.cards.length}장
            </button>
            {showResult && (
              <button
                type="button"
                onClick={() => {
                  setRankSeat(s.me);
                  setVault("settlement");
                }}
              >
                <Flag size={15} aria-hidden="true" />{" "}
                {allDone ? "정산과 순위" : "내 은퇴 정산"}
              </button>
            )}
          </div>
        </div>
        <section
          className="journeyCommands"
          ref={actionRail}
          aria-labelledby={commandId}
          onKeyDown={moveChoiceFocus}
        >
          {ownDecision ? (
            <>
              <h2 id={commandId}>
                <Route size={17} aria-hidden="true" />
                {ownDecision.kind === "path"
                  ? "갈 길 고르기"
                  : ownDecision.kind === "home"
                    ? "집 둘러보기"
                    : ownDecision.title}
              </h2>
              {!!ownDecision.detail && ownDecision.kind !== "path" && (
                <p>{ownDecision.detail}</p>
              )}
              <div
                className="journeyChoiceList"
                data-branches={ownDecision.kind === "path"}
              >
                {optionSet.map(choiceControl)}
              </div>
            </>
          ) : isMyTurn && (roll || extraMoves.length) ? (
            <div className="journeyRollRow">
              <div>
                <h2 id={commandId}>회전판</h2>
                <p>한 번 돌려 1–10칸 이동해요.</p>
              </div>
              {roll && (
                <button
                  type="button"
                  className="journeyRoll"
                  data-journey-command
                  disabled={locked}
                  onClick={() => dispatch("journeyRoll")}
                >
                  <Wheel />
                  회전판 돌리기 <ArrowRight size={18} aria-hidden="true" />
                </button>
              )}
              {extraMoves.map((m) => (
                <button
                  type="button"
                  key={m.key}
                  data-journey-command
                  disabled={locked}
                  onClick={() => dispatch(m.key)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="journeyWatch">
              <h2 id={commandId}>
                <CircleDot size={17} aria-hidden="true" />
                {allDone
                  ? "여행이 끝났어요"
                  : pending?.kind === "path"
                    ? "갈림길을 고르는 중"
                    : (pending?.title ??
                      (my.retired ? "관전 중" : "다음 차례를 기다리는 중"))}
              </h2>
              {pending?.detail && !allDone && <p>{pending.detail}</p>}
            </div>
          )}
        </section>
      </footer>
      {vault && (
        <JourneyVault
          key={vault}
          mode={vault}
          close={() => setVault(undefined)}
          view={view}
          names={names}
          viewerSeat={s.me}
          passengerSeat={passengerSeat}
          initialCard={initialCard}
          legal={legal}
          locked={locked}
          allDone={allDone}
          onUse={(key) => {
            if (isMyTurn && legal.has(key) && !locked) {
              setVault(undefined);
              dispatch(key);
            }
          }}
          onCards={() => openCards()}
          onJump={(node) => {
            if (JOURNEY_CELLS[node]) setCamera({ mode: "turn", node });
          }}
          onNext={finish?.next}
          nextDisabled={finish?.nextDisabled}
          onBack={finish?.back}
          portrait={photo ?? undefined}
          portraitLoading={!!capture && !!photoKey && photo === undefined}
          rankSeat={rankSeat}
          onRankSeat={setRankSeat}
        />
      )}
    </section>
  );
}
