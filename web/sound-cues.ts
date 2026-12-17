import type { Outcome } from "../shared/account.ts";
import type { Id, Table } from "../shared/games.ts";
import type { ActiveCue } from "./cues.ts";
import type { foley } from "./foley-atlas.ts";

export type Sound = keyof typeof foley;
const cardGames: ReadonlySet<Id> = new Set([
  "one",
  "eights",
  "sevens",
  "hearts",
  "oldmaid",
  "blackjack",
  "stud",
]);

/** One material cue per confirmed action. Inputs, modals and empty turns are silent. */
export function soundForCue(
  game: Id,
  event: ActiveCue,
  table: Table | undefined,
  me: number,
): { name: Sound; delay: number } | undefined {
  if (event.finish) return { name: finish(table?.outcome), delay: 230 };
  if (event.reveal)
    return { name: game === "liar" ? "cup" : "reveal", delay: 72 };
  switch (event.kind) {
    case "deal":
      return cardGames.has(game) ? { name: "deal", delay: 32 } : undefined;
    case "play":
      return { name: "play", delay: 82 };
    case "draw":
      return { name: game === "domino" ? "tile" : "draw", delay: 74 };
    case "roll":
      return {
        name:
          game === "journey"
            ? "wood"
            : game === "yut"
              ? "sticks"
              : game === "yacht" && (table?.kept?.length ?? 0) >= 3
                ? "roll-light"
                : "roll",
        delay: game === "journey" ? 495 : 9,
      };
    case "place":
      return {
        name: game === "gomoku" ? "stone" : game === "domino" ? "tile" : "wood",
        delay: 119,
      };
    case "keep":
      return event.actor === me ? { name: "keep", delay: 58 } : undefined;
    case "score":
      return { name: "score", delay: 33 };
    case "chip":
      return { name: "chip", delay: 57 };
    case "reveal":
      return { name: game === "liar" ? "cup" : "reveal", delay: 72 };
    case "turn":
      return undefined;
  }
}

function finish(outcome?: Outcome): Sound {
  return outcome === "draw"
    ? "finish-draw"
    : outcome === "loss"
      ? "finish-loss"
      : "finish";
}
