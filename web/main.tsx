import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowRight, DoorOpen, Gamepad2, Users, UserRound } from "lucide-react";
import { useAccount } from "./account-model.ts";
import { catalog, ids } from "../shared/games.ts";
import type { Id, Request } from "../shared/games.ts";
import { Cover } from "./art.tsx";
import { invite, useSession } from "./session.ts";
import { Rules, seats } from "./rules.tsx";
import { Brand } from "./brand.tsx";
import "./style.css";
import "./lobby.css";
import heroWide from "./media/room05-1120.webp";
import heroSmall from "./media/room05-640.webp";

type Send = (m: Request) => void;
const Room = lazy(() =>
  import("./room.tsx").then((m) => ({ default: m.Room })),
);
const Friends = lazy(() => import("./friends.tsx"));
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
    <main className="clubLobby">
      <section className="hero" aria-labelledby="lobbyTitle">
        <picture className="clubPhoto">
          <source media="(min-width: 701px)" srcSet={heroWide} />
          <img
            src={heroSmall}
            alt=""
            width="640"
            height="427"
            fetchPriority="low"
            decoding="async"
          />
        </picture>
        <div className="coverCopy">
          <span className="coverRule" aria-hidden="true">
            <span>05</span>
          </span>
          <h1 id="lobbyTitle">
            오늘 밤,
            <br />
            다섯 번째 테이블.
          </h1>
          <p>친구들과 둘러앉아 즐기는 {ids.length}가지 테이블 게임.</p>
          <a className="heroCta" href="#entry">
            {joining ? "방 코드로 입장" : "새 테이블 열기"}
            <ArrowRight size={15} />
          </a>
        </div>
      </section>
      <aside className="entry ticket" id="entry" aria-label="방 입장">
        <div className="ticketHeading">
          <h2>{joining ? "초대받았나요?" : g.name}</h2>
          <p>{joining ? "친구가 보낸 6자리 방 코드를 입력하세요." : g.tag}</p>
          {username && (
            <div className="tabs">
              <button aria-pressed={!joining} onClick={() => join(false)}>
                <Gamepad2 size={16} />방 만들기
              </button>
              <button aria-pressed={joining} onClick={() => join(true)}>
                <DoorOpen size={16} />
                참여하기
              </button>
            </div>
          )}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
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
          <button className="primary" disabled={locked}>
            {joining ? "입장하기" : "방 만들고 초대하기"}
            <ArrowRight size={17} />
          </button>
        </form>
        {!joining && <Rules game={id} />}
        {joining && !username && (
          <p className="ticketHint">
            게스트도 입장할 수 있어요. 방 만들기와 전적 저장은 계정이 필요해요.
          </p>
        )}
      </aside>
      <section
        className="gameShelf"
        id="games"
        aria-labelledby="gameShelfHeading"
      >
        <div className="sectionTitle">
          <h2 id="gameShelfHeading">게임 고르기</h2>
          <nav aria-label="게임 종류">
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
            .map((i) => {
              const content = (
                <>
                  <div className="art">
                    <Cover id={i} />
                  </div>
                  <div className="caption">
                    <small aria-hidden="true">
                      {String(ids.indexOf(i) + 1).padStart(2, "0")} /{" "}
                      {catalog[i].kind}
                    </small>
                    <strong>{catalog[i].name}</strong>
                    <span>
                      <Users size={13} />
                      {seats(i)}
                    </span>
                  </div>
                </>
              );
              return (
                <article key={i} className="shelfItem">
                  <button
                    className="tile"
                    aria-pressed={!joining && i === id}
                    onClick={() => choose(i)}
                  >
                    {content}
                  </button>
                  <Rules game={i} compact />
                </article>
              );
            })}
        </div>
      </section>
    </main>
  );
}
function App() {
  const { state, online, busy, error, request, friends } = useSession();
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
        {friends && friends.username === profile?.username && (
          <Suspense fallback={null}>
            <Friends
              key={friends.username}
              list={friends}
              room={state}
              send={request}
              locked={locked}
              error={error}
            />
          </Suspense>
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
