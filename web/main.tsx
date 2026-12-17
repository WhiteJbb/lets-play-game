import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  Check,
  Dices,
  DoorOpen,
  Gamepad2,
  Users,
  UserRound,
} from "lucide-react";
import { useAccount } from "./account-model.ts";
import { catalog, ids } from "../shared/games.ts";
import type { Id, Request } from "../shared/games.ts";
import { Cover, HeroArt } from "./art.tsx";
import { invite, useSession } from "./session.ts";
import { Rules, seats } from "./rules.tsx";
import { Brand } from "./brand.tsx";
import "./style.css";
import "./lobby.css";

type Send = (m: Request) => void;
const Room = lazy(() =>
  import("./room.tsx").then((m) => ({ default: m.Room })),
);
const AccountDialog = lazy(() =>
  import("./account.tsx").then((m) => ({ default: m.AccountDialog })),
);
const Waiting = () => (
  <div className="panel loading" role="status">
    테이블을 준비하고 있어요…
  </div>
);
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
          <small>THE TABLE IS OPEN &nbsp; / &nbsp; 10 GAMES</small>
          <h1>
            오늘 밤, 같이
            <br />
            <em>한 판 더.</em>
          </h1>
          <p>카드부터 주사위까지. 친구에게 방 코드만 보내면 돼요.</p>
          <a className="heroCta" href="#games">
            게임 둘러보기 <ArrowRight size={15} />
          </a>
        </div>
        <HeroArt />
      </section>
      <main className="home" id="games">
        <section>
          <div className="sectionTitle">
            <div>
              <small>THE GAME SHELF</small>
              <h2>게임 고르기</h2>
            </div>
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
        <Brand />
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
          <button
            className="accountButton"
            onClick={() => {
              setAccountOpen(true);
              void refresh();
            }}
          >
            <UserRound size={16} />
            {profile ? "내 전적" : "로그인"}
          </button>
        )}
      </header>
      {accountOpen && (
        <Suspense fallback={null}>
          <AccountDialog
            account={account}
            inRoom={!!state}
            close={() => {
              setAccountOpen(false);
              account.clearError();
            }}
          />
        </Suspense>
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
        <Suspense fallback={<Waiting />}>
          <Room s={state} send={request} locked={locked} />
        </Suspense>
      ) : (
        <Home send={request} locked={locked} username={profile?.username} />
      )}
      <footer>
        TABLE NO. 5 <span>✦</span> 친구끼리 즐기는 테이블 게임 · 게임 칩과
        점수는 한 판이 끝나면 초기화돼요.
      </footer>
    </div>
  );
}

const root = createRoot(document.getElementById("root")!);
if (import.meta.env.DEV && /^\/debug\/?$/.test(location.pathname)) {
  void Promise.all([import("./debug.tsx"), import("./room.tsx")]).then(
    ([{ Debug }, { Room }]) => root.render(<Debug RoomView={Room} />),
  );
} else {
  root.render(<App />);
}
