import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Users,
  UserRound,
} from "lucide-react";
import { useAccount } from "./account-model.ts";
import { catalog, ids } from "../shared/games.ts";
import type { Id, Request } from "../shared/games.ts";
import { Jacket } from "./jacket.tsx";
import { hasRoomSeat, invite, useSession } from "./session.ts";
import { Rules, seats } from "./rules.tsx";
import { Brand } from "./brand.tsx";
import "./style.css";
import "./lobby.css";
import "./collection.css";
import "./printed-type.css";
import "./shell-surfaces.css";
import heroWide from "./media/room05-1120.webp";
import heroSmall from "./media/room05-640.webp";

type Send = (m: Request) => void;
const Room = lazy(() =>
  import("./room.tsx").then((m) => ({ default: m.Room })),
);
const Friends = lazy(() => import("./friends.tsx"));
const EntryDialog = lazy(() =>
  import("./entry-dialog.tsx").then((m) => ({ default: m.EntryDialog })),
);
type Entry = { type: "game"; game: Id } | { type: "join"; code: string };
const roomCode = /^[A-HJ-NP-Z2-9]{6}$/;
const cleanName = (value: string) => value.trim().normalize("NFC");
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
  error,
  openLogin,
  accountOpen,
}: {
  send: Send;
  locked: boolean;
  busy: boolean;
  online: boolean;
  username?: string;
  error: string;
  openLogin: () => void;
  accountOpen: boolean;
}) {
  // Select once when the title mounts. The pre-rendered picture in the
  // static shell already negotiated the same source; avoid rebuilding a
  // <picture> element while image enumeration is still in progress.
  const [hero] = useState(() =>
    window.matchMedia("(min-width: 701px)").matches ? heroWide : heroSmall,
  );
  const [kind, filter] = useState("전체");
  const [name, nick] = useState(
    () => localStorage.getItem("hanpan.name") ?? "",
  );
  const [code, edit] = useState(() => invite() ?? "");
  const [entry, showEntry] = useState<Entry | undefined>(() => {
    const linked = invite();
    return linked && roomCode.test(linked) && !hasRoomSeat(linked)
      ? { type: "join", code: linked }
      : undefined;
  });
  const [continueGame, setContinueGame] = useState<Id>();
  const [submitted, setSubmitted] = useState<"quick" | "modal">();
  const codeEl = useRef<HTMLInputElement>(null);
  const initiator = useRef<HTMLElement>(null);
  const previousError = useRef("");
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
  useEffect(() => {
    if (continueGame && !accountOpen) {
      showEntry({ type: "game", game: continueGame });
      setContinueGame(undefined);
    }
  }, [continueGame, accountOpen]);
  useEffect(() => {
    if (submitted === "quick" && !busy && error.includes("닉네임")) {
      showEntry({ type: "join", code });
    }
  }, [submitted, busy, error, code]);
  function closeEntry() {
    previousError.current = error;
    showEntry(undefined);
    setSubmitted(undefined);
    requestAnimationFrame(() =>
      (initiator.current ?? codeEl.current)?.focus({ preventScroll: true }),
    );
  }
  function submitCode() {
    if (!roomCode.test(code) || locked) return;
    initiator.current = codeEl.current;
    previousError.current = "";
    const remembered = cleanName(localStorage.getItem("hanpan.name") ?? "");
    if (remembered) {
      nick(remembered);
      setSubmitted("quick");
      send({ kind: "join", code, name: remembered });
    } else {
      setSubmitted(undefined);
      showEntry({ type: "join", code });
    }
  }
  function submitEntry() {
    const nickname = cleanName(name);
    if (!entry || !nickname || locked || (entry.type === "game" && !username))
      return;
    previousError.current = "";
    localStorage.setItem("hanpan.name", nickname);
    setSubmitted("modal");
    send(
      entry.type === "game"
        ? { kind: "create", game: entry.game, name: nickname }
        : { kind: "join", code: entry.code, name: nickname },
    );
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
          <form
            className="titleJoin"
            onSubmit={(event) => {
              event.preventDefault();
              submitCode();
            }}
          >
            <label htmlFor="roomCodeInput">
              방 초대 코드 <span>6자리</span>
            </label>
            <div className="titleJoinControls">
              <input
                ref={codeEl}
                className="code"
                id="roomCodeInput"
                value={code}
                maxLength={6}
                pattern="[A-HJ-NP-Z2-9]{6}"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                title="친구에게 받은 6자리 방 초대 코드"
                placeholder="ABCD23"
                required
                onChange={(event) => {
                  setSubmitted(undefined);
                  previousError.current = error;
                  edit(event.target.value.toUpperCase().replace(/\s/g, ""));
                }}
              />
              <button className="heroCta" disabled={locked}>
                <DoorOpen size={16} />
                {busy && submitted === "quick" ? "연결 중…" : "입장"}
              </button>
            </div>
            {!entry &&
            submitted === "quick" &&
            error &&
            previousError.current !== error ? (
              <p className="titleJoinError" role="alert">
                {error}
              </p>
            ) : (
              <a className="collectionLink" href="#games">
                게임 둘러보기 <ArrowRight size={13} />
              </a>
            )}
          </form>
        </div>
      </section>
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
              data-selected={entry?.type === "game" && entry.game === i}
            >
              <button
                className="tile"
                aria-label={catalog[i].name + " " + seats(i)}
                aria-haspopup="dialog"
                onClick={(event) => {
                  initiator.current = event.currentTarget;
                  previousError.current = error;
                  setSubmitted(undefined);
                  showEntry({ type: "game", game: i });
                }}
              >
                <Edition game={i} photos={online} />
              </button>
              <Rules game={i} compact />
            </article>
          ))}
        </div>
      </section>
      {entry && (
        <Suspense
          fallback={
            <p className="entryLoading" role="status">
              테이블 준비 중…
            </p>
          }
        >
          <EntryDialog
            key={entry.type === "game" ? entry.game : entry.code}
            entry={entry}
            name={name}
            changeName={nick}
            joinOrCreate={submitEntry}
            close={closeEntry}
            login={() => {
              if (entry.type === "game") setContinueGame(entry.game);
              showEntry(undefined);
              openLogin();
            }}
            guest={!username}
            locked={locked}
            busy={busy}
            photos={online}
            error={submitted && previousError.current !== error ? error : ""}
          />
        </Suspense>
      )}
      {!entry && !submitted && error && previousError.current !== error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
    </main>
  );
}
function App() {
  const { state, online, busy, error, errorSource, request, friends } =
    useSession();
  const tableError = errorSource === "table" ? error : "";
  const locked = !online || busy;
  const account = useAccount();
  const [accountOpen, setAccountOpen] = useState(false);
  const accountTrigger = useRef<HTMLButtonElement>(null);
  const profile = account.data?.profile;
  const saved = state?.record?.saved;
  const refresh = account.refresh;
  const openLogin = () => {
    setAccountOpen(true);
    void refresh();
  };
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
              error={errorSource === "friends" ? error : ""}
            />
          </Suspense>
        )}
        {(!state || profile) && (
          <button
            ref={accountTrigger}
            className="accountButton"
            onClick={openLogin}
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
              requestAnimationFrame(() => {
                if (!document.querySelector("dialog[open]"))
                  accountTrigger.current?.focus({ preventScroll: true });
              });
            }}
          />
        </Suspense>
      )}
      {state ? (
        <Suspense fallback={<Waiting />}>
          <Room
            s={state}
            send={request}
            locked={locked}
            error={tableError}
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
          error={tableError}
          openLogin={openLogin}
          accountOpen={accountOpen}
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
