import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Map, Route, HeartHandshake, Flag, Gift, Wrench } from "lucide-react";
import { JOURNEY_CELLS, type JourneyPending } from "../shared/journey-city.ts";

const phases = {
  path: { mark: Route, label: "다음 행선지" },
  twins: { mark: HeartHandshake, label: "가족 소식" },
  shop: { mark: Flag, label: "정차한 장소" },
  repair: { mark: Wrench, label: "여행 중 정비" },
  event: { mark: Gift, label: "여행에서 만난 일" },
} as const;

export function JourneyDecisionDialog({
  decision,
  onHide,
  children,
  cards,
}: {
  decision: JourneyPending;
  onHide: () => void;
  children: ReactNode;
  cards?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const reasonId = useId();
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const previous = document.activeElement;
    node.showModal();
    (
      node.querySelector<HTMLButtonElement>(
        "[data-journey-command]:not(:disabled)",
      ) ?? node.querySelector<HTMLButtonElement>("button")
    )?.focus({ preventScroll: true });
    return () => {
      if (node.open) node.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, []);
  const stamp =
    decision.kind in phases
      ? phases[decision.kind as keyof typeof phases]
      : undefined;
  const cell = JOURNEY_CELLS[decision.cell];
  const atStop = cell?.effects.includes("stop");
  const reason =
    decision.kind === "path"
      ? atStop
        ? "필수 정차 · 갈림길"
        : "갈림길"
      : atStop && (decision.kind === "job" || decision.kind === "job-reveal")
        ? "필수 정차 · 첫 직업"
        : atStop
          ? "필수 정차"
          : "도착";
  return (
    <dialog
      ref={ref}
      className="journeyDecisionModal"
      data-journey-prompt={decision.kind}
      aria-label={decision.title}
      aria-describedby={reasonId}
      onCancel={(event) => {
        event.preventDefault();
        onHide();
      }}
    >
      <p id={reasonId} className="journeyDecisionReason">
        <strong>{reason}</strong>
        {cell ? " · " + cell.label : ""}
      </p>
      {cards ? (
        children
      ) : (
        <section className="journeyDecisionSheet">
          <header>
            {stamp && (
              <small>
                <stamp.mark size={16} aria-hidden="true" />
                {stamp.label}
              </small>
            )}
            <h3>{decision.title}</h3>
            {decision.kind === "path" && (
              <p>두 길의 다음 합류까지 남은 칸과 비용을 보고 골라요.</p>
            )}
          </header>
          {children}
        </section>
      )}
      <button type="button" className="journeyDecisionMap" onClick={onHide}>
        <Map size={15} aria-hidden="true" /> 지도 보기
      </button>
    </dialog>
  );
}
