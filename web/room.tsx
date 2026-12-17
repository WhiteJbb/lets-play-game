import { useEffect, useId, useRef, useState } from "react";
import {
  CircleStop,
  Crown,
  LogOut,
  Maximize,
  Minimize,
  Plus,
  UserPlus,
  Users,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";
import { catalog, ids, playerCounts } from "../shared/games.ts";
import { cardNotAllowed, supportsCardHints } from "../shared/card-hints.ts";
import type { Id, Request, Snapshot } from "../shared/games.ts";
import { Jacket } from "./jacket.tsx";
import { Share } from "./room-share.tsx";
import { Playfield } from "./playfield.tsx";
import { between } from "./cues.ts";
import type { ActiveCue } from "./cues.ts";
import type { LiveSnapshot } from "./session.ts";
import { useRoomFullscreen } from "./use-room-fullscreen.ts";
import { useTableSound } from "./use-table-sound.ts";
import { soundForCue } from "./sound-cues.ts";
import { Rules, seats } from "./rules.tsx";
import { MatchFinish } from "./match-finish.tsx";
import "./legacy-table.css";
import "./table.css";
import "./after-dark-table.css";
import "./room-fullscreen.css";
import "./waiting-room.css";
import "./studio-tables.css";
import "./session-stage.css";
import "./club-surfaces.css";
import "./card-hints.css";
import "./match-finish.css";
import "./table-materials.css";
import "./stage-assets.css";
type Send = (m: Request) => void;
const colors = [
  "#ffe09a",
  "#abd8c7",
  "#fac6b0",
  "#c2ccef",
  "#dbc1e9",
  "#d7e2a5",
];
type OpenFriendInvite = (anchor: HTMLButtonElement) => void;
function Roster({
  s,
  send,
  invite,
}: {
  s: Snapshot;
  send: Send;
  invite?: OpenFriendInvite;
}) {
  return (
    <div className="roster">
      {s.players.map((p, i) => (
        <div
          key={p.name}
          className={
            "seat " +
            (s.table && !s.table.result && s.table.turn === i ? "active" : "")
          }
        >
          <div
            className={"avatar " + (!p.online ? "away" : "")}
            style={{ backgroundColor: colors[i] }}
          >
            {[...p.name][0]}
          </div>
          <div>
            <strong>
              {p.name} {s.me === i && <small>나</small>}{" "}
              {i === s.host && <Crown aria-label="방장" size={15} />}
            </strong>
            <span>
              {!p.online
                ? "복귀 대기 중"
                : (s.table?.stats[i].value ??
                  (s.game === "yut"
                    ? i % 2 === 0
                      ? "청팀"
                      : "홍팀"
                    : s.host === i
                      ? "방장"
                      : "참여자"))}
            </span>
          </div>
          {!p.online && !s.table && s.me === s.host && (
            <button
              className="ghost"
              onClick={() => send({ kind: "remove", seat: i })}
            >
              비우기
            </button>
          )}
        </div>
      ))}
      {Array.from(
        { length: catalog[s.game].max - s.players.length },
        (_, i) => (
          <div className="seat seatOpen" key={"open:" + i}>
            <span className="openToken" aria-hidden="true">
              {String(s.players.length + i + 1).padStart(2, "0")}
            </span>
            <span>빈 자리</span>
            {invite && (
              <button
                type="button"
                className="seatInvite"
                aria-haspopup="dialog"
                aria-label={`빈 자리 ${s.players.length + i + 1} · 친구 초대`}
                onClick={(event) => invite(event.currentTarget)}
              >
                <Plus size={20} aria-hidden="true" />
              </button>
            )}
          </div>
        ),
      )}
    </div>
  );
}
export type RoomViewProps = {
  s: LiveSnapshot;
  send: Send;
  locked: boolean;
  solo?: boolean;
  error?: string;
  reconnecting?: boolean;
  openFriendInvite?: OpenFriendInvite;
};
export function Room({
  s,
  send,
  locked,
  solo = false,
  error,
  reconnecting,
  openFriendInvite,
}: RoomViewProps) {
  const { table: t, me, players, game } = s;
  const board = useId();
  const sound = useTableSound();
  const screen = useRoomFullscreen(!!t);
  const immersive = screen.mode !== "normal";
  const toolbar = useRef<HTMLDivElement>(null);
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
  const [event, setEvent] = useState<ActiveCue>();
  useEffect(() => {
    const cue = between(previous.current, s);
    previous.current = s;
    if (!cue) return;
    setEvent(cue);
    const action = soundForCue(s.game, cue, s.table, s.me);
    if (!action) return;
    const instant = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    sound.play(action.name, instant ? 0 : action.delay);
  }, [s]);
  const activeCue = event?.id === s.rev ? event : undefined;
  const verdict = useRef<HTMLElement>(null);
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
    const target = t.result
      ? verdict.current?.querySelector<HTMLButtonElement>(".finishPrimary")
      : document.getElementById(board);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  }, [board, error, locked, me, reconnecting, roundVersion, s.code, s.host, t]);
  useEffect(() => {
    if (!activeCue?.finish) return;
    const id = window.requestAnimationFrame(() => {
      if (!document.querySelector("dialog[open]"))
        verdict.current?.scrollIntoView({ block: "nearest" });
    });
    return () => window.cancelAnimationFrame(id);
  }, [activeCue?.id, activeCue?.finish]);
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
  const active = t && !t.result;
  const cardHints = s.cardHints !== false;
  const canChangeHints = mine && !solo && supportsCardHints(game);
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
    if (!active || confirm("지금 판을 끝내고 모두 대기실로 돌아갈까요?"))
      send({ kind: "cancel" });
  };
  const start = () => {
    if (!mine || more > 0 || missing || locked || active) return;
    if (game === "blackjack" && t?.result)
      quickStart.current = { code: s.code, version: roundVersion };
    send({ kind: "start" });
  };
  const leave = () => {
    if (!active || confirm("나가면 모두의 현재 판이 종료돼요. 나갈까요?"))
      send({ kind: "leave" });
  };
  const waitingNext = mine ? (
    <button
      className="primary"
      disabled={more > 0 || missing || locked}
      onClick={start}
    >
      <Play size={17} aria-hidden="true" />
      {more > 0
        ? more + "명 더 필요해요"
        : missing
          ? "복귀 대기 중"
          : "게임 시작"}
    </button>
  ) : (
    <p>
      {players[s.host]?.online
        ? "방장이 게임을 시작하면 함께 플레이해요."
        : "방장이 돌아오면 시작할 수 있어요."}
    </p>
  );
  return (
    <div
      ref={screen.ref}
      data-fullscreen={screen.mode}
      data-journey-city={t?.journeyCity ? true : undefined}
      data-phase={t ? (t.result ? "result" : "playing") : "waiting"}
      className={"roomStage" + (immersive ? " immersive" : "")}
      onPointerDownCapture={sound.unlock}
      onPointerUpCapture={sound.unlock}
      onKeyDownCapture={sound.unlock}
    >
      <div className="roomTitle" ref={toolbar}>
        <div className="roomName">
          {t && (
            <span className="sessionToken" aria-hidden="true">
              5
            </span>
          )}
          <div className="roomIdentity">
            <h1>{g.name}</h1>
            <small>
              {solo ? "연습 테이블" : (t ? "방 " : "테이블 ") + s.code}
              {t && " · " + players.length + "명"}
            </small>
          </div>
        </div>
        {!solo && !t && (
          <div className="waitingInviteTools">
            {invite && (
              <button
                type="button"
                className="roomInvite"
                aria-haspopup="dialog"
                onClick={(event) => invite(event.currentTarget)}
              >
                <UserPlus size={17} aria-hidden="true" /> 친구 초대
              </button>
            )}
            <Share code={s.code} />
          </div>
        )}
        <div className="roomTools" role="group" aria-label="테이블 도구">
          {t && (
            <Rules
              game={game}
              inPlay={!!active}
              legacyJourney={!!t.journey && !t.journeyCity}
            />
          )}
          {mine && active && (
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
        </div>
      </div>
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
      {missing && (
        <div className="warn">
          연결이 끊긴 자리는 2분 동안 남겨 둬요.{" "}
          {active
            ? "돌아오지 않으면 이 판이 종료돼요."
            : "그 안에 돌아오지 않으면 자리가 비워져요."}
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
            journeyFinish={
              t.journeyCity && t.result
                ? {
                    next: mine ? start : undefined,
                    nextDisabled: more > 0 || missing || locked,
                    back: mine && !solo ? cancel : undefined,
                  }
                : undefined
            }
            result={
              t.result &&
              !t.journeyCity && (
                <MatchFinish
                  key={s.boardVersion}
                  s={s}
                  board={board}
                  headingRef={verdict}
                  fresh={!!activeCue?.finish}
                  mine={mine}
                  solo={solo}
                  locked={locked}
                  replayDisabled={more > 0 || missing || locked}
                  start={start}
                  cancel={cancel}
                />
              )
            }
          />
        ) : (
          <section className="lounge waitingDesk">
            <div className="waitingJacket">
              <Jacket key={game} game={game} allowPhoto={!solo} />
            </div>
            <div className="waitingGuide">
              <span className="waitingProgress">
                {players.length} / {g.max}명 착석
              </span>
              <h2>
                {missing
                  ? "친구가 돌아오는 중"
                  : more > 0
                    ? "자리를 채워 주세요"
                    : "테이블이 준비됐어요"}
              </h2>
              {more > 0 && !solo && <p>초대 링크를 보내 친구를 불러요.</p>}
              {mine && !solo && (
                <label>
                  게임 변경
                  <select
                    value={game}
                    disabled={locked}
                    onChange={(e) =>
                      send({ kind: "choose", game: e.target.value as Id })
                    }
                  >
                    {ids.map((id) => (
                      <option
                        key={id}
                        value={id}
                        disabled={catalog[id].max < players.length}
                      >
                        {catalog[id].name} · {seats(id)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {waitingNext}
            </div>
          </section>
        )}
        {!t && (
          <aside className="panel rosterPanel">
            <h3>
              <Users size={17} />
              참여자{" "}
              <span>
                {players.length} / {g.max}
              </span>
            </h3>
            <Roster s={s} send={send} invite={invite} />
            <div className="waitingRosterTools">
              <Rules game={game} />
              {hintSwitch}
            </div>
          </aside>
        )}
      </main>
    </div>
  );
}
