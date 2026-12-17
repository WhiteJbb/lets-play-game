import { useEffect, useRef, type ReactNode } from "react";
import { ArrowRight, DoorOpen, UserRound, X } from "lucide-react";
import { catalog, type Id } from "../shared/games.ts";
import { Jacket } from "./jacket.tsx";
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
  locked: boolean;
  busy: boolean;
  error: string;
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
  locked,
  busy,
  error,
  photos,
}: Props) {
  const game = entry.type === "game" ? catalog[entry.game] : undefined;
  const joining = entry.type === "join";
  return (
    <Reader title={game?.name ?? "방 입장"} close={close}>
      {entry.type === "game" ? (
        <div className="entryGame">
          <Jacket game={entry.game} allowPhoto={photos} />
          <div className="entrySummary">
            <p className="entryGameMeta">
              {catalog[entry.game].kind} · {seats(entry.game)}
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
      {guest && !joining ? (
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
            if (!locked && name.trim()) joinOrCreate();
          }}
        >
          <label>
            닉네임
            <input
              className="sheetField"
              aria-invalid={!!error || undefined}
              aria-describedby={error ? "entryError" : undefined}
              autoComplete="nickname"
              data-entry-focus={joining ? "" : undefined}
              maxLength={10}
              placeholder="이 방에서 쓸 이름"
              required
              value={name}
              onChange={(e) => changeName(e.target.value)}
            />
          </label>
          {error && (
            <p className="sheetError" id="entryError" role="alert">
              {error}
            </p>
          )}
          <button className="sheetAction" disabled={locked || !name.trim()}>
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
