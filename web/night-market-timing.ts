import type { NightMarketView, NightMovement } from "../shared/night-market.ts";

export const worldPacing = {
  tumble: 820,
  result: 320,
  step: 190,
  stride: 147,
  flight: 1180,
  cruiseStep: 215,
  landing: 195,
  renderCap: 112,
  stalledAfter: 1600,
  giveUpAfter: 4100,
} as const;

export type WorldPresentation = {
  id?: string | number;
  phase: "ready" | "dice" | "windup" | "travel" | "landing";
  kind?: NightMovement["kind"];
  dice?: readonly [number, number];
  actor?: number;
  tile?: number;
};
export const worldReady: WorldPresentation = { phase: "ready" };
export function worldReadyFor(
  market: NightMarketView,
  active: number,
): WorldPresentation {
  return {
    ...worldReady,
    id:
      market.phase === "transfer"
        ? transferId(market.round, active)
        : market.movement?.id,
  };
}
const transferId = (round: number, active: number) =>
  `transfer:${round}:${active}`;
export type WorldPlan = {
  id: string | number;
  start: number;
  tumble: number;
  hold: number;
  travel: number;
  landing: number;
  step: number;
  kind: NightMovement["kind"];
  actor: number;
  dice?: NightMarketView["dice"];
  path: number[];
};
type Snap = Pick<
  NightMarketView,
  "movement" | "phase" | "dice" | "round" | "history"
> & {
  active: number;
};
export function worldPlan(
  before: Snap,
  after: Snap,
  time: number,
): WorldPlan | undefined {
  const mv = after.movement;
  const movement = mv && mv.id !== before.movement?.id ? mv : undefined;
  const rollForTransfer =
    after.phase === "transfer" &&
    (before.phase !== "transfer" ||
      before.active !== after.active ||
      before.round !== after.round);
  if (!rollForTransfer && !movement) return;
  const kind = rollForTransfer ? "dice" : movement!.kind;
  const dice = kind === "dice" ? after.dice : undefined;
  const adjusted =
    !!movement &&
    before.phase === "transfer" &&
    before.active === movement.actor &&
    before.dice?.join() === after.dice?.join();
  const path = rollForTransfer ? [] : [movement!.from, ...movement!.path];
  const step = kind === "cruise" ? worldPacing.cruiseStep : worldPacing.step;
  return {
    id: rollForTransfer ? transferId(after.round, after.active) : movement!.id,
    start: time,
    actor: rollForTransfer ? after.active : movement!.actor,
    kind,
    dice,
    path,
    step,
    tumble: dice && !adjusted ? worldPacing.tumble : 0,
    hold: dice && !adjusted ? worldPacing.result : 0,
    travel:
      kind === "flight"
        ? worldPacing.flight
        : Math.max(0, path.length - 1) * step,
    landing: path.length > 1 ? worldPacing.landing : 0,
  };
}
// Return null on a suspended draw. Logical elapsed can never skip a tile beat.
export function advanceWorldClock(
  plan: WorldPlan,
  elapsed: number,
  previous: number,
  now: number,
) {
  if (now - plan.start > worldPacing.giveUpAfter) return null;
  if (previous < plan.start) return elapsed;
  const gap = Math.max(0, now - previous);
  return gap > worldPacing.stalledAfter
    ? null
    : elapsed + Math.min(gap, worldPacing.renderCap);
}

export function worldFrame(plan: WorldPlan, time: number) {
  const elapsed = Math.max(0, time - plan.start);
  const travelAt = plan.tumble + plan.hold;
  const travelElapsed = Math.max(0, elapsed - travelAt);
  const k = Math.min(
    Math.max(0, plan.path.length - 1),
    Math.floor(travelElapsed / plan.step),
  );
  const phase =
    elapsed < plan.tumble
      ? "dice"
      : elapsed < travelAt
        ? "windup"
        : elapsed < travelAt + plan.travel
          ? "travel"
          : elapsed < travelAt + plan.travel + plan.landing
            ? "landing"
            : "ready";
  const travelProgress = plan.travel
    ? Math.min(1, travelElapsed / plan.travel)
    : 1;
  const tile =
    plan.kind === "flight"
      ? plan.path[travelProgress >= 1 ? plan.path.length - 1 : 0]
      : plan.path[k];
  const state: WorldPresentation = {
    id: plan.id,
    phase,
    kind: plan.kind,
    actor: plan.actor,
    dice: phase === "dice" ? undefined : plan.dice,
    tile,
  };
  return {
    state,
    travelProgress,
    k,
    fraction: Math.min(1, (travelElapsed % plan.step) / worldPacing.stride),
  };
}
