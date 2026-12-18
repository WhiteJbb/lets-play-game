import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  JOURNEY_CELLS,
  type JourneyCheckpoint,
} from "../shared/journey-city.ts";
import { JourneyCardArtwork } from "./journey-decision-cards.tsx";
import "./journey-event-card.css";
const won = (n: number) =>
  (n > 0 ? "+" : "") + n.toLocaleString("ko-KR") + "만 원";
export function JourneyPhysicalCard({
  kind = "event",
  title,
  description,
  definitionId,
  amount,
  retirementValue,
  badge,
  children,
  compact = false,
}: {
  kind?: string;
  title: string;
  description?: string;
  definitionId?: string;
  amount?: number;
  retirementValue?: number;
  badge?: string;
  children?: ReactNode;
  compact?: boolean;
}) {
  return (
    <span
      className="journeyPhysicalCard"
      data-compact={compact}
      data-card-kind={kind}
    >
      <span className="journeyPhysicalCardTop">
        <span>인생여정</span>
        <small>{badge ?? "여정 카드"}</small>
      </span>
      <JourneyCardArtwork
        kind={kind}
        definitionId={definitionId}
        title={title}
      />
      <span className="journeyPhysicalCardBody">
        <strong className="journeyPhysicalCardTitle">{title}</strong>
        {description && !compact && (
          <span className="journeyPhysicalCardStory">{description}</span>
        )}
        {amount !== undefined && (
          <b className="journeyPhysicalCardAmount" data-loss={amount < 0}>
            {won(amount)}
          </b>
        )}
        {!!retirementValue && (
          <span className="journeyRetirementStamp">
            인생 기록 · 은퇴 정산 +{retirementValue}만 원
          </span>
        )}
        {children}
      </span>
      <span className="journeyPhysicalCardSeal" aria-hidden="true">
        05 · JOURNEY
      </span>
    </span>
  );
}
export function JourneyCheckpointCard({
  checkpoint,
  names,
  me,
  locked,
  proceed,
  privateCard,
  confirmed = false,
}: {
  checkpoint: JourneyCheckpoint;
  confirmed?: boolean;
  names: readonly string[];
  me: number;
  locked: boolean;
  proceed: () => void;
  privateCard?: {
    title: string;
    description: string;
    kind: string;
    definitionId?: string;
  };
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    id = useId();
  const [seconds, setSeconds] = useState(() =>
    Math.max(0, Math.ceil((checkpoint.deadline - Date.now()) / 1000)),
  );
  const own = checkpoint.actor === me,
    r = checkpoint.receipt;
  useEffect(() => {
    const node = dialog.current;
    const before = document.activeElement;
    node?.showModal();
    return () => {
      node?.close();
      if (before instanceof HTMLElement && before.isConnected)
        before.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const timer = setInterval(
      () =>
        setSeconds(
          Math.max(0, Math.ceil((checkpoint.deadline - Date.now()) / 1000)),
        ),
      1000,
    );
    return () => clearInterval(timer);
  }, [checkpoint.deadline]);
  return (
    <dialog
      ref={dialog}
      className="journeyCheckpointDialog"
      aria-labelledby={id}
      data-journey-checkpoint={checkpoint.id}
      onCancel={(e) => e.preventDefault()}
    >
      <p className="journeyCheckpointPlace" id={id}>
        {names[r.actor]} 님 · {JOURNEY_CELLS[r.cell]?.label}에서 정차
      </p>
      <JourneyPhysicalCard
        title={privateCard?.title ?? r.title}
        kind={privateCard?.kind ?? "event"}
        definitionId={privateCard?.definitionId}
        description={privateCard?.description ?? r.lines.join(" · ")}
        amount={r.cash || undefined}
        retirementValue={r.retirementValue}
        badge="이번 칸의 사건"
      >
        <span className="journeyEventBenefits">
          {!!r.skill && <span>역량 +{r.skill}</span>}
          {!!r.memory && <span>추억 +{r.memory}</span>}
        </span>
      </JourneyPhysicalCard>
      {confirmed ? (
        <p className="journeyCheckpointWaiting">
          확인 완료 · 이어서 이동합니다
        </p>
      ) : own ? (
        <button
          className="journeyCheckpointContinue"
          disabled={locked}
          onClick={proceed}
          autoFocus
        >
          {checkpoint.remaining
            ? `확인 · 남은 ${checkpoint.remaining}칸 이동`
            : "확인하고 진행"}
        </button>
      ) : (
        <p className="journeyCheckpointWaiting">
          {names[r.actor]} 님이 카드를 확인하고 있어요
        </p>
      )}
      <small className="journeyCheckpointGrace">
        확인을 기다리는 중 · 응답이 없으면 {seconds}초 후 자동 진행
      </small>
    </dialog>
  );
}
