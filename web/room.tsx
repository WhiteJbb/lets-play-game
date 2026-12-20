import { chessClocks, type ChessClock } from "../shared/chess-control.ts";
import { TableSelect } from "./table-select.tsx";
import type { MouseEventHandler } from "react";
import { ConfirmAction } from "./confirm-action.tsx";
import { Brand } from "./brand.tsx";
import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import {
  CircleStop,
  LogOut,
  Maximize,
  Minimize,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";
import { catalog, playerCounts } from "../shared/games.ts";
import { cardNotAllowed, supportsCardHints } from "../shared/card-hints.ts";
import type { Request, Reply, Snapshot } from "../shared/games.ts";
import { WaitingTable } from "./waiting-table.tsx";
import { canStartRanked } from "./waiting-rank.tsx";
import { Share } from "./room-share.tsx";
import { Playfield } from "./playfield.tsx";
import { between } from "./cues.ts";
import type { ActiveCue } from "./cues.ts";
import type { LiveSnapshot } from "./session.ts";
import { useRoomFullscreen } from "./use-room-fullscreen.ts";
import { useTableSound } from "./use-table-sound.ts";
import { soundForCue } from "./sound-cues.ts";
import { Rules } from "./rules.tsx";
import { MatchFinish } from "./match-finish.tsx";
import { RankCampaignFinish, RankReplay } from "./rank-finish.tsx";
import "./legacy-table.css";
import "./table.css";
import "./after-dark-table.css";
import "./room-fullscreen.css";
import "./studio-tables.css";
import "./session-stage.css";
import "./club-surfaces.css";
import "./card-hints.css";
import "./match-finish.css";
import "./table-materials.css";
import "./stage-assets.css";
import "./fullscreen-fit.css";
import "./play-seat-standard.css";
import "./player-edition.css";
import "./card-viewport.css";
import "./card-table-edition.css";
import "./dice-layout.css";
type Send = (m: Request, cb?: (reply: Reply) => void) => void;
type OpenFriendInvite = (anchor: HTMLButtonElement) => void;
type OpenRankAccount = (anchor: HTMLButtonElement, tab?: "awards") => void;
const RankRival = lazy(() => import("./rank-rival.tsx"));
export type RoomViewProps = {
  s: LiveSnapshot;
  send: Send;
  locked: boolean;
  solo?: boolean;
  error?: string;
  reconnecting?: boolean;
  openFriendInvite?: OpenFriendInvite;
  openRankAccount?: OpenRankAccount;
  onHome?: MouseEventHandler<HTMLAnchorElement>;
  focusOnMount?: boolean;
};
export function Room({
  s,
  send,
  locked,
  solo = false,
  error,
  reconnecting,
  openFriendInvite,
  openRankAccount,
  onHome,
  focusOnMount,
}: RoomViewProps) {
  const { table: t, me, players, game } = s;
  const [confirmation, setConfirmation] = useState<"cancel" | "leave">();
  // A remote finish/cancel must not leave a stale destructive question open.
  useEffect(() => {
    setConfirmation(undefined);
  }, [s.code, s.boardVersion, !!t?.result]);
  const legacyMarket = game === "world-trip" && !!t?.market && !t.nightMarket;
  const board = useId();
  const sound = useTableSound();
  const screen = useRoomFullscreen(!!t);
  const immersive = screen.mode !== "normal";
  const toolbar = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusOnMount) heading.current?.focus({ preventScroll: true });
  }, [focusOnMount]);
  useEffect(() => {
    const stage = screen.ref.current;
    const header = toolbar.current;
    if (!immersive || !stage || !header) return;
    const measure = () => {
      stage.style.setProperty(
        "--room-toolbar",
        header.getBoundingClientRect().height + "px",
      );
    };
    measure();
    const watcher =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(measure)
        : undefined;
    watcher?.observe(header);
    return () => {
      watcher?.disconnect();
      stage.style.removeProperty("--room-toolbar");
    };
  }, [immersive, screen.ref]);
  const screenLabel =
    screen.mode === "focus"
      ? "집중 모드 종료"
      : immersive
        ? "전체 화면 종료"
        : "전체 화면";
  const previous = useRef<Snapshot | undefined>(undefined);
  const freshRank = useRef<string | undefined>(undefined);
  const [event, setEvent] = useState<ActiveCue>();
  const rankBoard = s.code + ":" + (s.boardVersion ?? s.rev);
  const beforeRank = previous.current;
  // Read the transition in render as well as recording it for delayed settlement.
  // Initial mount and resumed snapshots deliberately have no previous live board.
  const rankJustFinished =
    !!t?.result &&
    !s.silent &&
    beforeRank?.code === s.code &&
    beforeRank.game === s.game &&
    beforeRank.me === s.me &&
    (beforeRank.boardVersion !== s.boardVersion || !beforeRank.table?.result);
  const [rival, setRival] = useState<{
    username: string;
    key: string;
    opener: HTMLButtonElement;
  }>();
  const rankKey = [
    s.code,
    s.game,
    s.rank?.division,
    s.rank?.seasonId,
    s.rank?.mode,
  ].join(":");
  const rivalSeat = rival
    ? (s.rank?.seats.findIndex((seat) => seat?.profile === rival.username) ??
      -1)
    : -1;
  const canReadRival =
    !t && rival?.key === rankKey && rivalSeat >= 0 && !!s.rank;
  function closeRival() {
    const opener = rival?.opener;
    setRival(undefined);
    requestAnimationFrame(() => {
      if (!document.querySelector("dialog[open]"))
        (opener?.isConnected ? opener : heading.current)?.focus({
          preventScroll: true,
        });
    });
  }
  useEffect(() => {
    if (rival && !canReadRival) closeRival();
  }, [rival, canReadRival]);
  function inspectRank(username: string, opener: HTMLButtonElement) {
    if (!s.rank || t) return;
    if (s.rank.seats[me]?.profile === username) {
      openRankAccount?.(opener);
      return;
    }
    setRival({ username, key: rankKey, opener });
  }
  const awards = openRankAccount
    ? (opener: HTMLButtonElement) => openRankAccount(opener, "awards")
    : undefined;
  useEffect(() => {
    const cue = between(previous.current, s);
    previous.current = s;
    if (rankJustFinished || cue?.finish) freshRank.current = rankBoard;
    if (!cue) return;
    setEvent(cue);
    const action = soundForCue(s.game, cue, s.table, s.me);
    if (!action) return;
    const instant = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    sound.play(action.name, instant ? 0 : action.delay);
  }, [s, rankBoard, rankJustFinished]);
  const activeCue = event?.id === s.rev ? event : undefined;
  const quickStart = useRef<{ code: string; version: number } | undefined>(
    undefined,
  );
  const roundVersion = s.boardVersion ?? s.rev;
  useEffect(() => {
    const next = quickStart.current;
    if (!next) return;
    if (next.code !== s.code || s.host !== me || !t || reconnecting || error) {
      quickStart.current = undefined;
      return;
    }
    if (next.version === roundVersion || locked) return;
    quickStart.current = undefined;
    // This viewer explicitly started the next hand. Do not move anyone else's
    // focus when the host deals, or steal focus from a dialog opened meanwhile.
    if (
      document.activeElement !== document.body ||
      document.querySelector("dialog[open]")
    )
      return;
    const target = t.result ? undefined : document.getElementById(board);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  }, [board, error, locked, me, reconnecting, roundVersion, s.code, s.host, t]);
  const mine = s.host === me,
    g = catalog[game];
  const invite =
    !solo && !t && mine && players.length < g.max
      ? openFriendInvite
      : undefined;
  const more =
    (playerCounts(game).find((n) => n >= players.length) ?? g.max) -
    players.length;
  const missing = players.some((p) => !p.online);
  const reconnectingSeats = players.filter((p) => !p.online && !p.departed);
  const active = t && !t.result;
  const cardHints = s.cardHints !== false;
  const canChangeHints =
    mine &&
    !solo &&
    supportsCardHints(game) &&
    !(active && s.rank?.mode === "ranked");
  const cardError = active && error === cardNotAllowed ? error : undefined;
  const hintSwitch = canChangeHints ? (
    <button
      type="button"
      role="switch"
      aria-checked={cardHints}
      className="cardHintSwitch"
      disabled={locked}
      onClick={() => send({ kind: "cardHints", cardHints: !cardHints })}
    >
      카드 힌트{" "}
      <span className="hintToggleTrack" aria-hidden="true">
        <i />
      </span>
    </button>
  ) : undefined;
  const cancel = () => {
    if (active) setConfirmation("cancel");
    else send({ kind: "cancel" });
  };
  const rankAllowed = canStartRanked(s.rank, players);
  const rankedFinish = !!t?.result && s.rank?.mode === "ranked";
  const newRankReceipt =
    (rankJustFinished || freshRank.current === rankBoard) && !s.silent;
  const start = () => {
    if (!mine || more > 0 || missing || locked || active || !rankAllowed)
      return;
    if (game === "blackjack" && t?.result)
      quickStart.current = { code: s.code, version: roundVersion };
    send({ kind: "start" });
  };
  const leave = () => {
    if (active) setConfirmation("leave");
    else send({ kind: "leave" });
  };
  const waitingReady = rankAllowed;
  const targetOfResult = s.rankResult?.rival?.username;
  const resultPeer = targetOfResult
    ? (s.rank?.seats.findIndex((seat) => seat?.profile === targetOfResult) ??
      -1)
    : -1;
  const rivalName =
    s.rankResult?.rival?.displayName ?? players[resultPeer]?.name;
  const canReplay = mine && !locked && !missing && more === 0 && rankAllowed;
  const rankConsent = (ready: boolean) =>
    send({ kind: "rankReady", ready, rev: s.rev });
  const rankedReplay = rankedFinish ? (
    <RankReplay
      snapshot={s}
      locked={locked}
      startAllowed={canReplay}
      onReady={rankConsent}
      onStart={start}
    />
  ) : undefined;
  const campaignRankContent =
    t?.result &&
    (t.nightMarket || t.journeyCity) &&
    (s.rankResult || s.rank?.settling || rankedFinish) ? (
      <RankCampaignFinish
        snapshot={s}
        fresh={newRankReceipt}
        openAwards={awards}
        locked={locked}
        startAllowed={canReplay}
        onReady={rankConsent}
        onStart={start}
        back={mine && !solo ? cancel : undefined}
        rivalName={rivalName}
      />
    ) : undefined;
  const waitingNext = mine ? (
    <button
      className="primary"
      disabled={more > 0 || missing || locked || !waitingReady}
      onClick={start}
    >
      <Play size={17} aria-hidden="true" />
      {more > 0
        ? more + "명 더 필요해요"
        : missing
          ? "복귀 대기 중"
          : !waitingReady
            ? "랭크 동의 대기"
            : "게임 시작"}
    </button>
  ) : (
    <p>
      {s.rank?.mode === "ranked" && players[s.host]?.online
        ? "전원이 동의하면 방장이 시작해요."
        : players[s.host]?.online
          ? "방장이 게임을 시작하면 함께 플레이해요."
          : "방장이 돌아오면 시작할 수 있어요."}
    </p>
  );
  const soundToggle = (
    <button
      className="soundToggle"
      type="button"
      onClick={sound.toggle}
      aria-pressed={sound.on}
      aria-label={sound.on ? "효과음 끄기" : "효과음 켜기"}
    >
      {sound.on ? <Volume2 size={18} /> : <VolumeX size={18} />}
      <span>효과음</span>
    </button>
  );
  const leaveRoom = (
    <button
      className="ghost leaveRoom"
      type="button"
      onClick={leave}
      disabled={locked}
      aria-label="나가기"
      title="나가기"
    >
      <LogOut size={17} aria-hidden="true" />
      <span>나가기</span>
    </button>
  );
  if (s.confirmingResult)
    return (
      <div className="roomStage" role="status">
        <p>경기 결과를 확인하고 있어요. 연결이 복구되면 자동으로 반영돼요.</p>
      </div>
    );
  return (
    <div
      ref={screen.ref}
      data-fullscreen={screen.mode}
      data-night-market={t?.nightMarket ? true : undefined}
      data-journey-city={t?.journeyCity ? true : undefined}
      data-phase={t ? (t.result ? "result" : "playing") : "waiting"}
      className={"roomStage" + (immersive ? " immersive" : "")}
      onPointerDownCapture={sound.unlock}
      onPointerUpCapture={sound.unlock}
      onKeyDownCapture={sound.unlock}
    >
      {t && (
        <div className="roomTitle" ref={toolbar}>
          {immersive && onHome && <Brand onHome={onHome} />}
          <div className="roomName">
            {!(immersive && onHome) && (
              <span className="sessionToken" aria-hidden="true">
                5
              </span>
            )}
            <div className="roomIdentity">
              <h1 ref={heading} tabIndex={-1}>
                {legacyMarket ? "골목 상권" : g.name}
              </h1>
              <small>
                {solo ? "연습 테이블" : "방 " + s.code} · {players.length}명
                {legacyMarket && " · 이전 규칙"}
                {s.rank?.mode === "ranked" && " · 랭크전"}
              </small>
            </div>
          </div>
          <div className="roomTools" role="group" aria-label="테이블 도구">
            {t && (
              <Rules
                game={game}
                inPlay={!!active}
                legacyMarket={legacyMarket}
                legacyJourney={!!t.journey && !t.journeyCity}
              />
            )}
            {mine && active && s.rank?.mode !== "ranked" && (
              <button
                type="button"
                className="sessionStop"
                disabled={locked}
                onClick={cancel}
                aria-label="현재 판 중단하기"
                title="현재 판 중단하기"
              >
                <CircleStop size={17} aria-hidden="true" />
              </button>
            )}
            {t && (
              <button
                className="roomScreenToggle"
                type="button"
                onClick={screen.toggle}
                disabled={screen.pending}
                aria-label={screenLabel}
                title={screenLabel}
              >
                {immersive ? (
                  <Minimize size={18} aria-hidden="true" />
                ) : (
                  <Maximize size={18} aria-hidden="true" />
                )}
                <span>{screenLabel}</span>
              </button>
            )}
            {soundToggle}
            {leaveRoom}
          </div>
        </div>
      )}
      {error && !cardError && (
        <div className="warn" role="alert">
          {error}
        </div>
      )}
      {reconnecting && (
        <div className="warn" role="status">
          다시 연결하고 있어요. 자리는 그대로예요.
        </div>
      )}
      {reconnectingSeats.length > 0 && (
        <div className="warn">
          연결이 끊긴 자리는 2분 동안 남겨 둬요.{" "}
          {active
            ? reconnectingSeats.some((p) => !p.finished)
              ? "진행할 차례가 남은 참가자가 돌아오지 않으면 이 판이 종료돼요."
              : "이미 플레이를 마친 자리라 남은 참가자는 계속할 수 있어요."
            : "그 안에 돌아오지 않으면 자리가 비워져요."}
        </div>
      )}
      {t?.result && players.some((p) => p.departed) && (
        <div className="warn">
          먼저 나간 참가자도 이번 판 결과에 포함돼요. 다음 판은 대기실에서 남은
          인원으로 시작해 주세요.
        </div>
      )}
      {s.notice && <div className="warn">{s.notice}</div>}
      <main
        data-revision={s.rev}
        data-started={
          activeCue?.kind === "deal" &&
          !activeCue.street &&
          s.rev === (s.boardVersion ?? s.rev)
            ? s.rev
            : undefined
        }
        className={"room " + (!t ? "waiting" : "hasTable")}
      >
        {t?.result && !t.nightMarket && !t.journeyCity && (
          <MatchFinish
            key={rankBoard}
            s={s}
            board={board}
            fresh={!!activeCue?.finish}
            rankFresh={newRankReceipt}
            rankedReplay={rankedReplay}
            rivalName={rivalName}
            openAwards={awards}
            mine={mine}
            solo={solo}
            locked={locked}
            replayDisabled={more > 0 || missing || locked}
            start={start}
            cancel={cancel}
          />
        )}
        {t ? (
          <Playfield
            s={s}
            t={t}
            locked={locked}
            cue={activeCue}
            move={(key) => send({ kind: "move", key })}
            board={board}
            hintSwitch={!t.result ? hintSwitch : undefined}
            cardError={cardError}
            nightFinish={
              t.nightMarket && t.result
                ? {
                    host: mine && !rankedFinish,
                    solo,
                    locked,
                    ranked: rankedFinish,
                    ready: more === 0 && !missing && !locked,
                    start,
                    cancel,
                    rankContent: campaignRankContent,
                  }
                : undefined
            }
            journeyFinish={
              t.journeyCity && t.result
                ? {
                    next: mine && !rankedFinish ? start : undefined,
                    nextDisabled: more > 0 || missing || locked,
                    back: mine && !solo && !rankedFinish ? cancel : undefined,
                    solo,
                    rankContent: campaignRankContent,
                  }
                : undefined
            }
          />
        ) : (
          <WaitingTable
            headingRef={heading}
            s={s}
            solo={solo}
            locked={locked}
            send={send}
            invite={invite}
            onRankProfile={s.rank ? inspectRank : undefined}
            start={waitingNext}
            tools={
              <>
                {!solo && <Share code={s.code} />}
                <Rules game={game} />
                {game === "chess" && <TableSelect label="체스 제한 시간"
                  value={s.chessClock ?? "unlimited"} disabled={!mine || locked}
                  onValueChange={(value) => send({ kind: "chessClock", chessClock: value as ChessClock })}>
                  {Object.entries(chessClocks).map(([value, clock]) => <option key={value} value={value}>{clock.label}</option>)}
                </TableSelect>}
                {game === "gomoku" && <TableSelect label="오목 제한 시간"
                  value={s.gomokuClock ?? "unlimited"} disabled={!mine || locked}
                  onValueChange={(value) => send({ kind: "gomokuClock", gomokuClock: value as ChessClock })}>
                  {Object.entries(chessClocks).map(([value, clock]) => <option key={value} value={value}>{clock.label}</option>)}
                </TableSelect>}
                {hintSwitch}
                {soundToggle}
                {leaveRoom}
              </>
            }
          />
        )}
      </main>
      {confirmation && (
        <ConfirmAction
          heading={
            confirmation === "cancel"
              ? "이번 판을 끝낼까요?"
              : "테이블에서 나갈까요?"
          }
          detail={
            confirmation === "cancel"
              ? "현재 판을 끝내고 모두 대기실로 돌아가요."
              : players[me]?.finished
                ? "내 플레이는 끝났어요. 지금 나가도 남은 참가자는 계속 플레이해요."
                : "지금 나가면 모두의 현재 판이 종료돼요."
          }
          action={confirmation === "cancel" ? "판 끝내기" : "나가기"}
          busy={locked}
          close={() => setConfirmation(undefined)}
          accept={() => {
            if (locked) return;
            send({ kind: confirmation });
            setConfirmation(undefined);
          }}
        />
      )}
      {canReadRival && s.rank && rival && (
        <Suspense
          fallback={
            <p className="rankAssistOnly" role="status">
              친구 전적을 여는 중…
            </p>
          }
        >
          <RankRival
            key={rival.key + ":" + rival.username}
            username={rival.username}
            displayName={players[rivalSeat]?.name ?? rival.username}
            viewerName={players[me]?.name ?? "나"}
            game={s.game}
            division={s.rank.division}
            mode={s.rank.mode}
            seasonId={s.rank.seasonId}
            close={closeRival}
          />
        </Suspense>
      )}
    </div>
  );
}
