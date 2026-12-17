import { CircleCheck, Copy, Link, X } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import "./room-share.css";

type ShareValue = { label: string; value: string };

export function Share({ code }: { code: string }) {
  const [notice, setNotice] = useState<"code" | "link">();
  const [fallback, setFallback] = useState<ShareValue>();
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const initiator = useRef<HTMLButtonElement>(null);
  const writing = useRef(false);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), 2300);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!fallback) return;
    dialog.current?.showModal();
    field.current?.focus();
    field.current?.select();
  }, [fallback]);
  function close() {
    setFallback(undefined);
    requestAnimationFrame(() =>
      initiator.current?.focus({ preventScroll: true }),
    );
  }
  async function copy(event: MouseEvent<HTMLButtonElement>, isLink: boolean) {
    if (writing.current) return;
    initiator.current = event.currentTarget;
    const label = isLink ? "초대 링크" : "방 코드";
    const value = isLink
      ? location.origin + location.pathname + "?room=" + code
      : code;
    writing.current = true;
    setNotice(undefined);
    try {
      await navigator.clipboard.writeText(value);
      setNotice(isLink ? "link" : "code");
    } catch {
      setFallback({ label, value });
    } finally {
      writing.current = false;
    }
  }
  return (
    <div className="share">
      <button
        className="copy"
        type="button"
        onClick={(event) => void copy(event, false)}
        title="방 코드 복사"
      >
        <span>방 코드</span>
        <b>{code}</b>
        {notice === "code" ? (
          <CircleCheck size={16} aria-hidden />
        ) : (
          <Copy size={16} aria-hidden />
        )}
      </button>
      <button
        className="invite"
        type="button"
        onClick={(event) => void copy(event, true)}
      >
        {notice === "link" ? (
          <CircleCheck size={17} aria-hidden />
        ) : (
          <Link size={17} aria-hidden />
        )}
        초대 링크 복사
      </button>
      <span className="shareStatus" role="status" aria-atomic="true">
        {notice === "link"
          ? "초대 링크를 복사했어요."
          : notice === "code"
            ? "방 코드를 복사했어요."
            : ""}
      </span>
      {fallback && (
        <dialog
          ref={dialog}
          className="shareFallback shellSheet"
          aria-labelledby="shareTitle"
          onCancel={(e) => {
            e.preventDefault();
            close();
          }}
        >
          <div className="shareFallbackHead">
            <h2 id="shareTitle">{fallback.label} 복사</h2>
            <button
              type="button"
              className="sheetClose"
              aria-label="닫기"
              onClick={close}
            >
              <X size={19} />
            </button>
          </div>
          <p>
            자동으로 복사할 수 없어요. 아래 내용을 복사해 친구에게 보내세요.
          </p>
          <input
            ref={field}
            className="sheetField"
            aria-label={fallback.label}
            value={fallback.value}
            readOnly
            onFocus={(e) => e.currentTarget.select()}
          />
        </dialog>
      )}
    </div>
  );
}
