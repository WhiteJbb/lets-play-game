import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Gamepad2,
  Users,
  UserRound,
} from "lucide-react";
import { useAccount } from "./account-model.ts";
import { catalog, ids } from "../shared/games.ts";
import type { Id, Request } from "../shared/games.ts";
import { Jacket } from "./jacket.tsx";
import { invite, useSession } from "./session.ts";
import { Rules, seats } from "./rules.tsx";
import { Brand } from "./brand.tsx";
import "./style.css";
import "./lobby.css";
import "./collection.css";
import "./printed-type.css";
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
function Edition({ game, photos }: { game: Id; photos: boolean }) {
  return (
    <>
      <Jacket game={game} allowPhoto={photos} />
      <span className="editionCaption">
        <strong>{catalog[game].name}</strong>
        <span>
          <Users aria-hidden size={14} />
          {seats(game)}
        </span>
      </span>
    </>
  );
}
function Home({
  send,
  locked,
  busy,
  online,
  username,
}: {
  send: Send;
  locked: boolean;
  busy: boolean;
  online: boolean;
  username?: string;
}) {
  // Select once when the title mounts. The pre-rendered picture in the
  // static shell already negotiated the same source; avoid rebuilding a
  // <picture> element while image enumeration is still in progress.
  const [hero] = useState(() =>
    window.matchMedia("(min-width: 701px)").matches ? heroWide : heroSmall,
  );
  const [id, set] = useState<Id>("yacht");
  const [kind, filter] = useState("전체");
  const [joinRequested, join] = useState(!!invite());
  const joining = !username || joinRequested;
  const [name, nick] = useState(localStorage.getItem("hanpan.name") ?? "");
  const [code, edit] = useState(invite() ?? "");
  const g = catalog[id];
  const rail = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const games = ids.filter((i) => kind === "전체" || catalog[i].kind === kind);
  function updateEdges() {
    const node = rail.current;
    if (!node) return;
    const start = node.scrollLeft <= 6;
    const end = node.scrollLeft + node.clientWidth >= node.scrollWidth - 6;
    setEdges((old) =>
      old.start === start && old.end === end ? old : { start, end },
    );
  }
  useEffect(() => {
    const node = rail.current;
    if (!node) return;
    const observer = new ResizeObserver(updateEdges);
    observer.observe(node);
    updateEdges();
    return () => observer.disconnect();
  }, [kind]);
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
    if (username)
      document.getElementById("entry")?.scrollIntoView({ block: "nearest" });
  }
  function browse(direction: number) {
    const node = rail.current;
    if (node)
      node.scrollBy({ left: direction * Math.round(0.82 * node.clientWidth) });
  }
  return (
    <main className="clubLobby">
      <section className="hero titleStage" aria-labelledby="lobbyTitle">
        <div className="clubPhoto">
          <img
            src={hero}
            alt=""
            width="640"
            height="427"
            fetchPriority="low"
            decoding="async"
          />
        </div>
        <div className="coverCopy">
          <p className="titleKicker">친구들과 즐기는 테이블 게임</p>
          <h1 id="lobbyTitle" className="editionMark">
            <span>TABLE</span>
            <span className="editionNumber">
              <i>No.</i> 5
            </span>
          </h1>
          <div className="titleActions">
            <a className="heroCta" href="#entry">
              {joining ? "방 코드로 입장" : "새 테이블 열기"}
              <ArrowRight size={15} />
            </a>
            <a className="collectionLink" href="#games">
              게임 둘러보기
            </a>
          </div>
        </div>
      </section>
      <aside className="entry ticket" id="entry" aria-label="방 입장">
        <div className="ticketTop">
          {username && (
            <div className="tabs" aria-label="테이블 이용 방법">
              <button aria-pressed={!joining} onClick={() => join(false)}>
                <Gamepad2 size={16} />방 만들기
              </button>
              <button aria-pressed={joining} onClick={() => join(true)}>
                <DoorOpen size={16} />
                참여하기
              </button>
            </div>
          )}
          <div className="ticketHeading" aria-live="polite">
            <h2>{joining ? "초대받은 방에 입장" : g.name}</h2>
            <p>
              {joining ? "친구에게 받은 6자리 코드를 사용하세요." : seats(id)}
            </p>
          </div>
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
            {busy
              ? "테이블 연결 중…"
              : joining
                ? "입장하기"
                : "방 만들고 초대하기"}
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
        className="gameShelf collection"
        id="games"
        aria-labelledby="gameShelfHeading"
      >
        <div className="sectionTitle">
          <div className="collectionHeading">
            <h2 id="gameShelfHeading">게임 컬렉션</h2>
            <span aria-live="polite">{games.length}종</span>
          </div>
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
          <div className="browseButtons">
            <button
              type="button"
              aria-label="앞쪽 게임 보기"
              aria-controls="gameRail"
              disabled={edges.start}
              onClick={() => browse(-1)}
            >
              <ChevronLeft size={19} />
            </button>
            <button
              type="button"
              aria-label="뒤쪽 게임 보기"
              aria-controls="gameRail"
              disabled={edges.end}
              onClick={() => browse(1)}
            >
              <ChevronRight size={19} />
            </button>
          </div>
        </div>
        <div
          key={kind}
          ref={rail}
          onScroll={updateEdges}
          className="games collectionRail"
          id="gameRail"
        >
          {games.map((i) => (
            <article
              key={i}
              className="shelfItem collectionEdition"
              data-game={i}
              data-selected={!joining && i === id}
            >
              {username ? (
                <button
                  className="tile"
                  aria-label={catalog[i].name + " " + seats(i)}
                  aria-pressed={!joining && i === id}
                  onClick={() => choose(i)}
                >
                  <Edition game={i} photos={online} />
                </button>
              ) : (
                <Rules game={i}>
                  <Edition game={i} photos={online} />
                </Rules>
              )}
              <Rules game={i} compact />
            </article>
          ))}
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
    <div className={state ? "frame" : "frame titleFrame"}>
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
      {error && !state && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {state ? (
        <Suspense fallback={<Waiting />}>
          <Room
            s={state}
            send={request}
            locked={locked}
            error={error}
            reconnecting={!online}
          />
        </Suspense>
      ) : (
        <Home
          send={request}
          locked={locked}
          busy={busy}
          online={online}
          username={profile?.username}
        />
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
