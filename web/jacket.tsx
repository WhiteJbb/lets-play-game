import { useEffect, useRef, useState } from "react";
import { catalog, type Id } from "../shared/games.ts";
import { Cover } from "./art.tsx";
import "./jacket.css";
import yachtCover from "./media/editions/cover-yacht.webp";
import cardCover from "./media/editions/cover-cards.webp";
import yutCover from "./media/editions/cover-yut.webp";
import chessCover from "./media/editions/cover-chess.webp";

import journeyCover from "./media/journey/journey-start.webp";

const photos: Partial<Record<Id, string>> = {
  journey: journeyCover,
  yacht: yachtCover,
  one: cardCover,
  yut: yutCover,
  chess: chessCover,
};

const editions: Record<string, [string, string]> = {
  journey: ["MILEPOST", "TEN YEARS"],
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

export function Jacket({
  game,
  allowPhoto = false,
}: {
  game: Id;
  allowPhoto?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, showPhoto] = useState(false);
  const [loaded, photoLoaded] = useState(false);
  const photo = photos[game];
  useEffect(() => {
    const box = ref.current;
    if (!box || !photo || !allowPhoto || visible) return;
    // Don't start fetching an edition before the lobby is usable or while
    // it is scrolled outside of the actual collection rail.
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          showPhoto(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [photo, allowPhoto, visible]);
  const [title, sub] = editions[game] ?? [catalog[game].name, ""];
  return (
    <div className="gameJacket" data-game={game} aria-hidden="true" ref={ref}>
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
        {photo && visible && (
          <img
            className="jacketPhoto"
            src={photo}
            width={448}
            height={448}
            alt=""
            decoding="async"
            loading="lazy"
            fetchPriority="low"
            data-ready={loaded}
            onLoad={() => photoLoaded(true)}
          />
        )}
      </div>
    </div>
  );
}
