import { useEffect, useState } from "react";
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
  const spinEndsAt = now + JOURNEY_SPIN_MS;
  const startsAt = spinEndsAt + JOURNEY_HOLD_MS;
  return {
    id: movement.id,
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

export function useJourneyPresentation(
  movement: JourneyMovement | undefined,
  skip: boolean,
): JourneyPresentation | undefined {
  const [motionOK, setMotionOK] = useState(
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [visible, setVisible] = useState(() => !document.hidden);
  const [state, setState] = useState<Active>(() => ({ seen: movement?.id }));
  const [, tick] = useState(0);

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
  // Reconcile before rendering children so the wheel and the scene always
  // receive the same initial clock on the same authoritative revision.
  if (next !== state) setState(next);
  const plan = next.plan;
  const active = journeyPresentationAt(plan, now);

  useEffect(() => {
    if (!plan) return;
    const wakeups = [plan.spinEndsAt, plan.startsAt, plan.endsAt].map((time) =>
      window.setTimeout(
        () => tick((n) => n + 1),
        Math.max(0, Math.ceil(time - performance.now())),
      ),
    );
    return () => wakeups.forEach((timer) => window.clearTimeout(timer));
  }, [plan]);

  return active;
}
