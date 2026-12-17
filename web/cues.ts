import type { CueKind, Snapshot } from "../shared/games.ts";
import type { LiveSnapshot } from "./session.ts";

export type ActiveCue = {
  id: number;
  kind: CueKind;
  actor?: number;
  side?: "left" | "right";
  street?: boolean;
  heldBefore?: number;
  laid?: number;
  yutFrom?: number;
  yutTo?: number;
  reveal: boolean;
  finish: boolean;
};
export function between(
  previous: Snapshot | undefined,
  next: LiveSnapshot,
): ActiveCue | undefined {
  const from = previous?.table,
    to = next.table;
  if (
    !previous ||
    next.silent ||
    !to ||
    previous.code !== next.code ||
    next.rev !== previous.rev + 1 ||
    previous.me !== next.me ||
    previous.game !== next.game
  )
    return;
  const newRound = previous.boardVersion !== next.boardVersion;
  if (
    !newRound &&
    from &&
    from.cue.index === to.cue.index &&
    !(from.result && !to.result)
  )
    return;
  const street =
    next.game === "stud" &&
    !newRound &&
    !!from &&
    to.stats.some(
      (inSeat, i) =>
        (inSeat.cards?.length ?? 0) > (from.stats[i].cards?.length ?? 0),
    );
  const laid =
    to.cue.kind === "play" && to.lanes && from?.lanes
      ? to.lanes
          .flat()
          .find((id) => !from.lanes?.some((lane) => lane.includes(id)))
      : undefined;
  const side = (to.cue.actor ?? 0) % 2;
  const yutFrom =
    to.cue.kind === "place" && from?.yut && to.yut
      ? from.yut.positions[side].find(
          (at, i) => at !== to.yut?.positions[side][i],
        )
      : undefined;
  return {
    id: next.rev,
    kind: street ? "deal" : to.cue.kind,
    actor: to.cue.actor,
    side: to.cue.side,
    street,
    heldBefore: from?.hand?.length,
    laid,
    yutFrom,
    yutTo: yutFrom === undefined ? undefined : to.yut?.last,
    reveal:
      (!!from && from.center?.includes(-1) && !to.center?.includes(-1)) ||
      to.cue.kind === "reveal" ||
      (next.game === "blackjack" &&
        !!to.blackjack?.revealed &&
        !from?.blackjack?.revealed) ||
      (next.game === "stud" &&
        !!to.result &&
        !from?.result &&
        to.stats.some(
          (p, i) => i !== next.me && p.cards?.every((c) => c >= 0),
        )) ||
      false,
    finish: !!to.result && (newRound || to.result !== from?.result),
  };
}
