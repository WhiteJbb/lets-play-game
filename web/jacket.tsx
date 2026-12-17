import { useEffect, useRef, useState } from "react";
import { catalog, type Id } from "../shared/games.ts";
import { Cover } from "./art.tsx";
import "./jacket.css";
// Eager URL imports put names in the JS manifest; images themselves are
// requested only after each specific jacket enters the visible rail or modal.
const photoFiles = import.meta.glob<string>("./media/editions/cover-*.webp", {
  eager: true,
  import: "default",
  query: "?url",
});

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
  "world-trip": ["세계일주", ""],
  journey: ["MILEPOST", "CITY JOURNEY"],
};

const coverNames: Partial<Record<Id, string>> = {
  one: "cards",
  oldmaid: "old-maid",
  domino: "dominoes",
  "world-trip": "world-trip-night",
  journey: "journey-afternoon",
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
  const photoName = coverNames[game] ?? game;
  const photo = photoFiles[`./media/editions/cover-${photoName}.webp`];
  const campaignArt = game === "world-trip" || game === "journey";
  useEffect(() => {
    const box = ref.current;
    if (!box || !photo || !allowPhoto || visible) return;
    // Don't start fetching an edition before the lobby is usable or while
    // it is scrolled outside of the actual collection rail.
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries.some(
            (entry) => entry.isIntersecting && entry.intersectionRatio >= 0.15,
          )
        ) {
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
          {sub && <span>{sub}</span>}
        </span>
        <div className="jacketMotif">
          <Cover id={game} />
        </div>
        {photo && visible && (
          <img
            className="jacketPhoto"
            src={photo}
            width={campaignArt ? 640 : 448}
            height={campaignArt ? 427 : 448}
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
