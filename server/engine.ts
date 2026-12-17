import type { Id } from "../shared/games.ts";
import type { Game } from "./core.ts";
import { Yacht, Liar } from "./dice.ts";
import { Stud } from "./stud.ts";
import { Shed, Sevens, Hearts, Blackjack } from "./cards.ts";
import { Domino, Gomoku } from "./boards.ts";
export const start: Record<Id, (names: string[]) => Game> = {
  yacht: (n) => new Yacht(n),
  liar: (n) => new Liar(n),
  one: (n) => new Shed(n, true),
  eights: (n) => new Shed(n, false),
  sevens: (n) => new Sevens(n),
  hearts: (n) => new Hearts(n),
  blackjack: (n) => new Blackjack(n),
  stud: (n) => new Stud(n),
  domino: (n) => new Domino(n),
  gomoku: (n) => new Gomoku(n),
};
