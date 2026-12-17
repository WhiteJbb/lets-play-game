import {
  cardName,
  ranks,
  suits,
  isJoker,
  COLOR_JOKER,
} from "../shared/games.ts";

const suitPaths = [
  "M10 0a4.5 4.5 0 0 1 4.25 6A4.5 4.5 0 1 1 12 13Q12 17 15 19H5q3-2 3-6A4.5 4.5 0 1 1 5.75 6 4.5 4.5 0 0 1 10 0Z",
  "M10 0Q14 5 20 9.5Q14 14 10 19Q6 14 0 9.5Q6 5 10 0Z",
  "M10 19C8 16 0 11 0 5.5 0 0 7-1.8 10 3.8 13-1.8 20 0 20 5.5c0 5.5-8 10.5-10 13.5Z",
  "M10 0C12 3 20 8.5 20 13c0 4.5-5.5 5.3-8 2q.1 3.8 3 5H5q2.9-1.2 3-5c-2.5 3.3-8 2.5-8-2 0-4.5 8-10 10-13Z",
];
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
function Suit({
  s,
  x,
  y,
  size,
  invert = false,
  pip = false,
}: {
  s: number;
  x: number;
  y: number;
  size: number;
  invert?: boolean;
  pip?: boolean;
}) {
  return (
    <path
      data-pip={pip || undefined}
      d={suitPaths[s]}
      fill="currentColor"
      transform={`translate(${x} ${y}) rotate(${invert ? 180 : 0}) scale(${size / 20}) translate(-10 -9.5)`}
    />
  );
}
function Court({ rank, suit }: { rank: string; suit: number }) {
  const robe = rank === "J" ? "#287061" : rank === "Q" ? "#9e3339" : "#273d5c";
  return (
    <g data-court={rank}>
      <rect
        x="18"
        y="12"
        width="36"
        height="76"
        rx="2"
        fill="#f2e1bc"
        stroke="#987b45"
        strokeWidth=".8"
      />
      <path
        d="M18 12h36v76H18Z"
        fill="none"
        stroke="#e3b86a"
        strokeWidth=".5"
      />
      {[0, 180].map((angle) => (
        <g key={angle} transform={`rotate(${angle} 36 50)`}>
          <path d="M18 50V39l8-7 21 5 7 13Z" fill={robe} />
          <path
            d="m18 44 7 6h7l-5-16m13 16 9-12"
            fill="none"
            stroke="#eac678"
            strokeWidth="2"
          />
          <path
            d="m19 48 15 2 20-3"
            fill="none"
            stroke="#f1d1a2"
            strokeWidth="1"
          />
          <path
            d="M31 24h11v11l-4 4-7-3Z"
            fill="#f9ca9d"
            stroke="#644332"
            strokeWidth=".8"
          />
          <path
            d="m41 27 2 4-3 1m-5-3h2"
            fill="none"
            stroke="#462a21"
            strokeWidth=".8"
            strokeLinecap="round"
          />
          {rank === "J" ? (
            <>
              <path
                d="m28 27 1-7 12-4 5 9-4 1Z"
                fill="#223f42"
                stroke="#a57d3c"
              />
              <path d="M37 22q4-7 11-7-3 4-11 7Z" fill="#fdd181" />
              <path d="m46 47 5-21" stroke="#f9d495" strokeWidth="2" />
              <path d="m50 27 2-4" stroke="#b13b40" strokeWidth="2.2" />
            </>
          ) : rank === "Q" ? (
            <>
              <path
                d="m29 25 1-6 4 3 3-5 3 5 4-4 1 8Z"
                fill="#f2be62"
                stroke="#89523c"
              />
              <path
                d="M29 27q-3 7 2 11l2-3-1-8m13 0q1 6-3 10l-1-3 1-7"
                fill="#533932"
              />
              <path
                d="m48 48-1-16m1 9 3-3"
                stroke="#c7d1a2"
                strokeWidth="1.2"
              />
              <path
                d="M47 25q-4-4-5 1-3 4 2 6 4 4 6-1 5-4 0-6Z"
                fill="#b64751"
                stroke="#f2ca8a"
              />
            </>
          ) : (
            <>
              <path
                d="m28 25-1-8 5 4 4-7 4 7 6-4-2 9Z"
                fill="#edbc5b"
                stroke="#844d37"
              />
              <path d="m31 30 2 4 4-1 4 2-3 5-5-1Z" fill="#543833" />
              <path d="M49 25v23m-3-4h6" stroke="#efd397" strokeWidth="1.2" />
              <path d="m46 25 3-5 3 5-3 4Z" fill="#a74047" stroke="#eaca7d" />
            </>
          )}
          <Suit s={suit} x={23} y={19} size={6} />
          <path d="M18 50h36" stroke="#a18455" strokeWidth=".7" />
        </g>
      ))}
    </g>
  );
}
function Joker({ c }: { c: number }) {
  const color = c === COLOR_JOKER;
  const ink = color ? "#852b41" : "#242b30";
  const edge = color ? "#d7ac64" : "#777977";
  return (
    <span
      className={"card joker " + (color ? "colorJoker" : "monoJoker")}
      role="img"
      aria-label={cardName(c)}
      data-rank="JOKER"
      data-joker={color ? "color" : "mono"}
    >
      <svg className="cardFace" viewBox="0 0 72 100" aria-hidden="true">
        <path
          d="M4 25v-6h7M68 75v6h-7"
          fill="none"
          stroke={edge}
          strokeWidth="1.2"
        />
        {[0, 180].map((angle) => (
          <g key={angle} transform={`rotate(${angle} 36 50)`}>
            <text
              x="7"
              y="14"
              fill={ink}
              fontSize="8.5"
              fontFamily="Georgia,serif"
              fontWeight="bold"
            >
              ★
            </text>
            <text
              x="16"
              y="14"
              fill={ink}
              fontSize="7.2"
              fontFamily="Georgia,serif"
              fontWeight="bold"
              letterSpacing=".7"
            >
              JOKER
            </text>
          </g>
        ))}
        <path
          d="M36 20 63 50 36 80 9 50Z"
          fill={color ? "#f4dfaf" : "#e7e5df"}
          stroke={edge}
        />
        <path
          d="M36 24 58 50 36 76 14 50Z"
          fill="none"
          stroke={ink}
          strokeWidth=".45"
        />
        <path d="m21 48-2-10 9 5 8-13 8 13 9-5-2 10-8 7H29Z" fill={ink} />
        <path
          d="m20 40 10 7 6-14 7 14 9-7-3 10H23Z"
          fill={color ? "#2a6651" : "#626663"}
        />
        <path d="M22 54 32 58h8l10-4-5 12-9 5-9-5Z" fill={ink} />
        <path
          d="M30 53c1 1 3 1 4 0m4 0c1 1 3 1 4 0"
          fill="none"
          stroke={color ? "#f7e0a2" : "#f7f3e8"}
          strokeWidth="1.2"
        />
        <path d="m34 64 2 2 2-2" fill="none" stroke={edge} strokeWidth="1.2" />
        <g fill={edge}>
          <circle cx="19" cy="37.5" r="1.7" />
          <circle cx="53" cy="37.5" r="1.7" />
          <circle cx="36" cy="30" r="1.7" />
        </g>
        <path d="m14 80 2 3-2 3-2-3Zm44-66 2 3-2 3-2-3Z" fill={edge} />
      </svg>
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
    rank = ranks[n - 1];
  const court = n > 10;
  return (
    <span
      className={"card " + (s === 1 || s === 2 ? "red" : "black")}
      role="img"
      aria-label={cardName(c)}
      data-rank={rank}
      data-suit={suits[s]}
    >
      <svg className="cardFace" viewBox="0 0 72 100" aria-hidden="true">
        {[0, 180].map((angle) => (
          <g key={angle} transform={`rotate(${angle} 36 50)`}>
            <text
              x="9"
              y="14"
              textAnchor="middle"
              fill="currentColor"
              fontSize={rank === "10" ? "11" : "14"}
              fontFamily="Georgia,serif"
              fontWeight="bold"
            >
              {rank}
            </text>
            <Suit s={s} x={9} y={22} size={8} />
          </g>
        ))}
        {court ? (
          <Court rank={rank} suit={s} />
        ) : (
          pips[n].map(([x, y]) => (
            <Suit
              key={x + ":" + y}
              s={s}
              x={x}
              y={y}
              size={n === 1 ? 31 : n < 7 ? 13 : 11.5}
              invert={y > 50}
              pip
            />
          ))
        )}
      </svg>
    </span>
  );
}
