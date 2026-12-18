import { useEffect, useState } from "react";
import { CarFront } from "lucide-react";
import { JOURNEY_CELLS, type JourneyMovement } from "../shared/journey-city.ts";
import {
  journeyRenderTime,
  journeyTravelBeats,
  type JourneyPresentation,
} from "./journey-presentation.ts";

/** CPU-only route ribbon: the same authoritative path and per-tile clock as 3D. */
export function JourneyFallback({
  movement,
  presentation,
  complete,
  name,
  position,
}: {
  movement?: JourneyMovement;
  presentation?: JourneyPresentation;
  complete?: (id: number) => void;
  name: string;
  position: string;
}) {
  const [progress, setProgress] = useState({ id: -1, step: 0 });
  const active =
    presentation && movement?.id === presentation.id ? movement : undefined;
  const step = active && progress.id === active.id ? progress.step : 0;
  const cell = active ? (step ? active.path[step - 1] : active.from) : position;
  useEffect(() => {
    if (!active || presentation?.stage !== "moving") return;
    const { beats, end } = journeyTravelBeats(active, 0);
    let elapsed = 0,
      seen: number | undefined,
      frame = 0;
    const draw = (now: number) => {
      elapsed = journeyRenderTime(
        elapsed,
        now - (seen ?? now),
        beats.map((b) => b.arrival),
      );
      seen = now;
      setProgress({
        id: active.id,
        step: beats.filter((b) => b.arrival <= elapsed).length,
      });
      if (elapsed >= end) complete?.(active.id);
      else frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [active?.id, presentation?.stage, complete]);
  return (
    <section
      className="journeyRoadRibbon"
      aria-label="인생여정 경로 지도"
      data-travel={
        presentation?.stage === "moving" ? "tile" : active ? "held" : "parked"
      }
      data-travel-cell={cell}
      data-travel-step={step}
      data-travel-id={movement?.id}
    >
      <small>경로 지도 · {name}</small>
      <div className="journeyRibbonCar">
        <CarFront size={38} aria-hidden="true" />
        <strong>{JOURNEY_CELLS[cell]?.label}</strong>
      </div>
      {active && (
        <ol aria-label="이번 이동 경로">
          {[active.from, ...active.path].map((id, i) => (
            <li key={id} data-current={i === step} data-passed={i < step}>
              <span>{i === 0 ? "출발" : i}</span>
              <b>{JOURNEY_CELLS[id]?.label}</b>
            </li>
          ))}
        </ol>
      )}
      <p>
        {active
          ? `${step} / ${active.path.length}칸 이동`
          : "회전판을 돌리면 지나가는 칸을 차례로 보여줘요."}
      </p>
    </section>
  );
}
