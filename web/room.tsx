import { useEffect, useRef, useState } from "react";
import {
  CircleCheck,
  Copy,
  Crown,
  Link,
  LogOut,
  Maximize,
  Minimize,
  Users,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
} from "lucide-react";
import { outcomeLabels, rewards } from "../shared/account.ts";
import { catalog, ids, playerCounts } from "../shared/games.ts";
import type { Id, Request, Snapshot } from "../shared/games.ts";
import { Jacket } from "./jacket.tsx";
import { Playfield } from "./playfield.tsx";
import { between } from "./cues.ts";
import type { ActiveCue } from "./cues.ts";
import type { LiveSnapshot } from "./session.ts";
import { useRoomFullscreen } from "./use-room-fullscreen.ts";
import { useTableSound } from "./use-table-sound.ts";
import { Rules, seats } from "./rules.tsx";
import { resultLabels } from "./table-scenes.tsx";
import "./legacy-table.css";
import "./table.css";
import "./after-dark-table.css";
import "./room-fullscreen.css";
import "./waiting-room.css";
import "./studio-tables.css";
type Send = (m: Request) => void;
function Share({ code }: { code: string }) {
  const [notice, show] = useState("");
  useEffect(() => {
    const t = setTimeout(() => show(""), 2200);
    return () => clearTimeout(t);
  }, [notice]);
  async function copy(link: boolean) {
    const value = link
      ? location.origin + location.pathname + "?room=" + code
      : code;
    try {
      await navigator.clipboard.writeText(value);
      show(link ? "링크 복사 완료" : "코드 복사 완료");
    } catch {
      window.prompt("아래를 복사해 친구에게 보내세요.", value);
    }
  }
  return (
    <div className="share">
      <button className="copy" onClick={() => copy(false)} title="방 코드 복사">
        <span>방 코드</span>
        <b>{code}</b>
        <Copy size={16} />
      </button>
      <button className="invite" onClick={() => copy(true)}>
        {notice ? (
          <>
            <CircleCheck size={17} />
            {notice}
          </>
        ) : (
          <>
            <Link size={17} />
            초대 링크 복사
          </>
        )}
      </button>
    </div>
  );
}
const colors = [
  "#ffe09a",
  "#abd8c7",
  "#fac6b0",
  "#c2ccef",
  "#dbc1e9",
  "#d7e2a5",
];
function Roster({ s, send }: { s: Snapshot; send: Send }) {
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
};
export function Room({
  s,
  send,
  locked,
  solo = false,
  error,
  reconnecting,
}: RoomViewProps) {
  const { table: t, me, players, game } = s;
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
    const name = cue.finish ? "finish" : cue.reveal ? "reveal" : cue.kind;
    const hit =
      name === "play"
        ? 124
        : name === "draw"
          ? 130
          : name === "place"
            ? 143
            : name === "roll"
              ? 163
              : 0;
    const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : hit;
    if (!delay) {
      sound.play(name);
      return;
    }
    const timer = window.setTimeout(() => sound.play(name), delay);
    return () => window.clearTimeout(timer);
  }, [s]);
  const activeCue = event?.id === s.rev ? event : undefined;
  const verdict = useRef<HTMLElement>(null);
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
  const more =
    (playerCounts(game).find((n) => n >= players.length) ?? g.max) -
    players.length;
  const missing = players.some((p) => !p.online);
  const active = t && !t.result;
  const cancel = () => {
    if (!active || confirm("지금 판을 끝내고 모두 대기실로 돌아갈까요?"))
      send({ kind: "cancel" });
  };
  const start = () => send({ kind: "start" });
  const leave = () => {
    if (!active || confirm("나가면 모두의 현재 판이 종료돼요. 나갈까요?"))
      send({ kind: "leave" });
  };
  const next = mine ? (
    <button
      className="primary"
      disabled={more > 0 || missing || locked}
      onClick={start}
    >
      {t ? <RotateCcw size={17} /> : <Play size={17} />}
      {t
        ? "한 판 더"
        : more > 0
          ? more + "명 더 필요해요"
          : missing
            ? "복귀 대기 중"
            : "게임 시작"}
    </button>
  ) : (
    <p>
      {players[s.host]?.online
        ? "방장이 시작할 때까지 기다려 주세요."
        : "방장이 돌아오면 시작할 수 있어요."}
    </p>
  );
  return (
    <div
      ref={screen.ref}
      data-fullscreen={screen.mode}
      className={"roomStage" + (immersive ? " immersive" : "")}
      onPointerDownCapture={sound.unlock}
      onKeyDownCapture={sound.unlock}
    >
      <div className="roomTitle" ref={toolbar}>
        <div className="roomName">
          <small>{solo ? "연습 테이블" : "테이블 " + s.code}</small>
          <h1>{g.name}</h1>
        </div>
        {!solo && <Share code={s.code} />}
        <div className="roomTools" role="group" aria-label="테이블 도구">
          {immersive && <Rules game={game} inPlay={!!active} />}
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
      {error && (
        <div className="warn" role="alert">
          {error}
        </div>
      )}
      {reconnecting && (
        <div className="warn" role="status">
          연결이 끊겼어요. 같은 자리로 복귀하는 중…
        </div>
      )}
      {missing && (
        <div className="warn">
          연결이 끊긴 친구의 자리는 2분간 유지돼요. 복귀하지 않으면 진행 중인
          판은 끝나요. 방을 운영할 계정이 남지 않으면 방이 닫혀요.
        </div>
      )}
      {s.notice && <div className="warn">{s.notice}</div>}
      <main
        data-revision={s.rev}
        className={"room " + (!t ? "waiting" : "hasTable")}
      >
        {t ? (
          <Playfield
            s={s}
            t={t}
            locked={locked}
            cue={activeCue}
            move={(key) => send({ kind: "move", key })}
            result={
              t.result && (
                <section
                  className="winner"
                  ref={verdict}
                  data-outcome={t.outcome}
                  data-fresh={!!activeCue?.finish}
                  aria-label="게임 결과"
                >
                  <div className="verdictSeal" aria-hidden="true">
                    <Trophy size={24} />
                  </div>
                  <div className="verdictText" role="status">
                    <small>{resultLabels[game]}</small>
                    <strong>{t.result}</strong>
                    {t.outcome && (
                      <span className="verdictPersonal">
                        내 판정: {outcomeLabels[t.outcome]}
                      </span>
                    )}
                  </div>
                  {s.record && (
                    <span className="matchRecord" role="status">
                      {s.record.saved
                        ? `전적 저장 · ${outcomeLabels[s.record.outcome]} · +${rewards[s.record.outcome]} XP`
                        : "전적 저장을 재시도하고 있어요."}
                    </span>
                  )}
                  <div className="verdictActions">
                    {next}
                    {mine && (
                      <button
                        className="light"
                        disabled={locked}
                        onClick={cancel}
                      >
                        대기실
                      </button>
                    )}
                  </div>
                </section>
              )
            }
          />
        ) : (
          <section className="lounge waitingDesk">
            <div className="waitingJacket">
              <Jacket game={game} />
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
              <p>
                {more > 0 && !solo
                  ? "위의 초대 링크를 보내 친구를 불러요."
                  : g.tag}
              </p>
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
              {next}
            </div>
          </section>
        )}
        <aside className="panel rosterPanel">
          <h3>
            <Users size={17} />
            {t ? "테이블 정보" : "참여자"}{" "}
            <span>
              {players.length} / {g.max}
            </span>
          </h3>
          {!t && <Roster s={s} send={send} />}
          {!immersive && <Rules game={game} inPlay={!!active} />}
          {mine && active && (
            <button className="ghost wide" disabled={locked} onClick={cancel}>
              현재 판 중단하기
            </button>
          )}
        </aside>
      </main>
    </div>
  );
}
