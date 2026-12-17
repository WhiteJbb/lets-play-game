import type { Id } from "../shared/games.ts";

export type Pace = "quick" | "standard" | "long";

// Relative session feel, not a measured duration. Includes the game's entire
// current match (one hand for Stud or Blackjack, all ledgers for Yacht).
const paceByGame: Record<Id, Pace> = {
  blackjack: "quick",
  one: "quick",
  eights: "quick",
  oldmaid: "quick",
  stud: "quick",
  gomoku: "quick",
  domino: "standard",
  hearts: "standard",
  sevens: "standard",
  liar: "standard",
  yacht: "standard",
  yut: "standard",
  chess: "long",
  janggi: "long",
  "world-trip": "long",
  journey: "long",
};

const labels: Record<Pace, string> = {
  quick: "짧게",
  standard: "보통",
  long: "길게",
};

export function editionPace(game: Id): { pace: Pace; label: string } {
  const pace = paceByGame[game];
  return { pace, label: labels[pace] };
}
