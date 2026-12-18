import { useEffect, useRef, type ReactNode } from "react";
import { ArrowRight, DoorOpen, UserRound, X } from "lucide-react";
import { catalog, type EntryIssue, type Id } from "../shared/games.ts";
import { Jacket } from "./jacket.tsx";
import { editionPace } from "./edition-pace.ts";
import { Rules, seats } from "./rules.tsx";
import "./entry-dialog.css";

type Entry = { type: "game"; game: Id } | { type: "join"; code: string };
type Props = {
  entry: Entry;
  name: string;
  changeName: (value: string) => void;
  joinOrCreate: () => void;
  login: () => void;
  close: () => void;
  guest: boolean;
  displayName?: string;
  retained?: { label?: string; returnToRoom: () => void };
  locked: boolean;
  busy: boolean;
  error: string;
  entryIssue?: EntryIssue;
  photos: boolean;
};

function Reader({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current;
    node?.showModal();
    node
      ?.querySelector<HTMLElement>("[data-entry-focus]")
      ?.focus({ preventScroll: true });
  }, []);
  return (
    <dialog
      ref={ref}
      className="entryDialog shellSheet"
      aria-labelledby="entryDialogTitle"
      onCancel={(event) => {
        // The rulebook opens a native modal above this one. React can bubble
        // its cancel event here even though only the topmost sheet closes.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        close();
      }}
    >
      <div className="entryCard">
        <div className="entryDialogHead">
          <h2 id="entryDialogTitle">{title}</h2>
          <button
            type="button"
            className="sheetClose"
            onClick={close}
            aria-label="닫기"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function EntryDialog({
  entry,
  name,
  changeName,
  joinOrCreate,
  login,
  close,
  guest,
  displayName,
  retained,
  locked,
  busy,
  error,
  entryIssue,
  photos,
}: Props) {
  const game = entry.type === "game" ? catalog[entry.game] : undefined;
  const joining = entry.type === "join";
  const nameField = useRef<HTMLInputElement>(null);
  const wrongName = !!error && entryIssue === "nickname";
  useEffect(() => {
    if (wrongName) {
      nameField.current?.focus({ preventScroll: true });
      nameField.current?.select();
    }
  }, [error, wrongName]);
  const tempo = entry.type === "game" ? editionPace(entry.game) : undefined;
  return (
    <Reader title={game?.name ?? "방 입장"} close={close}>
      {entry.type === "game" ? (
        <div className="entryGame">
          <Jacket game={entry.game} allowPhoto={photos} />
          <div className="entrySummary">
            <p className="entryGameMeta">
              {catalog[entry.game].kind} · {seats(entry.game)}
            </p>
            <p className="entryGamePace">
              플레이 길이{" "}
              <strong data-pace={tempo?.pace}>{tempo?.label}</strong>
            </p>
            <p id="entryIntro" data-entry-focus tabIndex={-1}>
              {catalog[entry.game].tag}
            </p>
            <Rules game={entry.game} />
          </div>
        </div>
      ) : (
        <p className="entryCodeNote">
          방 코드 <strong>{entry.code}</strong>
        </p>
      )}
      {retained ? (
        <div className="entryHost">
          <p>현재 방에서 나간 뒤 새 방을 만들거나 입장할 수 있어요.</p>
          {retained.label && (
            <button
              type="button"
              onClick={retained.returnToRoom}
              className="sheetAction"
            >
              {retained.label}
            </button>
          )}
        </div>
      ) : guest && !joining ? (
        <div className="entryHost">
          <p>
            방을 만들려면 로그인하세요. 친구 방에는 계정 없이 들어갈 수 있어요.
          </p>
          <button type="button" onClick={login} className="sheetAction">
            <UserRound size={17} />
            로그인하러 가기
          </button>
        </div>
      ) : (
        <form
          className="entryHost"
          onSubmit={(event) => {
            event.preventDefault();
            if (!locked && (name.trim() || !guest)) joinOrCreate();
          }}
        >
          {guest ? <label>
            닉네임
            <input
              ref={nameField}
              className="sheetField"
              aria-invalid={wrongName || undefined}
              aria-describedby={wrongName ? "entryError" : undefined}
              autoComplete="nickname"
              data-entry-focus={joining ? "" : undefined}
              maxLength={10}
              placeholder="이 방에서 쓸 이름"
              required={!joining || guest}
              value={name}
              onChange={(e) => changeName(e.target.value)}
            />
          </label> : <p>프로필 닉네임 <strong>{displayName}</strong>으로 {joining ? "입장" : "방을 만들어요"}.</p>}
          {error && (
            <p className="sheetError" id="entryError" role="alert">
              {error}
            </p>
          )}
          {joining && !guest && <small>연결이 끊겼다면 닉네임 없이도 원래 자리로 돌아갈 수 있어요.</small>}
          <button className="sheetAction" disabled={locked || (!name.trim() && guest)}>
            {joining ? <DoorOpen size={17} /> : <ArrowRight size={17} />}
            {busy
              ? joining
                ? "입장 중…"
                : "방 만드는 중…"
              : joining
                ? "입장하기"
                : "방 만들기"}
          </button>
        </form>
      )}
    </Reader>
  );
}
