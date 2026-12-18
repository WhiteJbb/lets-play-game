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

/** Render confirmed routes in order, independently of later wallet/turn snapshots.
 * Rejoining establishes a baseline; only new authoritative route IDs are queued. */
export function createWorldPlayback(
  emit: (value: WorldPresentation) => void,
  draw: (plan: WorldPlan | undefined, elapsed: number) => void,
  slowFrame: () => void = () => {},
) {
  let before: (NightMarketView & { active: number }) | undefined;
  let plan: WorldPlan | undefined,
    queue: WorldPlan[] = [];
  let shown: number[] = [];
  let shownBankrupt: boolean[] = [];
  let receiptAt: number | undefined;
  let lastMove = -1,
    elapsed = 0,
    previous = 0,
    key = "",
    reducedMotion = false,
    fastMotion = false;
  const publish = (value: WorldPresentation) => {
    const next = JSON.stringify(value);
    if (key !== next) {
      key = next;
      emit(value);
    }
  };
  function settle() {
    plan = undefined;
    receiptAt = undefined;
    queue = [];
    draw(undefined, 0);
    if (before) {
      shown = [...before.positions];
      shownBankrupt = [...before.bankrupt];
      publish(worldReadyFor(before, before.active));
    }
  }
  function start(now: number) {
    receiptAt = undefined;
    const next = queue.shift();
    if (!next) {
      settle();
      return;
    }
    plan = {
      ...next,
      start: now,
      positions: [...shown],
      bankrupt: [...shownBankrupt],
      ...(reducedMotion ? { tumble: 0, travel: 0, landing: 300 } : {}),
      ...(fastMotion ? { tumble: 0, hold: 0, travel: 0, landing: 0 } : {}),
    };
    // The route's authoritative origin also handles a retained log after a late packet.
    plan.positions![plan.actor] = plan.path[0];
    elapsed = 0;
    previous = now;
    draw(plan, 0);
    const state = worldFrame(plan, now).state;
    publish(fastMotion ? { ...state, phase: "landing" } : state);
  }
  return {
    set(
      market: NightMarketView,
      active: number,
      now: number,
      skipMotion: boolean,
      reduced: boolean,
      discard = false,
    ) {
      const next = { ...market, active };
      reducedMotion = reduced;
      fastMotion = skipMotion;
      if (!before) {
        before = next;
        lastMove = market.movement?.id ?? -1;
        settle();
        return;
      }
      const prior = before;
      before = next;
      // Settlement may enrich the same arrival after a sale. Refresh its receipt
      // without restarting the already-visible route or mixing future arrivals.
      for (const pending of [plan, ...queue]) {
        if (!pending) continue;
        const logged = market.movements?.find((m) => m.id === pending.id);
        if (!logged) continue;
        pending.reward = logged.reward;
        pending.bankruptAfter = logged.bankruptAfter;
      }
      if (receiptAt !== undefined && plan) {
        shownBankrupt[plan.actor] =
          plan.bankruptAfter ?? shownBankrupt[plan.actor];
        plan.bankrupt = [...shownBankrupt];
        publish({
          ...worldFrame(plan, plan.start + elapsed).state,
          positions: [...shown],
          bankrupt: [...shownBankrupt],
          reward: plan.reward,
        });
      }
      const moves = (
        market.movements ?? (market.movement ? [market.movement] : [])
      ).filter((m) => m.id > lastMove);
      for (const [index, movement] of moves.entries()) {
        const adjusted =
          index === 0 &&
          prior.phase === "transfer" &&
          prior.active === movement.actor;
        const source = {
          ...prior,
          phase: adjusted ? "transfer" : "roll",
          movement: undefined,
        } as typeof prior;
        const target = {
          ...next,
          phase: "roll",
          movement,
          dice:
            movement.dice ??
            (movement.id === market.movement?.id ? market.dice : undefined),
        } as typeof next;
        const candidate = worldPlan(source, target, now);
        if (candidate) queue.push(candidate);
        lastMove = movement.id;
      }
      if (
        next.phase === "transfer" &&
        (prior.phase !== "transfer" ||
          prior.active !== active ||
          prior.round !== next.round)
      ) {
        const candidate = worldPlan(
          { ...prior, movement: next.movement },
          next,
          now,
        );
        if (candidate) queue.push(candidate);
      }
      if (discard) {
        settle();
        return;
      }
      if (fastMotion && plan && receiptAt === undefined) {
        plan.tumble = plan.hold = plan.travel = plan.landing = 0;
      }
      // A bid, purchase, receipt or next-turn notification never cancels a route.
      if (!plan) {
        if (queue.length) start(now);
        else settle();
      }
    },
    tick(now: number) {
      if (!plan) return;
      if (receiptAt !== undefined) {
        if (now - receiptAt >= 4200) start(now);
        return;
      }
      if (now - previous > worldPacing.slowFrame) slowFrame();
      const next = advanceWorldClock(plan, elapsed, previous, now);
      previous = now;
      elapsed = next;
      const frame = worldFrame(plan, plan.start + elapsed);
      if (frame.state.phase === "ready") {
        shown[plan.actor] = plan.path.at(-1)!;
        shownBankrupt[plan.actor] =
          plan.bankruptAfter ?? shownBankrupt[plan.actor];
        plan.bankrupt = [...shownBankrupt];
        if (plan.reward) {
          receiptAt = now;
          draw(plan, elapsed);
          publish({
            ...frame.state,
            positions: [...shown],
            bankrupt: [...shownBankrupt],
            reward: plan.reward,
          });
        } else start(now);
        return;
      }
      draw(plan, elapsed);
      publish(frame.state);
    },
    sync() {
      draw(plan, elapsed);
    },
    skip: settle,
    continueReceipt(id: number, now: number) {
      if (receiptAt !== undefined && plan?.reward?.id === id) start(now);
    },
  };
}
