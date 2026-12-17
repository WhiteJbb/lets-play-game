import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  Check,
  CircleCheck,
  Copy,
  Crown,
  Dices,
  DoorOpen,
  Gamepad2,
  Link,
  LogOut,
  Users,
  BookOpen,
  ChevronDown,
  Play,
  RotateCcw,
  Trophy,
} from "lucide-react";
import { outcomeLabels, rewards } from "../shared/account.ts";
import { AccountButton, AccountDialog, useAccount } from "./account.tsx";
import { catalog, ids } from "../shared/games.ts";
import type { Id, Request, Snapshot } from "../shared/games.ts";
import { Cover, HeroArt, Pips } from "./art.tsx";
import { invite, useSession } from "./session.ts";
import { Playfield } from "./playfield.tsx";
import "./style.css";

type Send = (m: Request) => void;
const seats = (id: Id) => {
  const { min, max } = catalog[id];
  return (min === max ? min : min + "–" + max) + "인";
};
function Rules({ game }: { game: Id }) {
  return (
    <details className="rules">
      <summary>
        <BookOpen size={17} />
        게임 방법
        <ChevronDown size={15} />
      </summary>
      <ol>
        {catalog[game].rules.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ol>
    </details>
  );
}
function Home({
  send,
  locked,
  username,
}: {
  send: Send;
  locked: boolean;
  username?: string;
}) {
  const [id, set] = useState<Id>("yacht");
  const [kind, filter] = useState("전체");
  const [joinRequested, join] = useState(!!invite());
  const joining = !username || joinRequested;
  const [name, nick] = useState(localStorage.getItem("hanpan.name") ?? "");
  const [code, edit] = useState(invite() ?? "");
  const g = catalog[id];
  function submit() {
    if (name.trim()) localStorage.setItem("hanpan.name", name.trim());
    send(
      joining
        ? { kind: "join", code: code.trim().toUpperCase(), name }
        : { kind: "create", game: id, name },
    );
  }
  function choose(game: Id) {
    set(game);
    join(false);
    if (window.innerWidth <= 840)
      document
        .getElementById("entry")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  return (
    <>
      <section className="hero">
        <div>
          <small>HANPAN &nbsp; / &nbsp; GAME CLUB</small>
          <h1>
            오늘, <em>한판</em> 할래?
          </h1>
          <p>초대 링크나 방 코드로 친구들과 바로 한판!</p>
        </div>
        <HeroArt />
      </section>
      <main className="home">
        <section>
          <div className="sectionTitle">
            <h2>게임 고르기</h2>
            <nav>
              {["전체", "카드", "주사위", "보드"].map((k) => (
                <button
                  key={k}
                  aria-pressed={k === kind}
                  onClick={() => filter(k)}
                >
                  {k}
                </button>
              ))}
            </nav>
          </div>
          <div className="games">
            {ids
              .filter((i) => kind === "전체" || catalog[i].kind === kind)
              .map((i) => (
                <button
                  className="tile"
                  key={i}
                  aria-pressed={!joining && i === id}
                  onClick={() => choose(i)}
                >
                  <div className="art">
                    <Cover id={i} />
                    {!joining && i === id && (
                      <span className="tick">
                        <Check size={15} strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  <div className="caption">
                    <strong>{catalog[i].name}</strong>
                    <span>
                      <Users size={13} />
                      {seats(i)}
                    </span>
                  </div>
                </button>
              ))}
          </div>
        </section>
        <aside className="panel entry" id="entry">
          {username && (
            <div className="tabs">
              <button aria-pressed={!joining} onClick={() => join(false)}>
                <Gamepad2 size={18} />방 만들기
              </button>
              <button aria-pressed={joining} onClick={() => join(true)}>
                <DoorOpen size={17} />
                참여하기
              </button>
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div className="intro">
              {joining ? (
                <>
                  <h2>친구 방에 참여</h2>
                  <p>친구에게 받은 6자리 방 코드를 입력해요.</p>
                  {!username && (
                    <p>
                      게스트는 참여만 할 수 있어요. 방 만들기는 로그인 후에
                      가능해요.
                    </p>
                  )}
                </>
              ) : (
                <>
                  <h2>
                    {g.name}
                    <span className="pill">{seats(id)}</span>
                  </h2>
                  <p>{g.tag}</p>
                </>
              )}
            </div>
            <label>
              닉네임
              <input
                value={name}
                placeholder="친구들이 부를 이름"
                autoComplete="nickname"
                maxLength={10}
                required
                onChange={(e) => nick(e.target.value)}
              />
            </label>
            {joining && (
              <label>
                방 코드
                <input
                  className="code"
                  value={code}
                  placeholder="ABC123"
                  maxLength={6}
                  minLength={6}
                  required
                  autoCapitalize="characters"
                  autoComplete="off"
                  onChange={(e) => edit(e.target.value.trim().toUpperCase())}
                />
              </label>
            )}
            <p className="accountHint">
              {username
                ? "이 계정에 전적이 저장돼요."
                : "게스트 플레이 · 전적은 저장되지 않아요."}
            </p>
            <button className="primary wide" disabled={locked}>
              {joining ? "입장하기" : "방 만들고 초대하기"}
              <ArrowRight size={19} />
            </button>
          </form>
          {!joining && <Rules game={id} />}
        </aside>
      </main>
    </>
  );
}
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
                  (s.host === i ? "방장" : "참여자"))}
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
    </div>
  );
}
export type RoomViewProps = {
  s: Snapshot;
  send: Send;
  locked: boolean;
  solo?: boolean;
};
function Room({ s, send, locked, solo = false }: RoomViewProps) {
  const { table: t, me, players, game } = s;
  const mine = s.host === me,
    g = catalog[game];
  const more = g.min - players.length;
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
    <>
      <div className="roomTitle">
        <h1>{g.name}</h1>
        {!solo && <Share code={s.code} />}
        <button className="ghost" onClick={leave} disabled={locked}>
          <LogOut size={17} />
          나가기
        </button>
      </div>
      {missing && (
        <div className="warn">
          연결이 끊긴 친구의 자리는 2분간 유지돼요. 복귀하지 않으면 진행 중인
          판은 끝나요. 방을 운영할 계정이 남지 않으면 방이 닫혀요.
        </div>
      )}
      {s.notice && <div className="warn">{s.notice}</div>}
      {t?.result && (
        <div className="winner">
          <Trophy size={25} />
          <strong>{t.result}</strong>
          {s.record && (
            <span className="matchRecord" role="status">
              {s.record.saved
                ? `전적 저장 · ${outcomeLabels[s.record.outcome]} · +${rewards[s.record.outcome]} XP`
                : "전적 저장을 재시도하고 있어요."}
            </span>
          )}
          {next}
          {mine && (
            <button className="light" disabled={locked} onClick={cancel}>
              대기실
            </button>
          )}
        </div>
      )}
      <main data-revision={s.rev} className={"room " + (!t ? "waiting" : "")}>
        {t ? (
          <Playfield
            s={s}
            t={t}
            locked={locked}
            move={(key) => send({ kind: "move", key })}
          />
        ) : (
          <section className="lounge">
            <div className="preview">
              <Cover id={game} />
            </div>
            <h2>{more > 0 ? "친구를 초대해 보세요" : "한 판 시작할까요?"}</h2>
            <p>
              {g.tag} · {seats(game)}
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
          </section>
        )}
        <aside className="panel rosterPanel">
          <h3>
            <Users size={17} />
            참여자{" "}
            <span>
              {players.length} / {g.max}
            </span>
          </h3>
          <Roster s={s} send={send} />
          <Rules game={game} />
          {mine && active && (
            <button className="ghost wide" disabled={locked} onClick={cancel}>
              현재 판 중단하기
            </button>
          )}
        </aside>
      </main>
    </>
  );
}
function App() {
  const { state, online, busy, error, request } = useSession();
  const locked = !online || busy;
  const account = useAccount();
  const [accountOpen, setAccountOpen] = useState(false);
  const profile = account.data?.profile;
  const saved = state?.record?.saved;
  const refresh = account.refresh;
  useEffect(() => {
    if (saved) void refresh();
  }, [saved, refresh]);
  return (
    <div className="frame">
      <header>
        <div className="brand">
          <i>
            <Pips num={3} />
          </i>
          한판
        </div>
        <span className={"connection " + (!online ? "offline" : "")}>
          {online ? "서버 연결됨" : "서버 연결 중…"}
        </span>
        {!state && (
          <span className="classTag">
            <Dices size={16} />
            테이블 게임 10종
          </span>
        )}
        {(!state || profile) && (
          <AccountButton
            active={!!profile}
            open={() => {
              setAccountOpen(true);
              void refresh();
            }}
          />
        )}
      </header>
      {accountOpen && (
        <AccountDialog
          account={account}
          inRoom={!!state}
          close={() => {
            setAccountOpen(false);
            account.clearError();
          }}
        />
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {!online && state && (
        <div className="error" role="status">
          연결이 끊겼어요. 같은 자리로 복귀하는 중…
        </div>
      )}
      {state ? (
        <Room s={state} send={request} locked={locked} />
      ) : (
        <Home send={request} locked={locked} username={profile?.username} />
      )}
      <footer>
        한판 <span>✦</span> 친구끼리 즐기는 테이블 게임 · 게임 칩과 점수는 한
        판이 끝나면 초기화돼요.
      </footer>
    </div>
  );
}
const root = createRoot(document.getElementById("root")!);
if (import.meta.env.DEV && /^\/debug\/?$/.test(location.pathname)) {
  void import("./debug.tsx").then(({ Debug }) =>
    root.render(<Debug RoomView={Room} />),
  );
} else {
  root.render(<App />);
}
