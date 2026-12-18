import { nightSpaces } from "../shared/night-market.ts";
import { worldFrame, type WorldPlan } from "./night-market-timing.ts";

/** Pure geometry consumed by actual Three pawns as well as per-frame tests. */
export function worldPawnPose(
  plan: WorldPlan | undefined,
  elapsed: number,
  seat: number,
  actual: readonly number[],
) {
  const positions = plan?.positions ?? actual;
  const present = actual[seat] !== undefined;
  const stationary = positions[seat] ?? actual[seat] ?? 0;
  let from = stationary,
    to = stationary,
    progress = 0,
    lift = 0,
    flight = false;
  if (plan && seat === plan.actor) {
    const f = worldFrame(plan, plan.start + elapsed);
    if (f.state.phase === "dice" || f.state.phase === "windup")
      from = to = plan.path[0];
    else if (f.state.phase === "travel") {
      flight = plan.kind === "flight";
      from = flight ? plan.path[0] : plan.path[f.k];
      to = flight ? plan.path.at(-1)! : plan.path[f.k + 1];
      progress = flight
        ? f.travelProgress
        : f.fraction * f.fraction * (3 - 2 * f.fraction);
      lift = flight
        ? Math.sin(progress * Math.PI) * 1.9
        : Math.sin(f.fraction * Math.PI) *
          (plan.kind === "cruise" ? 0.1 : 0.19);
    } else from = to = plan.path.at(-1)!;
  }
  const a = nightSpaces[from],
    b = nightSpaces[to];
  return {
    present,
    from,
    to,
    progress,
    lift,
    flight,
    col: a.col + (b.col - a.col) * progress,
    row: a.row + (b.row - a.row) * progress,
  };
}
