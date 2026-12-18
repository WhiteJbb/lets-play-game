import { useCallback, useEffect, useRef, useState } from "react";
import type { JourneyCityView } from "../shared/journey-city.ts";
import { useJourneyPresentation } from "./journey-presentation.ts";

export type JourneyPlayback = {
  latest: JourneyCityView;
  queue: JourneyCityView[];
};
/** Never replace an in-flight car with a faster peer's next roll. Same-ID choice
 * updates extend that snapshot without replaying its road. First mount is settled. */
export function enqueueJourney(
  state: JourneyPlayback,
  incoming: JourneyCityView,
  skip: boolean,
): JourneyPlayback {
  if (skip)
    return state.latest === incoming && !state.queue.length
      ? state
      : { latest: incoming, queue: [] };
  if (state.latest === incoming) return state;
  const old = state.latest.movement?.id ?? -1;
  const id = incoming.movement?.id ?? -1;
  if (id < old) return state;
  const queue =
    id > old
      ? [...state.queue, incoming]
      : state.queue.map((v) =>
          v.movement?.id === id
            ? { ...incoming, checkpoint: incoming.checkpoint ?? v.checkpoint }
            : v,
        );
  return { latest: incoming, queue };
}
/** A same-roll family choice may still be boarding after the road completed. */
export function journeyPlaybackView(
  state: JourneyPlayback,
  previous: JourneyCityView,
  hold: boolean,
  skip: boolean,
) {
  return hold && !skip ? previous : (state.queue[0] ?? state.latest);
}
export function useJourneyPlayback(
  incoming: JourneyCityView,
  skip: boolean,
  ready?: boolean,
  hold = false,
) {
  const [hidden, setHidden] = useState(() => document.hidden);
  const [reduced, setReduced] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const visibility = () => setHidden(document.hidden);
    const preference = () => setReduced(mq.matches);
    document.addEventListener("visibilitychange", visibility);
    mq.addEventListener("change", preference);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      mq.removeEventListener("change", preference);
    };
  }, []);
  const snap = skip || hidden || reduced;
  const [state, setState] = useState<JourneyPlayback>(() => ({
    latest: incoming,
    queue: [],
  }));
  const next = enqueueJourney(state, incoming, snap);
  if (next !== state) setState(next);
  const [checkpointHold, setCheckpointHold] = useState<{
    view: JourneyCityView;
    until: number;
  }>();
  // A faster actor may confirm while an observer is still driving. Keep the
  // exact stopped snapshot long enough to read its one card before the next leg.
  useEffect(() => {
    if (!checkpointHold) return;
    if (snap) {
      setCheckpointHold(undefined);
      return;
    }
    if (incoming.checkpoint?.id === checkpointHold.view.checkpoint?.id) return;
    const timer = window.setTimeout(
      () => setCheckpointHold(undefined),
      Math.max(0, checkpointHold.until - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [checkpointHold, incoming.checkpoint?.id, snap]);
  const previous = useRef(incoming);
  const view =
    checkpointHold && !snap
      ? checkpointHold.view
      : journeyPlaybackView(next, previous.current, hold, snap);
  previous.current = view;
  const motion = useJourneyPresentation(view.movement, snap, ready);
  const complete = useCallback(
    (id: number) => {
      motion.complete(id);
      if (view.checkpoint)
        setCheckpointHold({ view, until: Date.now() + 1800 });
      setState((current) => ({
        ...current,
        queue: current.queue.filter((v) => (v.movement?.id ?? -1) > id),
      }));
    },
    [motion.complete, view],
  );
  return { view, presentation: motion.presentation, complete };
}
