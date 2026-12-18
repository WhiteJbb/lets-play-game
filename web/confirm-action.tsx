import { containDialogTab } from "./dialog-keyboard.ts";
import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import "./confirm-action.css";

/** Native top-layer dialog also works when the table owns fullscreen. */
export function ConfirmAction({
  heading,
  context = "테이블 관리",
  cancelLabel = "계속 플레이",
  detail,
  action,
  busy,
  close,
  accept,
}: {
  heading: string;
  context?: string;
  cancelLabel?: string;
  detail: string;
  action: string;
  busy: boolean;
  close: () => void;
  accept: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    const node = ref.current;
    const opener = document.activeElement;
    node?.showModal();
    cancel.current?.focus({ preventScroll: true });
    return () => {
      node?.close();
      requestAnimationFrame(() => {
        if (
          opener instanceof HTMLElement &&
          opener.isConnected &&
          [...document.querySelectorAll("dialog[open]")].every((d) =>
            d.contains(opener),
          )
        )
          opener.focus({ preventScroll: true });
      });
    };
  }, []);
  return (
    <dialog
      onKeyDown={containDialogTab}
      ref={ref}
      className="confirmAction shellSheet"
      role="alertdialog"
      aria-labelledby={id}
      aria-describedby={id + "-detail"}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <span>{context}</span>
        <button
          className="sheetClose"
          aria-label="확인 창 닫기"
          onClick={close}
        >
          <X size={20} />
        </button>
      </header>
      <h2 id={id}>{heading}</h2>
      <p id={id + "-detail"}>{detail}</p>
      <footer>
        <button ref={cancel} onClick={close}>
          {cancelLabel}
        </button>
        <button className="confirmCommit" disabled={busy} onClick={accept}>
          {action}
        </button>
      </footer>
    </dialog>
  );
}
