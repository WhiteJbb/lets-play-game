import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, ReactNode } from "react";
import {
  Archive,
  Camera,
  Compass,
  FastForward,
  Flag,
  Focus,
  Map as MapIcon,
  Route,
  WalletCards,
  Wallet,
} from "lucide-react";
import type { Snapshot, Table } from "../shared/games.ts";
import {
  JOURNEY_CELLS,
  JOURNEY_COSTS,
  JOURNEY_FORKS,
  JOURNEY_START,
  type JourneyCityCard,
  type JourneyCityView,
  type JourneyLane,
  type JourneyPending,
} from "../shared/journey-city.ts";
import { JOURNEY_SEAT_COLORS } from "../shared/journey-city-spatial.ts";
import { JourneyCity } from "./journey-city.tsx";
import { JourneyDecisionCards } from "./journey-decision-cards.tsx";
import { JourneyDecisionDialog } from "./journey-decision-dialog.tsx";
import { JOURNEY_SPIN_MS } from "./journey-presentation.ts";
import { useJourneyPlayback } from "./journey-playback.ts";
import {
  JourneyCheckpointCard,
  JourneyPhysicalCard,
} from "./journey-event-card.tsx";
import { JourneyCardArtwork } from "./journey-decision-cards.tsx";
import { JourneySpinner } from "./journey-spinner.tsx";
import { JourneyVault } from "./journey-vault.tsx";
import "./journey-city-session.css";
import "./campaign-ledgers.css";
import { SeatAvatar } from "./seat-avatar.tsx";
import { markOutcomeSeen, outcomeKey, outcomeSeen } from "./outcome-dialog.tsx";

export type JourneyFinishActions = {
  next?: () => void;
  nextDisabled: boolean;
  back?: () => void;
  solo?: boolean;
  rankContent?: ReactNode;
};
type VaultMode = "cards" | "settlement" | "passengers";
type Camera = { mode: "overview" | "turn"; seat?: number; node?: string };
type Choice = JourneyPending["options"][number];
const follow: Camera = { mode: "turn" };
const currency = new Intl.NumberFormat("ko-KR");
const cash = (value: number) => currency.format(value) + "만";
const signedCash = (value: number) => (value > 0 ? "+" : "") + cash(value);
function cellName(id: string) {
  const node = JOURNEY_CELLS[id];
  return node
    ? node.id === JOURNEY_START
      ? node.label
      : node.label
    : "위치 미표시";
}
const branchOf = (key: string): JourneyLane | undefined =>
  key === "journeyPath:A" ? "A" : key === "journeyPath:B" ? "B" : undefined;
function useNewCard(
  cards: readonly JourneyCityCard[],
  movement: number | undefined,
) {
  const seen = useRef(new Set(cards.map((card) => card.id)));
  const [recent, setRecent] = useState<{
    card: JourneyCityCard;
    movement?: number;
  }>();
  useEffect(() => {
    const next = cards.filter(({ id }) => !seen.current.has(id)).at(-1);
    seen.current = new Set(cards.map(({ id }) => id));
    if (next) setRecent({ card: next, movement });
  }, [cards, movement]);
  return recent?.movement === movement ? recent?.card : undefined;
}

