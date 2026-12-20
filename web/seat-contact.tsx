import { useEffect, useId, useRef, useState } from "react";
import { Check, UserPlus, X } from "lucide-react";
import type { Reply, Request, Snapshot } from "../shared/games.ts";
import { SeatAvatar } from "./seat-avatar.tsx";
import { containDialogTab } from "./dialog-keyboard.ts";
import type { WaitingRankProfile } from "./waiting-rank.tsx";
import "./seat-contact.css";

export type ContactTarget = {
  seat: number;
  revision: number;
  anchor: HTMLButtonElement;
};
export function SeatContactDialog({
  s,
  target,
  locked,
  send,
  close,
  profile,
}: {
  s: Snapshot;
  target: ContactTarget;
  locked: boolean;
  send: (m: Request, cb?: (reply: Reply) => void) => void;
  close: () => void;
  profile?: WaitingRankProfile;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const player = s.players[target.seat];
  const relation = s.seatContacts?.[target.seat];
  const stale = s.rev !== target.revision || !!s.table || !player;
  const badge = s.rank?.seats[target.seat];
  useEffect(() => {
    dialog.current?.showModal();
    return () => dialog.current?.close();
  }, []);
  useEffect(() => {
    if (stale) close();
  }, [stale]);
  if (!player) return null;
  const stateLabel = !relation
    ? "로그인하면 친구를 추가할 수 있어요."
    : relation === "self"
      ? "내 자리예요."
      : relation === "guest"
        ? "게스트는 친구로 추가할 수 없어요."
        : relation === "friend"
          ? "이미 친구예요."
          : relation === "outgoing"
            ? "친구 요청을 보냈어요."
            : relation === "incoming"
              ? "이 플레이어가 친구 요청을 보냈어요."
              : !player.online
                ? "다시 접속하면 친구 요청을 보낼 수 있어요."
                : "함께한 플레이어를 친구로 추가하세요.";
  function request() {
    if (
      stale ||
      pending ||
      locked ||
      !player?.online ||
      (relation !== "none" && relation !== "incoming")
    )
      return;
    setPending(true);
    setError("");
    send(
      {
        kind: "friends",
        friend: {
          action: relation === "incoming" ? "roomAccept" : "roomAdd",
          seat: target.seat,
          revision: target.revision,
        },
      },
      (reply) => {
        setPending(false);
        setError(reply.error ?? "");
      },
    );
  }
  return (
    <dialog
      ref={dialog}
      className="seatContactDialog"
      aria-labelledby={title}
      onKeyDown={containDialogTab}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <button
        className="seatContactClose"
        aria-label="플레이어 메뉴 닫기"
        onClick={close}
      >
        <X size={20} />
      </button>
      <SeatAvatar avatar={player.avatar} className="seatContactAvatar" />
      <h2 id={title}>{player.name}</h2>
      <p className="seatContactPresence">
        {player.online ? "이 테이블에 참여 중" : "연결 복구 대기"}
      </p>
      <p className="seatContactStatus" role="status">
        {relation === "friend" && <Check size={17} aria-hidden />}
        {stateLabel}
      </p>
      {error && (
        <p className="seatContactError" role="alert">
          {error}
        </p>
      )}
      <div className="seatContactActions">
        {(relation === "none" || relation === "incoming") && (
          <button
            className="seatContactPrimary"
            disabled={pending || locked || !player.online || stale}
            onClick={request}
          >
            <UserPlus size={18} aria-hidden />
            {pending
              ? "처리 중…"
              : relation === "incoming"
                ? "친구 요청 수락"
                : "친구 추가"}
          </button>
        )}
        {badge?.profile && profile && (
          <button
            onClick={() => {
              close();
              requestAnimationFrame(() =>
                profile(badge.profile!, target.anchor),
              );
            }}
          >
            전적 보기
          </button>
        )}
      </div>
    </dialog>
  );
}
