import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { NightMarketView } from "../shared/night-market.ts";
export type ArrivalReward = NonNullable<NightMarketView["arrivalReward"]>;
export const arrivalRewardHold = 4200;
export function rewardDebitPaid(
  reward: ArrivalReward,
  history: NightMarketView["history"],
) {
  if (reward.paid !== undefined) return reward.paid;
  const boundary =
    history.find((row) => row.kind === "move" && row.id > reward.id)?.id ??
    Infinity;
  return history
    .filter(
      (row) =>
        row.id > reward.id &&
        row.id < boundary &&
        row.kind === "card" &&
        row.from === reward.actor &&
        row.city === reward.city,
    )
    .reduce((sum, row) => sum + (row.amount ?? 0), 0);
}
/** Mount/reconnect is a baseline. Only newly accepted arrivals are presented. */
export function arrivalRewardTracker(initial?: ArrivalReward) {
  let seen = initial?.id ?? -1;
  return (
    reward: ArrivalReward | undefined,
    cue: string | number | undefined,
    silent: boolean,
  ) => {
    if (!reward || reward.id <= seen) return;
    seen = reward.id;
    if (!silent && reward.id === cue) return reward;
  };
}
export function useArrivalReward(
  incoming: ArrivalReward | undefined,
  cue: string | number | undefined,
  presenting: boolean,
  silent: boolean,
) {
  const next = useRef<ReturnType<typeof arrivalRewardTracker> | null>(null);
  if (!next.current) next.current = arrivalRewardTracker(incoming);
  const [pending, setPending] = useState<ArrivalReward>();
  useLayoutEffect(() => {
    const fresh = next.current!(incoming, cue, silent || document.hidden);
    setPending(
      (old) =>
        fresh ??
        (old?.id === cue && !silent && !document.hidden ? old : undefined),
    );
  }, [incoming, cue, silent]);
  const visible =
    pending?.id === cue && !presenting && !silent && !document.hidden
      ? pending
      : undefined;
  useEffect(() => {
    if (!pending) return;
    const hidden = () => {
      if (document.hidden) setPending(undefined);
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, [pending?.id]);
  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(
      () => setPending(undefined),
      arrivalRewardHold,
    );
    return () => clearTimeout(timer);
  }, [visible?.id]);
  return { reward: visible, dismiss: () => setPending(undefined) };
}
