import { Check, Crown, VolumeX } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import type { Snapshot, Request } from "../shared/games.ts";
import { TierPin, tierPinId } from "./tier-pin.tsx";
import { SeatAvatar } from "./seat-avatar.tsx";
import "./waiting-rank.css";

type RoomRank = NonNullable<Snapshot["rank"]>;
type Badge = NonNullable<RoomRank["seats"][number]>;
export type WaitingRankProfile = (
  username: string,
  opener: HTMLButtonElement,
) => void;

export function WaitingMatchMode({
  rank,
  host,
  locked,
  send,
}: {
  rank: RoomRank;
  host: boolean;
  locked: boolean;
  send: (request: Request) => void;
}) {
  const note = useId();
  const ranked = rank.mode === "ranked";
  if (!host)
    return (
      <span className="waitingModeBadge" data-mode={rank.mode}>
        {ranked ? "랭크전" : "일반전"}
      </span>
    );
  return (
    <div className="waitingMatchMode">
      <div
        className="waitingModeOptions"
        role="group"
        aria-label="경기 모드"
        aria-describedby={note}
      >
        <button
          type="button"
          aria-pressed={!ranked}
          disabled={locked}
          onClick={() => {
            if (ranked) send({ kind: "rankMode", mode: "normal" });
          }}
        >
          일반전
        </button>
        <button
          type="button"
          aria-pressed={ranked}
          disabled={locked || (!rank.eligible && !ranked)}
          onClick={() => {
            if (!ranked && rank.eligible)
              send({ kind: "rankMode", mode: "ranked" });
          }}
        >
          랭크전
        </button>
      </div>
      <span className="waitingModeDescription" id={note}>
        {!rank.eligible && !ranked
          ? (rank.reason ?? "지금은 랭크전을 선택할 수 없어요.")
          : ranked
            ? "동의한 랭크 경기만 점수가 바뀌어요."
            : "이번 판은 순위 점수가 바뀌지 않아요."}
      </span>
    </div>
  );
}

const resultLabel: Record<string, string> = {
  win: "승",
  loss: "패",
  draw: "무",
  survived: "생존",
};

