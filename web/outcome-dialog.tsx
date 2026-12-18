import { containDialogTab } from "./dialog-keyboard.ts";
import { Flag, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Snapshot } from "../shared/games.ts";
import "./outcome-dialog.css";

const seenKey = "tn5.seen-results-v1";
export function outcomeKey(snapshot: Snapshot) {
  return [
    snapshot.game,
    snapshot.code,
    snapshot.boardVersion ?? snapshot.rev,
    snapshot.me,
  ].join(":");
}
export function outcomeSeen(key: string) {
  try {
    return (
      JSON.parse(sessionStorage.getItem(seenKey) ?? "[]") as string[]
    ).includes(key);
  } catch {
    return false;
  }
}
export function markOutcomeSeen(key: string) {
  try {
    const entries = JSON.parse(
      sessionStorage.getItem(seenKey) ?? "[]",
    ) as string[];
    sessionStorage.setItem(
      seenKey,
      JSON.stringify(
        [...entries.filter((item) => item !== key), key].slice(-40),
      ),
    );
  } catch {
    /* Storage may be disabled; component-level once still applies. */
  }
}

export function OutcomeDialog({
  snapshot,
  solo,
  ready = true,
  label,
  reopen,
  board,
  children,
}: {
  snapshot: Snapshot;
  solo: boolean;
  ready?: boolean;
  label: string;
  reopen?: ReactNode;
  board?: string;
  children: (close: (review?: boolean) => void) => ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [showing, setShowing] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const handled = useRef(false);
  const frame = useRef(0);
  const reviewBoard = useRef(false);
  const match = outcomeKey(snapshot);
  const open = () => {
    const node = dialog.current;
    if (!node || node.open || !ready) return false;
    if (document.querySelector("dialog[open]")) return false;
    node.showModal();
    setShowing(true);
    handled.current = true;
    if (!solo) markOutcomeSeen(match);
    closeButton.current?.focus({ preventScroll: true });
    return true;
  };
  useEffect(() => {
    if (!ready || handled.current || (!solo && outcomeSeen(match))) return;
    const retry = () => {
      if (!handled.current) open();
    };
    if (open()) return;
    const observer = new MutationObserver((entries) => {
      if (
        entries.some(
          (item) =>
            item.type === "childList" ||
            item.target instanceof HTMLDialogElement,
        )
      ) {
        retry();
        if (handled.current) observer.disconnect();
      }
    });
    observer.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
      childList: true,
    });
    return () => observer.disconnect();
  }, [match, ready, solo]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const close = (review = false) => {
    reviewBoard.current = review;
    setShowing(false);
    dialog.current?.close();
  };
  return (
    <>
      <button
        className="outcomeReopen"
        type="button"
        ref={opener}
        aria-haspopup="dialog"
        disabled={!ready}
        onClick={open}
      >
        <Flag size={16} aria-hidden="true" />
        {reopen ?? "결과 자세히 보기"}
      </button>
      <dialog
        onKeyDown={containDialogTab}
        className="outcomeDialog"
        ref={dialog}
        aria-label={label}
        data-game={snapshot.game}
        data-outcome={snapshot.table?.outcome}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClose={() => {
          setShowing(false);
          frame.current = requestAnimationFrame(() => {
            const target =
              reviewBoard.current && board
                ? document.getElementById(board)
                : null;
            reviewBoard.current = false;
            if (!document.querySelector("dialog[open]"))
              (target ?? opener.current)?.focus({ preventScroll: true });
          });
        }}
      >
        <div className="outcomeFrame">
          <header className="outcomeChrome">
            <span>
              TABLE NO. 5 <i aria-hidden="true" /> 경기 결과
            </span>
            <button
              ref={closeButton}
              type="button"
              aria-label="결과 닫기"
              onClick={() => close()}
              onKeyDown={(event) => {
                if (
                  event.repeat &&
                  (event.key === "Enter" || event.key === " ")
                )
                  event.preventDefault();
              }}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </header>
          {showing ? children(close) : null}
        </div>
      </dialog>
    </>
  );
}
