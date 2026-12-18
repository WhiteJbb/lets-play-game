import type { NightMarketView } from "../shared/night-market.ts";
import {
  advanceWorldClock,
  worldPacing,
  worldFrame,
  worldPlan,
  worldReadyFor,
  type WorldPlan,
  type WorldPresentation,
} from "./night-market-timing.ts";

/** One presentation clock for WebGL and the DOM board. Server state stays final;
 * only the pawn's displayed position is delayed. First/reconnected snapshots
 * are baselines, never a replay of an old roll. */
export function createWorldPlayback(
  emit: (value: WorldPresentation) => void,
  draw: (plan: WorldPlan | undefined, elapsed: number) => void,
  slowFrame: () => void = () => {},
) {
  let before: (NightMarketView & { active: number }) | undefined;
  let plan: WorldPlan | undefined;
  let elapsed = 0,
    previous = 0,
    key = "";
  const publish = (value: WorldPresentation) => {
    const next = JSON.stringify(value);
    if (key !== next) {
      key = next;
      emit(value);
    }
  };
  function skip() {
    plan = undefined;
    draw(undefined, 0);
    if (before) publish(worldReadyFor(before, before.active));
  }
  return {
    set(
      market: NightMarketView,
      active: number,
      now: number,
      skipMotion: boolean,
      reduced: boolean,
    ) {
      const next = { ...market, active };
      const candidate = before && worldPlan(before, next, now);
      const changed =
        before &&
        (before.phase !== next.phase ||
          before.active !== active ||
          before.history.at(-1)?.id !== next.history.at(-1)?.id);
      before = next;
      if (skipMotion) {
        skip();
        return;
      }
      if (candidate) {
        plan = reduced
          ? { ...candidate, tumble: 0, travel: 0, landing: 300 }
          : candidate;
        elapsed = 0;
        previous = now;
        draw(plan, elapsed);
        publish(worldFrame(plan, plan.start).state);
      } else if (changed || !plan) skip();
    },
    tick(now: number) {
      if (!plan) return;
      // A visible slow renderer is not a hidden tab. Keep the sequence and let
      // the scene downgrade to its DOM board instead of snapping to the end.
      if (now - previous > worldPacing.slowFrame) slowFrame();
      const next = advanceWorldClock(plan, elapsed, previous, now);
      previous = now;
      if (next === null) {
        skip();
        return;
      }
      elapsed = next;
      const frame = worldFrame(plan, plan.start + elapsed);
      if (frame.state.phase === "ready") {
        skip();
        return;
      }
      draw(plan, elapsed);
      publish(frame.state);
    },
    sync() {
      draw(plan, elapsed);
    },
    skip,
  };
}
