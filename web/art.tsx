import { suits, ranks } from "../shared/games.ts";
import type { Id, Tile } from "../shared/games.ts";

const pipMap = [
  [],
  [4],
  [0, 8],
  [0, 4, 8],
  [0, 2, 6, 8],
  [0, 2, 4, 6, 8],
  [0, 2, 3, 5, 6, 8],
];
export function Pips({ num }: { num: number }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      {pipMap[num].map((n) => (
        <circle
          key={n}
          cx={8 + (n % 3) * 12}
          cy={8 + Math.floor(n / 3) * 12}
          r="3.8"
          fill="currentColor"
        />
      ))}
    </svg>
  );
}
export function Bone({ tile }: { tile: Tile }) {
  return (
    <span className="bone" aria-label={tile.join("·")}>
      <Pips num={tile[0]} />
      <Pips num={tile[1]} />
    </span>
  );
}
export function Card({ c }: { c: number }) {
  if (c < 0) return <span className="card back" aria-label="뒷면" />;
  const s = Math.floor(c / 13);
  return (
    <span className={"card " + (s === 1 || s === 2 ? "red" : "")}>
      <b>{ranks[c % 13]}</b>
      <span>{suits[s]}</span>
    </span>
  );
}
function Face({
  x,
  y,
  a,
  num,
  tone = "#fff9e9",
  size = 50,
}: {
  x: number;
  y: number;
  a: number;
  num: number;
  tone?: string;
  size?: number;
}) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${a}) scale(${size / 50})`}>
      <rect
        x="-25"
        y="-21"
        width="50"
        height="50"
        rx="11"
        fill="#052923"
        opacity=".32"
      />
      <rect x="-25" y="-25" width="50" height="50" rx="11" fill={tone} />
      {pipMap[num].map((n) => (
        <circle
          key={n}
          cx={(n % 3) * 14 - 14}
          cy={Math.floor(n / 3) * 14 - 14}
          r="4.4"
          fill={num === 1 ? "#cf5136" : "#123d36"}
        />
      ))}
    </g>
  );
}
function Paper({
  x,
  y,
  a,
  r,
  s,
}: {
  x: number;
  y: number;
  a: number;
  r: string;
  s: string;
}) {
  const ink = "♦♥".includes(s) ? "#d85139" : "#153b35";
  return (
    <g transform={`translate(${x} ${y}) rotate(${a})`}>
      <rect
        x="-24"
        y="-29"
        width="48"
        height="66"
        rx="6"
        fill="#082a20"
        opacity=".32"
      />
      <rect
        x="-24"
        y="-33"
        width="48"
        height="66"
        rx="6"
        fill="#fffaf0"
        stroke="#deceb2"
        strokeWidth="1"
      />
      <text
        x="-19"
        y="-14"
        fontSize="17"
        fontFamily="Georgia,serif"
        fontWeight="bold"
        fill={ink}
      >
        {r}
      </text>
      <text x="2" y="19" textAnchor="middle" fontSize="34" fill={ink}>
        {s}
      </text>
    </g>
  );
}
export function HeroArt() {
  return (
    <svg className="heroArt" viewBox="0 0 330 150" aria-hidden="true">
      <g
        transform="rotate(-16 150 80)"
        fill="none"
        stroke="#8bc4a3"
        opacity=".3"
      >
        {[0, 1, 2, 3].map((i) => (
          <ellipse key={i} cx="166" cy="85" rx={145 + i * 12} ry={54 + i * 6} />
        ))}
      </g>
      <g transform="translate(-13 -16) scale(1.25)">
        <Paper x={112} y={70} a={-26} r="K" s="♣" />
        <Paper x={144} y={67} a={-4} r="A" s="♥" />
        <Paper x={176} y={75} a={16} r="7" s="♠" />
        <Face x={207} y={97} a={22} num={5} size={42} tone="#ffca5c" />
        <Face x={78} y={98} a={-15} size={35} num={3} />
      </g>
      {[
        [61, 50],
        [276, 24],
        [297, 99],
        [104, 15],
        [32, 119],
      ].map(([x, y], i) => (
        <path
          key={i}
          transform={`translate(${x} ${y}) scale(${i % 2 ? 0.6 : 1})`}
          d="M0 -11 Q1 -1 10 0 Q1 1 0 11 Q-1 1 -10 0 Q-1 -1 0 -11"
          fill="#ffcf6a"
        />
      ))}
    </svg>
  );
}
const palettes: Record<Id, [string, string]> = {
  yacht: ["#bce1cd", "#569474"],
  one: ["#f9cfb7", "#e28560"],
  stud: ["#cbd5f4", "#869cd5"],
  blackjack: ["#b9ded7", "#77ad9e"],
  liar: ["#f9de9f", "#daa33d"],
  gomoku: ["#f2d6ac", "#c69254"],
  hearts: ["#f6c6c5", "#e78f91"],
  sevens: ["#d4cbf2", "#9682c6"],
  eights: ["#d0e6ac", "#8bae5b"],
  domino: ["#bedde9", "#82abc0"],
};
export function Cover({ id }: { id: Id }) {
  const [bg, accent] = palettes[id];
  const cards: Partial<Record<Id, string[]>> = {
    one: ["Q♠", "A♥"],
    stud: ["K♦", "K♠", "K♥"],
    blackjack: ["A♠", "J♦"],
    sevens: ["6♣", "7♦", "8♠"],
    eights: ["8♣", "8♥"],
    hearts: ["Q♠", "5♥", "A♥"],
  };
  return (
    <svg
      viewBox="0 0 190 96"
      aria-hidden="true"
      style={{ backgroundColor: bg }}
    >
      <g stroke={accent} strokeWidth="1.5" fill="none" opacity=".52">
        <circle cx="92" cy="48" r="58" strokeDasharray="3 5" />
        <path d="M24 26h14m-7 -7v14M146 78h12m-6 -6v12" />
        <circle cx="166" cy="33" r="3" />
        <circle cx="23" cy="70" r="2" />
      </g>
      {id === "yacht" && (
        <>
          <Face x={72} y={45} a={-16} num={5} />
          <Face x={116} y={52} a={16} num={3} tone="#ffce65" />
        </>
      )}
      {id === "liar" && (
        <>
          <path d="M51 67L63 15Q81 7 99 15L110 67Z" fill="#1d6052" />
          <ellipse cx="81" cy="67" rx="30" ry="8" fill="#0d3028" />
          <path
            d="M58 38Q81 29 103 38"
            fill="none"
            stroke="#efb947"
            strokeWidth="4"
          />
          <Face x={118} y={54} a={14} num={6} size={39} />
        </>
      )}
      {id === "gomoku" && (
        <g transform="translate(95 47) rotate(-8)">
          {[-32, -16, 0, 16, 32].map((n) => (
            <path
              key={n}
              d={`M-32 ${n}h64M${n} -32v64`}
              stroke="#976539"
              fill="none"
            />
          ))}
          {[
            [0, 0],
            [16, 0],
            [-16, 16],
            [0, -16],
            [16, -16],
            [0, 16],
            [-32, 32],
          ].map(([x, y], i) => (
            <circle
              key={i}
              cx={x}
              cy={y}
              r="7.5"
              fill={i % 2 ? "#fffdf5" : "#16332e"}
            />
          ))}
        </g>
      )}
      {id === "domino" &&
        [
          [78, -23, 3, 2],
          [114, 19, 5, 4],
        ].map(([x, a, f, s]) => (
          <g key={x} transform={`translate(${x} 48) rotate(${a})`}>
            <rect
              x="-17"
              y="-32"
              width="34"
              height="68"
              fill="#315d6e"
              rx="6"
            />
            <rect
              x="-17"
              y="-35"
              width="34"
              height="68"
              fill="#fff9e9"
              rx="6"
            />
            <path d="M-15 -1h30" stroke="#36574a" />
            <svg x="-15" y="-32" width="30" height="30">
              <Pips num={f} />
            </svg>
            <svg x="-15" y="1" width="30" height="30">
              <Pips num={s} />
            </svg>
          </g>
        ))}
      {cards[id]?.map(([r, s], i, all) => {
        const lane = i - (all.length - 1) / 2;
        return (
          <Paper
            key={i}
            x={95 + lane * (all.length === 2 ? 33 : 25)}
            y={46 + Math.abs(lane) * 5}
            a={lane * (all.length === 2 ? 28 : 18)}
            r={r}
            s={s}
          />
        );
      })}
    </svg>
  );
}
