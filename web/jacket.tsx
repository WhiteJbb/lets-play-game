import { catalog, type Id } from "../shared/games.ts";
import { Cover } from "./art.tsx";
import "./jacket.css";

const editions: Record<string, [string, string]> = {
  yacht: ["YACHT", "DICE"],
  one: ["ONE", "CARD"],
  stud: ["SEVEN CARD", "STUD"],
  blackjack: ["BLACK", "JACK"],
  liar: ["LIAR’S", "DICE"],
  gomoku: ["GOMOKU", "五目"],
  hearts: ["HEARTS", "♥"],
  sevens: ["SEVENS", "7"],
  eights: ["CRAZY", "EIGHTS"],
  domino: ["DOMINO", "DOUBLE SIX"],
  yut: ["YUT", "NORI"],
  oldmaid: ["OLD", "MAID"],
  chess: ["CHESS", "♞"],
  janggi: ["JANGGI", "將棋"],
};

export function Jacket({ game }: { game: Id }) {
  const [title, sub] = editions[game] ?? [catalog[game].name, ""];
  return (
    <div className="gameJacket" data-game={game} aria-hidden="true">
      <div className="jacketInk">
        <span className="jacketBrand">
          TABLE N<sup>o</sup> 5
        </span>
        <span className="jacketTitle">
          {title}
          <span>{sub}</span>
        </span>
        <div className="jacketMotif">
          <Cover id={game} />
        </div>
      </div>
    </div>
  );
}
