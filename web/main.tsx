import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { MouseEvent } from "react";
import { homeRoom, roomUrl } from "./room-location.ts";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  GalleryHorizontalEnd,
  LayoutGrid,
  Users,
  UserRound,
} from "lucide-react";
import { useAccount } from "./account-model.ts";
import { catalog, ids } from "../shared/games.ts";
import type { EntryIssue, Id, Request } from "../shared/games.ts";
import { Jacket } from "./jacket.tsx";
import { editionPace } from "./edition-pace.ts";
import { hasRoomSeat, invite, useSession } from "./session.ts";
import { roomEntryCode } from "./room-entry.ts";
import { Rules, seats } from "./rules.tsx";
import { Brand } from "./brand.tsx";
import "./style.css";
import "./lobby.css";
import "./collection.css";
import "./printed-type.css";
import "./shell-surfaces.css";
import "./material-atlas.css";
import "./table-controls.css";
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
const cleanName = (value: string) => value.trim().normalize("NFC");
const AccountDialog = lazy(() =>
  import("./account.tsx").then((m) => ({ default: m.AccountDialog })),
);
const Waiting = () => (
  <div className="panel loading" role="status">
    게임을 불러오는 중…
  </div>
);
function Edition({ game, photos }: { game: Id; photos: boolean }) {
  const { pace, label } = editionPace(game);
  return (
    <>
      <Jacket game={game} allowPhoto={photos} />
      <span className="editionCaption">
        <strong>{catalog[game].name}</strong>
        <span className="editionFacts">
          <span className="editionSeats">
            <Users aria-hidden size={13} />
            {seats(game)}
          </span>
          <span
            className="editionPace"
            data-pace={pace}
            id={"edition-pace-" + game}
          >
            {label}
          </span>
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
  displayName,
  error,
  entryIssue,
  openLogin,
  accountOpen,
  retained,
}: {
  send: Send;
  locked: boolean;
  busy: boolean;
  online: boolean;
  username?: string;
  displayName?: string;
  error: string;
  entryIssue?: EntryIssue;
  openLogin: () => void;
  accountOpen: boolean;
  retained?: { code: string; label?: string; returnToRoom: () => void };
}) {
  // Select once when the title mounts. The pre-rendered picture in the
  // static shell already negotiated the same source; avoid rebuilding a
  // <picture> element while image enumeration is still in progress.
  const [hero] = useState(() =>
    window.matchMedia("(min-width: 701px)").matches ? heroWide : heroSmall,
  );
  const [kind, filter] = useState("전체");
  const [expanded, expand] = useState(false);
  const compactOffset = useRef(0);
  const [name, nick] = useState(
    () => localStorage.getItem("hanpan.name") ?? "",
  );
  const [code, edit] = useState(() => invite() ?? "");
  const [entry, showEntry] = useState<Entry | undefined>(() => {
    const linked = roomEntryCode(invite() ?? "", location);
    return linked && !hasRoomSeat(linked)
      ? { type: "join", code: linked }
      : undefined;
  });
  const [continueGame, setContinueGame] = useState<Id>();
  const [submitted, setSubmitted] = useState<"quick" | "modal">();
  const [localCodeError, setLocalCodeError] = useState("");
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
    if (!node || expanded) return;
    node.scrollTo({ left: compactOffset.current, behavior: "instant" });
    const observer = new ResizeObserver(updateEdges);
    observer.observe(node);
    updateEdges();
    return () => observer.disconnect();
  }, [kind, expanded]);
  useEffect(() => {
    if (continueGame && !accountOpen) {
      showEntry({ type: "game", game: continueGame });
      setContinueGame(undefined);
    }
  }, [continueGame, accountOpen]);
  useEffect(() => {
    if (!submitted || busy || !error || previousError.current === error) return;
    if (entryIssue === "roomCode") {
      showEntry(undefined);
      setSubmitted("quick");
      const frame = requestAnimationFrame(() => {
        codeEl.current?.focus({ preventScroll: true });
        codeEl.current?.select();
      });
      return () => cancelAnimationFrame(frame);
    }
    if (submitted === "quick" && entryIssue === "nickname")
      showEntry({ type: "join", code });
  }, [submitted, busy, error, entryIssue, code]);
  function closeEntry() {
    previousError.current = error;
    showEntry(undefined);
    setSubmitted(undefined);
    requestAnimationFrame(() =>
      (initiator.current ?? codeEl.current)?.focus({ preventScroll: true }),
    );
  }
  function submitCode() {
    if (locked || retained) return;
    const parsed = roomEntryCode(code, location);
    if (!parsed) {
      setLocalCodeError(
        "6자리 방 코드나 이 사이트의 초대 링크를 입력해 주세요.",
      );
      codeEl.current?.focus();
      codeEl.current?.select();
      return;
    }
    setLocalCodeError("");
    edit(parsed);
    initiator.current = codeEl.current;
    previousError.current = "";
    const draft = cleanName(name);
    if (draft || username) {
      setSubmitted("quick");
      send({ kind: "join", code: parsed, name: username ? undefined : draft });
    } else {
      setSubmitted(undefined);
      showEntry({ type: "join", code: parsed });
    }
  }
  function submitEntry() {
    const nickname = cleanName(name);
    if (
      retained ||
      !entry ||
      (!nickname && !username) ||
      locked ||
      (entry.type === "game" && !username)
    )
      return;
    previousError.current = "";
    setSubmitted("modal");
    send(
      entry.type === "game"
        ? { kind: "create", game: entry.game, name: username ? undefined : nickname }
        : { kind: "join", code: entry.code, name: username ? undefined : nickname },
    );
  }
  function chooseKind(next: string) {
    if (kind !== next) compactOffset.current = 0;
    filter(next);
  }
  function toggleCollection() {
    if (!expanded) compactOffset.current = rail.current?.scrollLeft ?? 0;
    expand(!expanded);
  }
  function browse(direction: number) {
    const node = rail.current;
    if (node)
      node.scrollBy({ left: direction * Math.round(0.82 * node.clientWidth) });
  }
  const codeError =
    localCodeError ||
    (!entry && submitted === "quick" && error && previousError.current !== error
      ? error
      : "");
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
          <h1 id="lobbyTitle" className="editionMark">
            <span>TABLE</span>
            <span className="editionNumber">
              <i>No.</i> 5
            </span>
          </h1>
          {retained ? (
            <section className="titleJoin lobbyReturn" aria-label="현재 방">
              <p role="status">
                방 <strong>{retained.code}</strong>에 자리가 남아 있어요.
              </p>
              {retained.label && (
                <button
                  type="button"
                  id="returnToRoom"
                  className="heroCta"
                  onClick={retained.returnToRoom}
                >
                  <DoorOpen size={16} aria-hidden="true" /> {retained.label}
                </button>
              )}
              <a
                className="collectionLink"
                href="#games"
                onClick={(event) => {
                  event.preventDefault();
                  document
                    .getElementById("games")
                    ?.scrollIntoView({ block: "start" });
                }}
              >
                게임 둘러보기 <ArrowRight size={13} aria-hidden="true" />
              </a>
            </section>
          ) : (
            <form
              className="titleJoin"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                submitCode();
              }}
            >
              <label htmlFor="roomCodeInput">방 코드 또는 초대 링크</label>
              <div className="titleJoinControls">
                <input
                  ref={codeEl}
                  className="code"
                  id="roomCodeInput"
                  value={code}
                  aria-invalid={
                    !!localCodeError ||
                    (entryIssue === "roomCode" && !!codeError) ||
                    undefined
                  }
                  aria-describedby={codeError ? "roomCodeError" : undefined}
                  autoCapitalize="off"
                  autoComplete="off"
                  spellCheck={false}
                  title="친구에게 받은 6자리 방 코드나 초대 링크"
                  placeholder="ABCD23"
                  onChange={(event) => {
                    const value = event.target.value;
                    setLocalCodeError("");
                    setSubmitted(undefined);
                    previousError.current = error;
                    edit(
                      roomEntryCode(value, location) ??
                        (/^[a-z0-9\s]{0,6}$/i.test(value)
                          ? value.toUpperCase().replace(/\s/g, "")
                          : value),
                    );
                  }}
                />
                <button className="heroCta" disabled={locked}>
                  <DoorOpen size={16} />
                  {busy && submitted === "quick" ? "연결 중…" : "입장"}
                </button>
              </div>
              {codeError && (
                <p className="titleJoinError" id="roomCodeError" role="alert">
                  {codeError}
                </p>
              )}
              <a className="collectionLink" href="#games">
                게임 둘러보기 <ArrowRight size={13} />
              </a>
            </form>
          )}
        </div>
      </section>
      <section
        className="gameShelf collection"
        id="games"
        aria-labelledby="gameShelfHeading"
        data-expanded={expanded}
      >
        <div className="sectionTitle">
          <div className="collectionHeading">
            <h2 id="gameShelfHeading">게임 고르기</h2>
            <span aria-live="polite">{games.length}종</span>
          </div>
          <button
            type="button"
            className="shelfToggle"
            aria-expanded={expanded}
            aria-controls="gameRail"
            onClick={toggleCollection}
          >
            {expanded ? (
              <GalleryHorizontalEnd size={15} aria-hidden="true" />
            ) : (
              <LayoutGrid size={15} aria-hidden="true" />
            )}
            {expanded ? "선반 보기" : "전체 보기"}
          </button>
          <nav aria-label="게임 종류">
            {["전체", "카드", "주사위", "보드"].map((k) => (
              <button
                key={k}
                aria-pressed={k === kind}
                onClick={() => chooseKind(k)}
              >
                {k}
              </button>
            ))}
          </nav>
          {!expanded && (
            <div className="browseButtons">
              <button
                type="button"
                aria-label="이전 게임 보기"
                aria-controls="gameRail"
                disabled={edges.start}
                onClick={() => browse(-1)}
              >
                <ChevronLeft size={19} />
              </button>
              <button
                type="button"
                aria-label="다음 게임 보기"
                aria-controls="gameRail"
                disabled={edges.end}
                onClick={() => browse(1)}
              >
                <ChevronRight size={19} />
              </button>
            </div>
          )}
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
                aria-describedby={"edition-pace-" + i}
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
              게임을 불러오는 중…
            </p>
          }
        >
          <EntryDialog
            key={entry.type === "game" ? entry.game : entry.code}
            entry={entry}
            name={name}
            changeName={(value) => {
              previousError.current = error;
              nick(value);
            }}
            joinOrCreate={submitEntry}
            close={closeEntry}
            login={() => {
              if (entry.type === "game") setContinueGame(entry.game);
              showEntry(undefined);
              openLogin();
            }}
            guest={!username}
            displayName={displayName}
            retained={retained}
            locked={locked}
            busy={busy}
            photos={online}
            error={
              submitted &&
              previousError.current !== error &&
              entryIssue !== "roomCode"
                ? error
                : ""
            }
            entryIssue={entryIssue}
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
  const {
    state,
    online,
    busy,
    error,
    errorSource,
    entryIssue,
    request,
    friends,
  } = useSession();
  const tableError = errorSource === "table" ? error : "";
  const locked = !online || busy;
  const account = useAccount();
  const [accountOpen, setAccountOpen] = useState(false);
  const [rankTab, setRankTab] = useState<"awards">();
  const accountOpener = useRef<HTMLButtonElement | undefined>(undefined);
  const [lobbyRoom, setLobbyRoom] = useState(homeRoom);
  const [focusRoom, setFocusRoom] = useState(false);
  const showRoom = !!state && lobbyRoom !== state.code;
  const retainedRoom =
    lobbyRoom && (state?.code === lobbyRoom || hasRoomSeat(lobbyRoom))
      ? lobbyRoom
      : undefined;
  useEffect(() => {
    const sync = () => setLobbyRoom(homeRoom());
    addEventListener("popstate", sync);
    return () => removeEventListener("popstate", sync);
  }, []);
  useEffect(() => {
    if (lobbyRoom && !state && !hasRoomSeat(lobbyRoom)) setLobbyRoom(undefined);
  }, [lobbyRoom, state]);
  function goHome(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    // Keep the anchor usable with modified clicks, but never reload the
    // current document when Home merely toggles a live room's local view.
    if (location.pathname !== "/") return;
    event.preventDefault();
    if (showRoom && state) {
      history.pushState({ t5HomeRoom: state.code }, "", roomUrl());
      setLobbyRoom(state.code);
      setFocusRoom(false);
      requestAnimationFrame(() => {
        window.scrollTo({ top: 0, behavior: "instant" });
        document.getElementById("returnToRoom")?.focus({ preventScroll: true });
      });
    } else {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }
  function returnToRoom() {
    if (!state || state.code !== retainedRoom) return;
    history.pushState(null, "", roomUrl(state.code));
    setLobbyRoom(undefined);
    setFocusRoom(true);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  const accountTrigger = useRef<HTMLButtonElement>(null);
  const [inviteAnchor, setInviteAnchor] = useState<HTMLButtonElement>();
  const profile = account.data?.profile;
  const saved = state?.record?.saved;
  const refresh = account.refresh;
  const openLogin = () => {
    setRankTab(undefined);
    accountOpener.current = undefined;
    setAccountOpen(true);
    void refresh();
  };
  const openRankAccount = (opener: HTMLButtonElement, tab?: "awards") => {
    accountOpener.current = opener;
    setRankTab(tab);
    setAccountOpen(true);
    void refresh();
  };
  useEffect(() => {
    if (saved) void refresh();
  }, [saved, refresh]);
  return (
    <div className={showRoom ? "frame" : "frame titleFrame"}>
      <header>
        <Brand onHome={goHome} />
        <span className={"connection " + (!online ? "offline" : "")}>
          {online ? "연결됨" : "연결 중…"}
        </span>
        {friends && friends.username === profile?.username && (
          <Suspense fallback={null}>
            <Friends
              key={friends.username}
              list={friends}
              inviteAnchor={inviteAnchor}
              clearInviteAnchor={() => setInviteAnchor(undefined)}
              room={state}
              send={request}
              locked={locked}
              error={errorSource === "friends" ? error : ""}
            />
          </Suspense>
        )}
        {profile?.role === "admin" && <a className="accountButton" href="/?admin=1" target="_blank" rel="noopener">운영 현황</a>}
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
            rankTab={rankTab}
            rankVersion={state?.rankResult?.matchId}
            close={() => {
              setAccountOpen(false);
              account.clearError();
              requestAnimationFrame(() => {
                const opener = accountOpener.current;
                accountOpener.current = undefined;
                const target = opener?.isConnected
                  ? opener
                  : accountTrigger.current;
                // A result sheet can still be modal beneath the account sheet.
                // Restore its title button, but never focus behind another modal.
                const modals = [...document.querySelectorAll("dialog[open]")];
                if (target && modals.every((modal) => modal.contains(target)))
                  target.focus({ preventScroll: true });
              });
            }}
          />
        </Suspense>
      )}
      {showRoom && state ? (
        <Suspense fallback={<Waiting />}>
          <Room
            s={state}
            send={request}
            locked={locked}
            error={tableError}
            reconnecting={!online}
            onHome={goHome}
            focusOnMount={focusRoom}
            openRankAccount={profile ? openRankAccount : undefined}
            openFriendInvite={
              friends && friends.username === profile?.username
                ? setInviteAnchor
                : undefined
            }
          />
        </Suspense>
      ) : (
        <Home
          send={request}
          locked={locked}
          busy={busy}
          online={online}
          username={profile?.username}
          displayName={profile?.displayName}
          error={tableError}
          entryIssue={errorSource === "table" ? entryIssue : undefined}
          openLogin={openLogin}
          accountOpen={accountOpen}
          retained={
            retainedRoom
              ? {
                  code: retainedRoom,
                  label:
                    state?.code !== retainedRoom
                      ? undefined
                      : state.table
                        ? "게임으로 돌아가기"
                        : "대기실로 돌아가기",
                  returnToRoom,
                }
              : undefined
          }
        />
      )}
      <footer>칩과 점수는 판마다 초기화돼요.</footer>
    </div>
  );
}

const root = createRoot(document.getElementById("root")!);
if (import.meta.env.DEV && /^\/debug\/?$/.test(location.pathname)) {
  void Promise.all([import("./debug.tsx"), import("./room.tsx")]).then(
    ([{ Debug }, { Room }]) => root.render(<Debug RoomView={Room} />),
  );
} else if (new URLSearchParams(location.search).get("admin") === "1") {
  void import("./admin-status.tsx").then(({ AdminStatusPage }) => root.render(<AdminStatusPage />));
} else {
  root.render(<App />);
}
