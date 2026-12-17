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
  journey: ["#366b62", "#ffeab9"],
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
  "world-trip": ["#e5d6a9", "#3e6350"],
  oldmaid: ["#ebd6bc", "#813941"],
  domino: ["#e9dbc0", "#58605a"],
};
export function Cover({ id }: { id: Id }) {
  const [bg, accent] = palettes[id] ?? ["#e4d5bb", "#66583f"];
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
      <g stroke={accent} opacity=".35" fill="none">
        <path d="M8 11V6h11m152 0h11v5M8 85v5h11m152 0h11v-5" />
        <ellipse cx="95" cy="67" rx="38" ry="13" />
      </g>
      {id === "journey" && (
        <g>
          <path
            d="M26 71L43 19L82 29L123 20L158 35L168 75L128 67L88 80L50 66Z"
            fill="#e9cf9d"
            stroke="#382f25"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M50 66L59 24M88 80L82 29M128 67L123 20"
            fill="none"
            stroke="#b38d58"
          />
          <path
            d="M43 54Q78 41 90 55T149 38"
            fill="none"
            stroke="#37605d"
            strokeWidth="2"
            strokeDasharray="2 4"
          />
          <circle cx="126" cy="45" r="12" fill="#ad5637" />
          <path d="M126 36l2 7 7 2-7 2-2 7-2-7-7-2 7-2Z" fill="#fff0bc" />
        </g>
      )}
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
      {id === "yut" && (
        <>
          <g transform="translate(61 48) rotate(-9)" stroke="#995648">
            <rect
              x="-34"
              y="-34"
              width="68"
              height="68"
              rx="4"
              fill="#8e473a"
              stroke="#693627"
            />
            <rect x="-30" y="-30" width="60" height="60" fill="#efdbb3" />
            <path
              d="M-23 -23H23V23H-23ZM-23 -23L23 23M23 -23L-23 23"
              fill="none"
            />
            {[
              [-23, -23],
              [-23, 23],
              [23, -23],
              [23, 23],
              [0, 0],
              [-12, -12],
              [12, 12],
              [-12, 12],
              [12, -12],
              [0, -23],
              [-23, 0],
              [23, 0],
              [0, 23],
            ].map(([x, y], i) => (
              <circle
                key={i}
                cx={x}
                cy={y}
                r={i <= 4 ? 3.3 : 2.15}
                fill={i === 8 ? "#4d7074" : "#eed3a4"}
              />
            ))}
          </g>
          {[0, 1, 2, 3].map((i) => (
            <g
              key={i}
              transform={`translate(${103 + i * 15} ${46 + i * 1.8}) rotate(${i * 11 - 9})`}
            >
              <rect
                width="11"
                height="62"
                rx="4"
                y="-27"
                x="-5"
                fill="#b48557"
              />
              <rect
                width="11"
                height="61"
                rx="4"
                y="-29"
                x="-5"
                fill={i === 1 ? "#b27446" : "#fae2b5"}
                stroke="#835437"
              />
              {i !== 1 && (
                <path
                  d="M-2 -20L3 -15M-2 -15L3 -20M-2 19L3 24M-2 24L3 19"
                  stroke="#8f4634"
                  strokeWidth="1.35"
                />
              )}
            </g>
          ))}
        </>
      )}
      {id === "chess" && (
        <>
          <g transform="translate(36 76) skewX(-26)">
            <rect
              x="0"
              y="-27"
              width="124"
              height="37"
              rx="3"
              fill="#593c2e"
              stroke="#9a7652"
            />
            {Array.from({ length: 24 }, (_, i) => (
              <rect
                key={i}
                x={3 + (i % 8) * 14.75}
                y={-24 + Math.floor(i / 8) * 10}
                width="14.75"
                height="10"
                fill={(i + Math.floor(i / 8)) % 2 ? "#8e684b" : "#efd6ab"}
              />
            ))}
          </g>
          <path
            transform="translate(79 43) scale(.89)"
            fill="#292824"
            stroke="#f7dfb4"
            strokeWidth="1.4"
            d="M-17 20Q-12 13 -11 -7 Q-23 -14 -17 -24 L-4 -17 V-24 H-10 V-30 H-4 V-36 H4 V-30 H10 V-24 H4 V-17 L17 -24 Q23 -14 11 -7 Q12 13 17 20 L20 26 H-20ZM-21 27H21L23 34H-23Z"
          />
          <path
            transform="translate(114 53) scale(.8)"
            fill="#fff2d7"
            stroke="#423328"
            strokeWidth="1.8"
            d="M-17 18Q-14 3 2 -7L-3 -12L-11 -6L-18 -9L-16 -18L-5 -26L-3 -34L7 -28L14 -29Q22 -13 17 18ZM-18 18H18L21 26H-21Z M-2 -20H.5M9 -22Q17 -10 9 4"
            strokeLinejoin="round"
          />
        </>
      )}
      {id === "janggi" && (
        <>
          <g transform="translate(45 17)" stroke="#946542" strokeWidth=".9">
            <path
              d="M0 0H100V61H0Z M20 0V61M40 0V61M60 0V61M80 0V61M0 20H100M0 40H100 M20 0L80 61M80 0L20 61"
              fill="none"
            />
          </g>
          {["楚", "漢"].map((name, i) => (
            <g
              key={name}
              transform={`translate(${69 + i * 51} ${43 + i * 11}) rotate(${i ? 7 : -10})`}
            >
              <path
                d="M-11 -25H11L25 -11V12L11 26H-11L-25 12V-11Z"
                fill="#885637"
                stroke="#684226"
                strokeWidth="2"
              />
              <path
                d="M-11 -28H11L24 -15V8L11 21H-11L-24 8V-15Z"
                fill={i ? "#efc99a" : "#f6deb0"}
                stroke="#a37148"
                strokeWidth="1.5"
              />
              <text
                textAnchor="middle"
                y="8.5"
                fontWeight="800"
                fontFamily="serif"
                fontSize="30"
                fill={i ? "#94362a" : "#235b54"}
              >
                {name}
              </text>
            </g>
          ))}
        </>
      )}
      {id === "world-trip" && (
        <g stroke="#334839" strokeWidth="1.2">
          <ellipse cx="95" cy="78" rx="73" ry="11" fill="#9d9a67" />
          {[
            [48, 36, 24],
            [80, 44, 28],
            [116, 31, 24],
          ].map(([x, y, w], i) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              <path
                d={`M0 4h${w}v33H0Z`}
                fill={i === 1 ? "#ccab78" : "#f1d9a5"}
              />
              <path
                d={`M-4 5 ${w / 2} -10 ${w + 4} 5Z`}
                fill={i === 1 ? "#466452" : "#985846"}
              />
              <path d="M5 11h5v8H5zm10 0h5v8h-5zM9 25h6v12H9Z" fill="#566451" />
            </g>
          ))}
          <path
            d="M35 81V45m-6 17c-12-4-8-18 3-21 9-7 22 3 18 12 1 8-12 12-21 9Zm124 18V54m-7 12c-9-5-3-16 5-15 5-8 17-2 17 6 2 7-12 12-22 9Z"
            fill="#809262"
          />
        </g>
      )}
      {id === "oldmaid" && (
        <>
          <path
            d="M27 59Q95 15 163 59L155 76Q95 43 35 76Z"
            fill="#79444b"
            stroke="#5f3540"
          />
          {[-1, 0, 1].map((position, i) => (
            <g
              key={i}
              transform={`translate(${71 + position * 25} ${48 + position * 4}) rotate(${position * 17 - 12})`}
            >
              <rect
                width="39"
                height="61"
                x="-18"
                y="-28"
                rx="4"
                fill="#3f2730"
                opacity=".5"
              />
              <rect
                width="39"
                height="61"
                x="-19"
                y="-31"
                rx="4"
                stroke="#e9bd77"
                fill="#623449"
              />
              <path
                d="M-14-26h29v50h-29Z M0-22L13-1 0 20-13-1Z"
                fill="none"
                stroke="#e5b777"
              />
              <circle cy="-1" r="7" fill="#452b36" stroke="#be976d" />
              <text
                y="1.6"
                textAnchor="middle"
                fontWeight="800"
                fontFamily="serif"
                fontSize="7"
                fill="#ebca8e"
              >
                05
              </text>
            </g>
          ))}
          <Paper x={117} y={48} a={24} r="Q" s="♠" />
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