export default function JourneyCitySession({
  s,
  t,
  view: incoming,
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
  const [effectsBusy, setEffectsBusy] = useState(false);
  const [mapReady, setMapReady] = useState<boolean>();
  const [skippedMove, setSkippedMove] = useState<number>();
  const [hiddenPrompt, setHiddenPrompt] = useState<string>();
  const actionRail = useRef<HTMLElement>(null);
  const map = useRef<HTMLElement>(null);
  const spinButton = useRef<HTMLButtonElement>(null);
  const chooseFocus = useRef<number | undefined>(undefined);
  const lastSent = useRef<number | undefined>(undefined);
  const resultShown = useRef(false);
  const resultReopen = useRef<HTMLButtonElement>(null);
  const match = outcomeKey(s);
  const labelId = useId();
  const commandId = useId();
  const skipMotion =
    movesFast || (!!incoming.movement && skippedMove === incoming.movement.id);
  const { view, presentation, complete } = useJourneyPlayback(
    incoming,
    silent || skipMotion,
    mapReady,
    effectsBusy,
  );
  const motion = view.movement;
  const shown = useRef(view);
  useEffect(() => {
    if (!presentation) shown.current = view;
  }, [presentation, view]);
  // Do not announce a destination/card/cash trade before its verified movement.
  const revealed = presentation ? shown.current : view;
  const newCard = useNewCard(revealed.cards, motion?.id);
  const allDone = Boolean(t.result) && !presentation;
  const names = s.players.map((p) => p.name);
  const activeSeat = presentation?.actor ?? t.turn;
  const current = revealed.players.find((p) => p.seat === activeSeat);
  const my = revealed.players.find((p) => p.seat === s.me);
  const actionLocked = locked || !!presentation || effectsBusy;
  const photoSeat =
    vault === "passengers"
      ? passengerSeat
      : vault === "settlement"
        ? rankSeat
        : undefined;
  const photoCar = revealed.players.find((p) => p.seat === photoSeat);
  const photoKey = photoCar
    ? photoCar.seat +
      ":" +
      photoCar.carSeats +
      ":" +
      photoCar.passengers.map((p) => p.id).join("|")
    : undefined;
  const photo = photoKey ? portraits[photoKey] : undefined;
  const pending = presentation ? undefined : view.pending;
  const isMyTurn = s.me === t.turn && !allDone && !my?.retired;
  const ownDecision =
    pending?.actor === s.me && isMyTurn && !view.checkpoint
      ? pending
      : undefined;
  const legal = new Set(t.moves.map((option) => option.key));
  const optionSet = ownDecision?.options ?? [];
  const presentedChoices =
    ownDecision && ["job", "job-reveal", "home"].includes(ownDecision.kind)
      ? ownDecision
      : undefined;
  const roll = isMyTurn && legal.has("journeyRoll");
  const choiceIdentity = ownDecision
    ? [
        ownDecision.kind,
        ownDecision.cell,
        ownDecision.actor,
        optionSet[0]?.key,
      ].join(":")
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
                    actionLocked ||
                    !isMyTurn ||
                    !legal.has(option.key) ||
                    !!option.blocked,
                },
              ]
            : [];
        })
      : [];
  const activeName = names[activeSeat] ?? "친구";
  const location = presentation && motion ? motion.from : current?.position;
  const status = allDone
    ? "여정 종료"
    : s.me === activeSeat
      ? "내 차례"
      : activeName + " 님 차례";
  const showResult = allDone || !!my?.settlement;
  const pay =
    motion?.cues
      .filter((mark) => mark.kind === "salary")
      .reduce((total, mark) => total + (mark.amount ?? 0), 0) ?? 0;
  const joined = motion?.cues.filter((mark) => mark.kind === "board") ?? [];
  const actualSteps = motion?.path.length ?? 0;
  const shortStop = !!motion && actualSteps < motion.roll;
  const destination = motion?.path.at(-1);
  const focusAfterMove = useRef(false);
  const checkpoint =
    !presentation && !effectsBusy ? view.checkpoint : undefined;
  const shownSpin = !presentation && roll;
  const moving = presentation?.stage === "moving";
  const spinStage =
    presentation?.stage === "spinning" || presentation?.stage === "landed"
      ? presentation.stage
      : undefined;
  const lastReceipt = revealed.receipts?.at(-1);
  const actionTitle = presentation
    ? presentation.stage === "spinning"
      ? "회전판이 돌고 있어요"
      : moving
        ? presentation.roll + "칸 · 자동차 이동 중"
        : presentation.roll + "칸"
    : checkpoint
      ? names[checkpoint.actor] + " 님 · 카드 확인 중"
      : ownDecision
        ? ownDecision.kind === "path"
          ? "갈 길 고르기"
          : ownDecision.kind === "home"
            ? "집 둘러보기"
            : ownDecision.title
        : allDone
          ? "정산을 확인하세요"
          : roll
            ? "다음 정차 지점으로"
            : my?.retired
              ? "관전 중"
              : pending?.kind === "path"
                ? "갈림길을 고르는 중"
                : pending
                  ? "이벤트를 선택하는 중"
                  : "다음 차례를 기다리는 중";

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
      actionLocked ||
      vault
    )
      return;
    chooseFocus.current = undefined;
    if (!focusAfterMove.current) return;
    focusAfterMove.current = false;
    const active = document.activeElement;
    if (
      active !== document.body &&
      active !== spinButton.current &&
      !actionRail.current?.contains(active)
    )
      return;
    const selector = "[data-journey-command]:not(:disabled)";
    const first =
      map.current?.querySelector<HTMLButtonElement>(selector) ??
      actionRail.current?.querySelector<HTMLButtonElement>(selector);
    (first ?? spinButton.current ?? map.current)?.focus({
      preventScroll: true,
    });
  }, [choiceIdentity, actionLocked, s.rev, vault, shownSpin]);
  useEffect(() => {
    if (
      !allDone ||
      resultShown.current ||
      vault ||
      (!finish?.solo && outcomeSeen(match))
    )
      return;
    const show = () => {
      if (resultShown.current || document.querySelector("dialog[open]")) return;
      resultShown.current = true;
      if (!finish?.solo) markOutcomeSeen(match);
      setRankSeat(s.me);
      setVault("settlement");
    };
    show();
    const watch = new MutationObserver(show);
    watch.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
      childList: true,
    });
    return () => watch.disconnect();
  }, [allDone, finish?.solo, match, s.me, vault]);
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
    if (
      actionLocked ||
      !isMyTurn ||
      !legal.has(key) ||
      lastSent.current === s.rev
    )
      return;
    lastSent.current = s.rev;
    if (returnFocus) {
      chooseFocus.current = s.rev;
      const active = document.activeElement;
      focusAfterMove.current =
        active === spinButton.current ||
        !!actionRail.current?.contains(active) ||
        !!(
          active?.matches(".cityRouteSign,[data-journey-command]") &&
          map.current?.contains(active)
        );
    }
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
    const disabled = actionLocked || !legal.has(option.key) || !!option.blocked;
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
            {!!option.skill && (
              <b>
                역량 {option.skill > 0 ? "+" : ""}
                {option.skill}
              </b>
            )}
            {!!option.memory && (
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
      data-journey-presentation={presentation?.stage}
      data-action-density={optionSet.length > 2 ? "expanded" : undefined}
    >
      <section
        className="journeyMap"
        aria-labelledby={labelId}
        ref={map}
        tabIndex={-1}
      >
        <header className="journeyMapBar">
          <div className="journeyMapPosition">
            <p id={labelId} className="journeyNow" role="status">
              <span
                className="journeySeatDot"
                aria-hidden="true"
                style={{ backgroundColor: JOURNEY_SEAT_COLORS[t.turn] }}
              />
              <strong>{status}</strong>
              {location && !allDone && <span>{cellName(location)}</span>}
            </p>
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
              <Compass size={16} aria-hidden="true" />{" "}
              <span>차례 따라가기</span>
            </button>
          </div>
        </header>
        <div className="journeyMapViewport">
          <JourneyCity
            view={view}
            viewerSeat={s.me}
            activeSeat={activeSeat}
            names={names}
            camera={camera.mode}
            focusSeat={camera.seat}
            focusNode={camera.node}
            highlight={hover}
            routeChoices={routes}
            onRoute={(key) => dispatch(key)}
            onHighlight={setHover}
            onCar={openPassengers}
            fast={skipMotion}
            silent={silent}
            presentation={presentation}
            onReady={setMapReady}
            onMotionComplete={complete}
            onEffectsBusy={setEffectsBusy}
            onPortraitReady={(renderPortrait) =>
              setCapture(() => renderPortrait)
            }
          />
          {pending?.actor !== s.me &&
            pending?.kind === "event-draw" &&
            !vault && (
              <div className="journeyObserverDraw" role="status">
                <JourneyCardArtwork kind="back" />
                <strong>
                  {names[pending.actor]} 님이 사건 카드를 뽑고 있어요
                </strong>
                <small>카드를 뽑으면 모두에게 결과가 보여요</small>
              </div>
            )}
          {pending &&
            pending.actor !== s.me &&
            ["event", "repair", "twins", "shop"].includes(pending.kind) &&
            !vault && (
              <div className="journeyObserverChoice" role="status">
                <p>{names[pending.actor]} 님이 선택하는 사건</p>
                <JourneyPhysicalCard
                  title={pending.title}
                  description={pending.detail}
                  badge="선택을 기다려요"
                />
              </div>
            )}
          {checkpoint && !vault && (
            <JourneyCheckpointCard
              key={checkpoint.id}
              checkpoint={checkpoint}
              names={names}
              me={s.me}
              locked={actionLocked}
              confirmed={incoming.checkpoint?.id !== checkpoint.id}
              proceed={() => dispatch(checkpoint.key)}
              privateCard={
                checkpoint.actor === s.me &&
                checkpoint.receipt.title === "새로운 기회"
                  ? revealed.cards.findLast((c) => c.zone === "hand")
                  : undefined
              }
            />
          )}
          {ownDecision && hiddenPrompt !== choiceIdentity && !vault && (
            <JourneyDecisionDialog
              key={choiceIdentity}
              decision={ownDecision}
              onHide={() => {
                setHiddenPrompt(choiceIdentity);
                requestAnimationFrame(() =>
                  actionRail.current
                    ?.querySelector<HTMLButtonElement>(".journeyPromptOpen")
                    ?.focus({ preventScroll: true }),
                );
              }}
              cards={!!presentedChoices || ownDecision.kind !== "path"}
            >
              {presentedChoices ? (
                <JourneyDecisionCards
                  decision={presentedChoices}
                  currentJob={revealed.cards.findLast(
                    (c) => c.kind === "job" && c.zone === "table",
                  )}
                  wallet={my.cash}
                  locked={actionLocked}
                  legal={legal}
                  choose={dispatch}
                  moveFocus={moveChoiceFocus}
                />
              ) : ownDecision.kind === "event-draw" ? (
                <div className="journeyDrawTable">
                  <h3>마을에서 도착한 소식</h3>
                  <p>뒤집힌 사건 카드 한 장을 뽑아 확인하세요.</p>
                  <button
                    className="journeyDrawDeck"
                    data-journey-command
                    disabled={actionLocked || !legal.has(optionSet[0]?.key)}
                    onClick={() => dispatch(optionSet[0].key)}
                  >
                    <JourneyCardArtwork kind="back" />
                    <strong>사건 카드 뽑기</strong>
                  </button>
                </div>
              ) : (
                <>
                  {ownDecision.kind !== "path" && (
                    <div className="journeyEventDecisionFace">
                      <JourneyPhysicalCard
                        title={ownDecision.title}
                        description={ownDecision.detail}
                        retirementValue={
                          ["event", "repair"].includes(ownDecision.kind)
                            ? JOURNEY_COSTS.eventRetirement
                            : undefined
                        }
                        badge="선택하는 사건"
                      />
                    </div>
                  )}
                  <div
                    className="journeyChoiceList"
                    data-branches={ownDecision.kind === "path"}
                    onKeyDown={moveChoiceFocus}
                  >
                    {optionSet.map(choiceControl)}
                  </div>
                </>
              )}
            </JourneyDecisionDialog>
          )}
          {shownSpin && (
            <JourneySpinner
              phase={locked ? "waiting" : "ready"}
              buttonRef={spinButton}
              onRoll={() => dispatch("journeyRoll")}
            />
          )}
          {spinStage && presentation && (
            <JourneySpinner
              key={presentation.id}
              phase={spinStage}
              value={presentation.roll}
              duration={JOURNEY_SPIN_MS}
            />
          )}
        </div>
      </section>
      <aside className="journeyPlayers" aria-label="참가자">
        <div className="campaignLedgerTitle">
          <span>인생여정</span>
          <strong>나의 여행 수첩</strong>
        </div>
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
          <div className="journeyRetirementPouch">
            <span>은퇴 적립</span>
            <strong>
              {cash(
                my.passengers.filter((p) => p.role === "child").length *
                  JOURNEY_COSTS.childRetirement +
                  revealed.cards.filter(
                    (c) =>
                      c.kind === "event" &&
                      c.zone === "album" &&
                      c.status === "applied",
                  ).length *
                    JOURNEY_COSTS.eventRetirement,
              )}{" "}
              원
            </strong>
            <small>
              자녀 {my.passengers.filter((p) => p.role === "child").length}명 ·
              완료 사건{" "}
              {
                revealed.cards.filter(
                  (c) =>
                    c.kind === "event" &&
                    c.zone === "album" &&
                    c.status === "applied",
                ).length
              }
              장 · {my.retired ? "은퇴 정산 완료" : "은퇴할 때 정산"}
            </small>
          </div>
          <div className="journeyPocketTools">
            <button type="button" onClick={() => openCards()}>
              <Archive size={17} aria-hidden="true" /> 내 카드{" "}
              {revealed.cards.length}장
            </button>
            {revealed.cards.some((card) => card.zone === "hand") && (
              <button
                type="button"
                aria-label="손패 펼치기"
                onClick={() =>
                  openCards(
                    revealed.cards.findLast((card) => card.zone === "hand")?.id,
                  )
                }
              >
                <WalletCards size={16} aria-hidden="true" /> 손패 {my.handCount}
                장
              </button>
            )}
            {showResult && (
              <button
                type="button"
                ref={resultReopen}
                aria-haspopup="dialog"
                onClick={() => {
                  if (allDone) {
                    resultShown.current = true;
                    if (!finish?.solo) markOutcomeSeen(match);
                  }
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
        <header>
          <h2>함께 여행 중</h2>
          <span>{revealed.players.length}명</span>
        </header>
        <ol>
          {revealed.players.map((p) => (
            <li
              key={p.seat}
              data-current={p.seat === activeSeat && !allDone}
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
                  p.seat === activeSeat && !allDone ? "step" : undefined
                }
                aria-label={(names[p.seat] ?? "플레이어") + " 차 보기"}
                aria-description={
                  p.seat === activeSeat && !allDone ? "현재 차례" : undefined
                }
              >
                <span className="campaignSeatPortrait">
                  <SeatAvatar
                    avatar={s.players[p.seat]?.avatar}
                    playSeat={p.seat}
                  />
                  <small>{String(p.seat + 1).padStart(2, "0")}</small>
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
                  <strong className="journeyPlayerName">
                    <span title={names[p.seat]}>{names[p.seat]}</span>
                    {p.seat === s.me && <small>나</small>}
                  </strong>
                  <span className="journeyPlayerStatus">
                    <span>
                      {p.retired
                        ? s.players[p.seat]?.departed
                          ? "은퇴 · 나감"
                          : "은퇴"
                        : s.players[p.seat]?.online === false
                          ? "연결 끊김"
                          : (p.job?.title ?? "진로 선택 전")}
                    </span>
                    {p.seat === activeSeat && !allDone && (
                      <span className="playSeatTurn">차례</span>
                    )}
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
                <span className="campaignSeatMoney">
                  <small>현금</small>
                  <b>{cash(p.cash)} 원</b>
                </span>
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
            <FastForward size={16} aria-hidden="true" /> 빠른 진행
          </button>
          <button type="button" onClick={() => openPassengers(s.me)}>
            <Camera size={16} aria-hidden="true" /> 탑승 기록
          </button>
        </div>
      </aside>
      <footer className="journeyActionBar">
        <section
          className="journeyCommands"
          ref={actionRail}
          aria-labelledby={commandId}
          onKeyDown={moveChoiceFocus}
        >
          <div className="journeyCommandHeading">
            <h2 id={commandId} aria-live="polite" aria-atomic="true">
              {ownDecision?.kind === "path" && (
                <Route size={19} aria-hidden="true" />
              )}
              {actionTitle}
            </h2>
            {!presentation && !allDone && lastReceipt && !checkpoint && (
              <p className="journeyLastMoment">
                <span>
                  {names[lastReceipt.actor]} 님 · {lastReceipt.title}
                </span>
                {!!lastReceipt.cash && (
                  <strong>{signedCash(lastReceipt.cash)} 원</strong>
                )}
                {!!lastReceipt.skill && <span>역량 +{lastReceipt.skill}</span>}
                {!!lastReceipt.memory && (
                  <span>추억 +{lastReceipt.memory}</span>
                )}
              </p>
            )}
            {!presentation && !allDone && motion && (
              <p
                className="journeyMapReceipt"
                aria-live="polite"
                aria-atomic="true"
                title={destination ? cellName(destination) : undefined}
              >
                <span>{names[motion.actor]}</span>
                <strong>
                  {motion.roll}칸
                  {shortStop ? " · " + actualSteps + "칸 이동" : ""}
                </strong>
                {destination && (
                  <span>
                    {JOURNEY_CELLS[destination]?.label} ·{" "}
                    {motion.cues.some((cue) => cue.kind === "retire")
                      ? "은퇴"
                      : motion.cues.some((cue) => cue.kind === "stop")
                        ? "필수 정차"
                        : "도착"}
                  </span>
                )}
                {!!pay && (
                  <span className="journeyIncome">
                    급여 {signedCash(pay)} 원
                  </span>
                )}
                {!!joined.length && (
                  <span>
                    {joined
                      .map((x) =>
                        x.passenger?.role === "spouse" ? "배우자" : "아이",
                      )
                      .join(", ")}{" "}
                    탑승
                  </span>
                )}
              </p>
            )}
          </div>
          {ownDecision ? (
            <div className="journeyStepContent">
              {hiddenPrompt === choiceIdentity && (
                <button
                  type="button"
                  className="journeyRecentCard journeyPromptOpen"
                  onClick={() => setHiddenPrompt(undefined)}
                >
                  <Route size={16} aria-hidden="true" /> 선택 창 다시 열기
                </button>
              )}
            </div>
          ) : (
            <div className="journeyStepContent">
              {presentation && (
                <button
                  className="journeyRecentCard journeySkipCurrent"
                  type="button"
                  onClick={() => {
                    setSkippedMove(presentation.id);
                    complete(presentation.id);
                  }}
                >
                  <FastForward size={15} aria-hidden="true" /> 이번 연출
                  건너뛰기
                </button>
              )}
              {moving && (
                <p>
                  {names[motion?.actor ?? t.turn]} ·{" "}
                  {destination ? JOURNEY_CELLS[destination]?.label : "다음 칸"}
                  {shortStop ? "까지 " + actualSteps + "칸" : "으로"} 이동
                </p>
              )}
              {!presentation && pending && pending.actor !== s.me && (
                <p>
                  {activeName} 님이{" "}
                  {JOURNEY_CELLS[pending.cell]?.label ?? "정차 지점"}에서 선택
                  중이에요.
                </p>
              )}
              {!presentation && roll && (
                <p>나온 숫자만큼 이동해요. 멈춤 칸에 닿으면 먼저 정차해요.</p>
              )}
              {!presentation && newCard && (
                <button
                  type="button"
                  className="journeyRecentCard"
                  onClick={() => openCards(newCard.id)}
                >
                  <Archive size={16} aria-hidden="true" /> <span>새 카드</span>{" "}
                  <strong>{newCard.title}</strong>
                </button>
              )}
            </div>
          )}
        </section>
      </footer>
      {vault && (
        <JourneyVault
          key={vault}
          mode={vault}
          close={() => {
            setVault(undefined);
            if (vault === "settlement" && allDone)
              requestAnimationFrame(() =>
                resultReopen.current?.focus({ preventScroll: true }),
              );
          }}
          view={revealed}
          names={names}
          viewerSeat={s.me}
          passengerSeat={passengerSeat}
          initialCard={initialCard}
          legal={legal}
          locked={actionLocked}
          allDone={allDone}
          onUse={(key) => {
            if (isMyTurn && legal.has(key) && !actionLocked) {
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
          rankContent={finish?.rankContent}
          portrait={photo ?? undefined}
          portraitLoading={!!capture && !!photoKey && photo === undefined}
          rankSeat={rankSeat}
          onRankSeat={setRankSeat}
        />
      )}
    </section>
  );
}
