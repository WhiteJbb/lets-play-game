import type { CSSProperties } from "react";
import {
  cardName,
  ranks,
  suits,
  isJoker,
  COLOR_JOKER,
} from "../shared/games.ts";
import jack from "./media/card-print/table-jack.webp";
import queen from "./media/card-print/table-queen.webp";
import king from "./media/card-print/table-king.webp";
import joker from "./media/card-print/table-joker.webp";
import "./card-print.css";
import "./card-stage-assets.css";

const pips: readonly (readonly (readonly [number, number])[])[] = [
  [],
  [[36, 50]],
  [
    [36, 21],
    [36, 79],
  ],
  [
    [36, 21],
    [36, 50],
    [36, 79],
  ],
  [
    [25, 21],
    [47, 21],
    [25, 79],
    [47, 79],
  ],
  [
    [25, 21],
    [47, 21],
    [36, 50],
    [25, 79],
    [47, 79],
  ],
  [
    [25, 21],
    [47, 21],
    [25, 50],
    [47, 50],
    [25, 79],
    [47, 79],
  ],
  [
    [25, 21],
    [47, 21],
    [36, 35],
    [25, 50],
    [47, 50],
    [25, 79],
    [47, 79],
  ],
  [
    [25, 21],
    [47, 21],
    [36, 35],
    [25, 50],
    [47, 50],
    [36, 65],
    [25, 79],
    [47, 79],
  ],
  [
    [25, 21],
    [47, 21],
    [25, 40],
    [47, 40],
    [36, 50],
    [25, 60],
    [47, 60],
    [25, 79],
    [47, 79],
  ],
  [
    [25, 21],
    [47, 21],
    [36, 31],
    [25, 40],
    [47, 40],
    [25, 60],
    [47, 60],
    [36, 69],
    [25, 79],
    [47, 79],
  ],
];
const portraits: Record<string, string> = { J: jack, Q: queen, K: king };
type Marker = { x: number; y: number; size: number; invert?: boolean };

function indexAt(rank: string, bottom = false) {
  return (
    <i className="cardPrintIndex" data-bottom={bottom || undefined}>
      <b data-card-index>{rank}</b>
      <i className="cardSuitStamp" />
    </i>
  );
}

function Pips({ values }: { values: Marker[] }) {
  return values.map(({ x, y, size, invert }) => (
    <i
      className="cardSuitStamp cardPip"
      key={x + ":" + y}
      data-pip
      data-invert={invert || undefined}
      style={
        {
          left: x / 0.72 + "%",
          top: y + "%",
          width: size / 0.72 + "%",
        } as CSSProperties
      }
    />
  ));
}

function Joker({ c }: { c: number }) {
  const color = c === COLOR_JOKER;
  return (
    <span
      className={
        "card joker cardPrinted " + (color ? "colorJoker" : "monoJoker")
      }
      role="img"
      aria-label={cardName(c)}
      data-rank="JOKER"
      data-joker={color ? "color" : "mono"}
    >
      <i className="cardFace cardPrintCanvas" aria-hidden="true">
        <b className="jokerIndex">JOKER</b>
        <b className="jokerIndex" data-bottom>
          JOKER
        </b>
        <i className="jokerInk">
          <img src={joker} alt="" draggable={false} decoding="async" />
        </i>
      </i>
    </span>
  );
}

export function Card({ c }: { c: number }) {
  if (isJoker(c)) return <Joker c={c} />;
  if (!Number.isInteger(c) || c < 0 || c > 51)
    return (
      <span className="card back" role="img" aria-label="뒷면">
        <i aria-hidden="true">05</i>
      </span>
    );
  const s = Math.floor(c / 13),
    n = (c % 13) + 1,
    rank = ranks[n - 1],
    portrait = portraits[rank];
  return (
    <span
      className={"card cardPrinted " + (s === 1 || s === 2 ? "red" : "black")}
      role="img"
      aria-label={cardName(c)}
      data-rank={rank}
      data-suit={suits[s]}
    >
      <i className="cardFace cardPrintCanvas" aria-hidden="true">
        {indexAt(rank)}
        {indexAt(rank, true)}
        {portrait ? (
          <i className="cardCourtPrint" data-court={rank}>
            <img src={portrait} alt="" draggable={false} decoding="async" />
            <img src={portrait} alt="" draggable={false} decoding="async" />
          </i>
        ) : (
          <Pips
            values={pips[n].map(([x, y]) => ({
              x,
              y,
              size: n === 1 ? 31 : n < 7 ? 13 : 11.5,
              invert: y > 50,
            }))}
          />
        )}
      </i>
    </span>
  );
}