export function WaitingRankSeat({
  name,
  avatar,
  badge,
  host,
  own,
  online,
  team,
  ready,
  muted,
  onOpen,
  onQuickOpen,
}: {
  name: string;
  avatar?: string;
  badge: Badge | null;
  host: boolean;
  own: boolean;
  online: boolean;
  team?: string;
  ready: boolean;
  muted?: boolean;
  onOpen?: WaitingRankProfile;
  onQuickOpen?: (anchor: HTMLButtonElement) => void;
}) {
  const tip = useId();
  const [tipDismissed, setTipDismissed] = useState(false);
  const profile = badge?.profile;
  const open = !!onQuickOpen || (!!profile && !!onOpen);
  const tier = badge ? tierPinId(badge.tier) : undefined;
  const label = badge?.label ?? "게스트";
  const detail =
    badge && badge.placed === 0 && tier === "unplaced"
      ? "랭크 5판을 마치면 티어가 열려요."
      : null;
  const summary = badge && (
    <div id={tip} role="tooltip" className="waitingSeatSummary">
      <strong>{name}</strong>
      <div>
        {badge.highest ? (
          <>
            시즌 최고 <b>{badge.highest}</b>
          </>
        ) : (
          (detail ?? label)
        )}
      </div>
      {badge.recent && badge.recent.length > 0 && (
        <div className="waitingSeatRecent">
          <span>최근 {badge.recent.length}경기</span>
          <div>
            {badge.recent.slice(-5).map((outcome, i) => (
              <span key={i} data-outcome={outcome}>
                {resultLabel[outcome] ?? "–"}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
  const content: ReactNode = (
    <>
      <span className="waitingRankAvatar">
        <SeatAvatar avatar={avatar} className="waitingSeatCoin" />
        {badge && <TierPin tier={tier} className="waitingSeatPin" />}
        {ready && (
          <span className="waitingRankCheck" aria-label="랭크 동의 완료">
            <Check size={12} aria-hidden="true" />
          </span>
        )}
        {muted && (
          <VolumeX className="waitingRankMuted" size={12} aria-label="음소거" />
        )}
      </span>
      <span className="waitingSeatCard">
        <span className="waitingRankNameRow">
          <strong title={name}>{name}</strong>
        </span>
        <span className="waitingRankDetails">
          <span className="waitingRankGrade">
            {label}
            {!online ? (
              <small>복귀 대기</small>
            ) : team ? (
              <small>{team}</small>
            ) : null}
          </span>
          {host && (
            <span className="waitingRankHost">
              <Crown size={11} aria-hidden="true" /> 방장
            </span>
          )}
          {own && <span className="waitingRankOwn">나</span>}
        </span>
      </span>
    </>
  );
  const hide = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") setTipDismissed(true);
  };
  return (
    <div
      className="waitingRankSeatProfile"
      data-tier={tier ?? "guest"}
      data-tip-hidden={tipDismissed || undefined}
      onMouseEnter={() => setTipDismissed(false)}
      onFocus={() => setTipDismissed(false)}
      onKeyDown={hide}
    >
      {open ? (
        <button
          type="button"
          className="waitingRankSeatTarget"
          aria-label={
            onQuickOpen
              ? name + " · 플레이어 메뉴"
              : name + " · " + label + " 전적"
          }
          aria-describedby={badge ? tip : undefined}
          aria-haspopup="dialog"
          onClick={(event) =>
            onQuickOpen
              ? onQuickOpen(event.currentTarget)
              : onOpen!(profile!, event.currentTarget)
          }
          onContextMenu={(event) => {
            if (onQuickOpen) {
              event.preventDefault();
              onQuickOpen(event.currentTarget);
            }
          }}
        >
          {content}
        </button>
      ) : (
        <div
          className="waitingRankSeatTarget"
          tabIndex={badge ? 0 : undefined}
          aria-describedby={badge ? tip : undefined}
        >
          {content}
        </div>
      )}
      {summary}
    </div>
  );
}

export function canStartRanked(
  rank: Snapshot["rank"],
  players: Snapshot["players"],
): boolean {
  return (
    !rank ||
    rank.mode === "normal" ||
    (rank.eligible &&
      !rank.settling &&
      players.length > 0 &&
      players.every((_, i) => !!rank.ready[i]))
  );
}

export function WaitingRankConsent({
  rank,
  s,
  locked,
  send,
}: {
  rank: RoomRank;
  s: Snapshot;
  locked: boolean;
  send: (request: Request) => void;
}) {
  if (rank.mode !== "ranked") return null;
  const count = s.players.filter((_, i) => rank.ready[i]).length;
  const waiters = s.players
    .filter((_, i) => !rank.ready[i])
    .map((p) => p.name)
    .join(", ");
  const ready = !!rank.ready[s.me];
  const host = s.host === s.me;
  const unavailable = rank.settling
    ? "경기 기록을 확인 중이에요."
    : !rank.eligible
      ? (rank.reason ?? "랭크전을 시작할 수 없어요.")
      : undefined;
  const canConsent = !unavailable && !!rank.seats[s.me];
  return (
    <div className="waitingRankConsent">
      <div className="waitingRankStatus" role="status">
        <strong>
          {unavailable
            ? "랭크전 대기"
            : count === s.players.length
              ? "전원 랭크전 동의 완료"
              : `랭크 동의 ${count}/${s.players.length}`}
        </strong>
        {unavailable && (
          <span>
            {unavailable}
            {host ? " · 일반전으로 바꿀 수 있어요." : ""}
          </span>
        )}
        {!unavailable && waiters && (
          <span title={waiters}>대기: {waiters}</span>
        )}
      </div>
      {canConsent && (!host || !ready) && (
        <button
          type="button"
          aria-pressed={ready}
          disabled={locked}
          onClick={() => send({ kind: "rankReady", ready: !ready })}
        >
          {ready ? "랭크 동의 취소" : "점수 반영에 동의"}
        </button>
      )}
    </div>
  );
}
