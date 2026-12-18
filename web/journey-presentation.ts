import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import type { JourneyMovement } from "../shared/journey-city.ts";

export const JOURNEY_SPIN_MS = 820;
export const JOURNEY_HOLD_MS = 320;
export const JOURNEY_DRIVE_MS = 148;
export const JOURNEY_TILE_MS = 84;
export const JOURNEY_BOARD_MS = 350;

type Cue = JourneyMovement["cues"][number];
type JourneyBeat = {
  step: number;
  from: string;
  tile: string;
  start: number;
  arrival: number;
  end: number;
  cues: Cue[];
};

/** Presentation only: the rolled number and the legal path both come from authority.
 * A stop can make `path` shorter than the roll; never animate skipped tiles. */
export function journeyTravelBeats(movement: JourneyMovement, start: number) {
  let from = movement.from;
  const long = movement.path.length > 6;
  const hop = long
    ? Math.max(150, Math.round(1400 / movement.path.length))
    : JOURNEY_DRIVE_MS + JOURNEY_TILE_MS;
  const drive = long ? Math.round(hop * 0.64) : JOURNEY_DRIVE_MS;
  const dwell = hop - drive;
  const beats: JourneyBeat[] = [];
  for (const [index, tile] of movement.path.entries()) {
    const step = index + 1;
    const cues = movement.cues.filter((cue) => cue.step === step);
    const arrival = start + drive;
    const boarding = cues.filter(
      (cue) => cue.kind === "board" && cue.passenger,
    ).length;
    const end =
      arrival + Math.max(dwell, boarding * JOURNEY_BOARD_MS + cues.length);
    beats.push({ step, from, tile, start, arrival, end, cues });
    start = end;
    from = tile;
  }
  return { beats, end: start };
}

type JourneyPlan = {
  continuation?: boolean;
  id: number;
  actor: number;
  roll: number;
  beganAt: number;
  spinEndsAt: number;
  startsAt: number;
  endsAt: number;
};
export type JourneyPresentation = JourneyPlan & {
  stage: "spinning" | "landed" | "moving";
};

export function journeyPresentationPlan(
  movement: JourneyMovement,
  now: number,
): JourneyPlan {
  const spinEndsAt = now + (movement.continuation ? 0 : JOURNEY_SPIN_MS);
  const startsAt = spinEndsAt + (movement.continuation ? 0 : JOURNEY_HOLD_MS);
  return {
    id: movement.id,
    continuation: movement.continuation,
    actor: movement.actor,
    roll: movement.roll,
    beganAt: now,
    spinEndsAt,
    startsAt,
    endsAt: journeyTravelBeats(movement, startsAt).end,
  };
}

export function journeyPresentationAt(
  plan: JourneyPlan | undefined,
  now: number,
): JourneyPresentation | undefined {
  if (!plan || now >= plan.endsAt) return;
  return {
    ...plan,
    stage:
      now < plan.spinEndsAt
        ? "spinning"
        : now < plan.startsAt
          ? "landed"
          : "moving",
  };
}

type Active = {
  seen?: number;
  plan?: JourneyPlan;
};

/** A mount, reconnect, hidden tab or skipped/older revision never replays a roll. */
export function nextJourneyPresentation(
  state: Active,
  movement: JourneyMovement | undefined,
  skip: boolean,
  now: number,
): Active {
  const id = movement?.id;
  if (!movement || (state.seen !== undefined && movement.id <= state.seen)) {
    if (state.plan && (skip || id !== state.seen)) return { seen: state.seen };
    return state;
  }
  return {
    seen: movement.id,
    plan: skip ? undefined : journeyPresentationPlan(movement, now),
  };
}

/**
 * Keep every cell readable even on a late frame. Interpolated road frames may
 * be dropped; an authoritative stop cannot be skipped to catch up with wall time.
 */
export function journeyRenderTime(
  elapsed: number,
  frameGap: number,
  arrivals: readonly number[],
) {
  const proposed = elapsed + Math.max(0, Math.min(180, frameGap));
  return (
    arrivals.find((stop) => stop > elapsed && stop <= proposed) ?? proposed
  );
}

export function useJourneyPresentation(
  movement: JourneyMovement | undefined,
  skip: boolean,
  rendererReady: boolean | undefined,
) {
  const [motionOK, setMotionOK] = useState(
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [visible, setVisible] = useState(() => !document.hidden);
  const [state, setState] = useState<Active>(() => ({ seen: movement?.id }));
  const [phase, setPhase] = useState<{
    id: number;
    stage: JourneyPresentation["stage"];
  }>();
  const [completed, setCompleted] = useState<number>();
  const complete = useCallback((id: number) => {
    setCompleted((current) => Math.max(current ?? id, id));
  }, []);

  useEffect(() => {
    const rec = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mode = () => setMotionOK(!rec.matches);
    const show = () => setVisible(!document.hidden);
    rec.addEventListener("change", mode);
    document.addEventListener("visibilitychange", show);
    return () => {
      rec.removeEventListener("change", mode);
      document.removeEventListener("visibilitychange", show);
    };
  }, []);

  const now = performance.now();
  const snap = skip || !visible || !motionOK;
  const next = nextJourneyPresentation(state, movement, snap, now);
  if (next !== state) setState(next);
  const plan =
    next.plan && next.plan.id > (completed ?? -1) ? next.plan : undefined;
  const id = plan?.id;
  const stage =
    phase?.id === id
      ? phase?.stage
      : plan?.continuation
        ? "moving"
        : "spinning";
  const available = stage === "moving" ? rendererReady : undefined;

  useLayoutEffect(() => {
    if (id === undefined || !stage) return;
    if (stage === "moving") {
      // Both WebGL and the accessible fallback acknowledge their last tile.
      return;
    }
    let timer: number | undefined;
    let painted: number | undefined;
    const frame = requestAnimationFrame(() => {
      // This phase gets a rendered frame before its own minimum dwell starts.
      // A slow render can lengthen a phase, never erase the landed result.
      painted = requestAnimationFrame(() => {
        timer = window.setTimeout(
          () =>
            setPhase({ id, stage: stage === "spinning" ? "landed" : "moving" }),
          stage === "spinning" ? JOURNEY_SPIN_MS : JOURNEY_HOLD_MS,
        );
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      if (painted !== undefined) cancelAnimationFrame(painted);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [id, stage, complete, available]);

  return {
    presentation: plan && stage ? { ...plan, stage } : undefined,
    complete,
  };
}
