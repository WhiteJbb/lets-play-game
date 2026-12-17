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
const palettes: Partial<Record<Id, [string, string]>> = {
  yacht: ["#e4d3b2", "#795e42"],
  one: ["#ead9be", "#8d4a40"],
  stud: ["#e4d5bb", "#765738"],
  blackjack: ["#edddc1", "#416252"],
  liar: ["#e7d6b7", "#806841"],
  gomoku: ["#e7dbc2", "#816042"],
  hearts: ["#e8d8be", "#8a4150"],
  sevens: ["#e9e0cd", "#745c59"],
  eights: ["#e5d9bc", "#615d45"],
  chess: ["#e6dcc1", "#66543e"],
  janggi: ["#ebd4b3", "#745540"],
  yut: ["#e9d7ae", "#825532"],
  oldmaid: ["#ebd6bc", "#813941"],
  domino: ["#e9dbc0", "#58605a"],
};
export function Cover({ id }: { id: Id }) {
  const [bg, accent] = palettes[id] ?? ["#e4d5bb", "#66583f"];
  const cards: Partial<Record<Id, string[]>> = {
    one: ["Q♠", "A♥"],
    oldmaid: ["Q♣", "Q♦", "Q♠"],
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
      <g stroke={accent} opacity=".35" fill="none">
        <path d="M8 11V6h11m152 0h11v5M8 85v5h11m152 0h11v-5" />
        <ellipse cx="95" cy="67" rx="38" ry="13" />
      </g>
      {id === "yacht" && (
        <>
          <Face x={72} y={45} a={-16} num={5} />
          <Face x={116} y={52} a={16} num={3} tone="#bc8e58" />
        </>
      )}
      {id === "liar" && (
        <>
          <path d="M51 67L63 15Q81 7 99 15L110 67Z" fill="#665044" />
          <ellipse cx="81" cy="67" rx="30" ry="8" fill="#0d3028" />
          <path
            d="M58 38Q81 29 103 38"
            fill="none"
            stroke="#b18a59"
            strokeWidth="4"
          />
          <Face x={118} y={54} a={14} num={6} size={39} />
        </>
      )}
      {id === "yut" &&
        [0, 1, 2, 3].map((i) => (
          <g
            key={i}
            transform={`translate(${65 + i * 20} 48) rotate(${i * 7 - 12})`}
          >
            <rect
              width="15"
              height="68"
              rx="6"
              y="-34"
              x="-7"
              fill={i === 1 ? "#bd7539" : "#f8e2ac"}
              stroke="#834f29"
            />
            {i !== 1 && (
              <path
                d="M-4 -22L4 -14M-4 -14L4 -22M-4 22L4 14M-4 14L4 22"
                stroke="#98462e"
                strokeWidth="2"
              />
            )}
          </g>
        ))}
      {id === "chess" && (
        <path
          transform="translate(95 47)"
          fill="#1e382b"
          d="M-17 16Q-12 11 -11 -5 Q-23 -14 -17 -24 L-4 -17 V-24 H-10 V-30 H-4 V-36 H4 V-30 H10 V-24 H4 V-17 L17 -24 Q23 -14 11 -5 Q12 11 17 16 L20 21 V26 H-20 V21ZM-24 30H24V36H-24Z"
        />
      )}
      {id === "janggi" &&
        ["楚", "漢"].map((name, i) => (
          <g
            key={name}
            transform={`translate(${68 + i * 54} ${43 + i * 10}) rotate(${i ? 7 : -10})`}
          >
            <path
              d="M-12 -28H12L28 -12V12L12 28H-12L-28 12V-12Z"
              fill="#fff1ce"
              stroke="#9f6637"
              strokeWidth="3"
            />
            <text
              textAnchor="middle"
              y="12"
              fontSize="34"
              fill={i ? "#b63827" : "#145846"}
            >
              {name}
            </text>
          </g>
        ))}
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
