import type { CSSProperties } from "react";
import { nightBills, won } from "../shared/night-market.ts";
export { won };

const number = new Intl.NumberFormat("ko-KR");
export const walletOrder = nightBills.denominations;
const themes = [
  {
    name: "돛단배",
    code: "01",
    ink: "#95d8c6",
    paper: "#226b67",
    edge: "#15423f",
  },
  {
    name: "비행기",
    code: "02",
    ink: "#b7cff9",
    paper: "#355995",
    edge: "#1b365c",
  },
  {
    name: "관람차",
    code: "03",
    ink: "#ddd1f3",
    paper: "#63497f",
    edge: "#3c2d53",
  },
  {
    name: "빌딩",
    code: "04",
    ink: "#ffd7c2",
    paper: "#923f48",
    edge: "#512936",
  },
  {
    name: "지구본",
    code: "05",
    ink: "#fff0b2",
    paper: "#956b22",
    edge: "#563d1c",
  },
] as const;
function Motif({ index }: { index: number }) {
  return (
    <svg
      viewBox="0 0 64 46"
      fill="none"
      aria-hidden="true"
      className="nightNoteMotif"
    >
      {index === 0 ? (
        <g stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
          <path fill="currentColor" d="M31 4v26H15zM34 10l11 19H34z" />
          <path d="M12 32h40l-6 7H21zM6 42c6-3 9-3 15-1s11 2 17 0 11-1 19 0M8 23c2-3 5-3 7 0m30-8c2-3 5-3 7 0" />
        </g>
      ) : index === 1 ? (
        <g stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
          <path
            fill="currentColor"
            d="m12 37 14-12L15 15l3-3 17 6L49 8l7-1-1 5-17 12 1 16-3 2-7-13-14 9-4 1z"
          />
          <path d="M6 29h11M10 8h13M44 32h12M43 36h6" />
        </g>
      ) : index === 2 ? (
        <g stroke="currentColor" strokeWidth="1.45">
          <circle cx="32" cy="20" r="14" />
          <path d="M13 42h38M26 42l6-22 6 22M18 20h28M32 6v28M22 10l20 20m0-20L22 30" />
          {[
            [-14, 0],
            [-10, -10],
            [0, -14],
            [10, -10],
            [14, 0],
            [10, 10],
            [-10, 10],
          ].map(([x, y]) => (
            <rect
              key={x + ":" + y}
              x={30 + x}
              y={18 + y}
              width="4"
              height="5"
              rx="1"
              fill="currentColor"
            />
          ))}
          <circle cx="32" cy="20" r="2.5" fill="currentColor" />
        </g>
      ) : index === 3 ? (
        <g stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round">
          <path d="M6 42h51M9 42V24h11v18M23 42V13h14v29M27 13V7h6v6m-3-6V3M40 42V26l10-5v21m3 0V32h5v10" />
          <path d="M12 28h4m-4 4h4m-4 4h4m10-18h8m-8 5h8m-8 5h8m-8 5h8m-8 5h8m9-8 5-3m-5 7 5-3m-5 7 5-3" />
        </g>
      ) : (
        <g stroke="currentColor" strokeWidth="1.55">
          <circle cx="31" cy="22" r="16" />
          <ellipse cx="31" cy="22" rx="8" ry="16" />
          <path d="M15 22h32M19 12q12 7 24 0M19 32q12-7 24 0m-34 5q14 6 43-24M8 8v8m-4-4h8m43 19v8m-4-4h8" />
          <circle cx="48" cy="13" r="3" fill="currentColor" />
        </g>
      )}
    </svg>
  );
}

export function NightNote({
  index,
  mini = false,
}: {
  index: number;
  mini?: boolean;
}) {
  const item = themes[index] ?? themes[0];
  return (
    <span
      className="nightNote"
      aria-hidden="true"
      data-mini={mini || undefined}
      data-denomination={walletOrder[index] ?? walletOrder[0]}
      style={
        {
          "--note-paper": item.paper,
          "--note-ink": item.ink,
          "--note-edge": item.edge,
        } as CSSProperties
      }
    >
      <span className="nightNoteBorder">
        <Motif index={index} />
        <small>
          05<span>·</span>
          {item.code}
        </small>
      </span>
    </span>
  );
}
export function NightNoteStacks({
  counts,
  expanded = false,
}: {
  counts: readonly number[];
  expanded?: boolean;
}) {
  return (
    <span className="nightNoteStacks" data-expanded={expanded}>
      {walletOrder.map((value, index) => {
        const n = counts[index] ?? 0,
          look = themes[index];
        return (
          <span
            className="nightNoteWell"
            key={value}
            data-denomination={value}
            data-count={n}
            style={
              {
                "--note-paper": look.paper,
                "--note-ink": look.ink,
                "--note-edge": look.edge,
                "--note-height": Math.min(11, n) * 1.08 + "px",
              } as CSSProperties
            }
          >
            <span className="nightNotePile">
              {n > 0 ? (
                <NightNote index={index} />
              ) : (
                <span className="nightNoteEmpty">
                  <Motif index={index} />
                  <i aria-hidden="true">—</i>
                </span>
              )}
            </span>
            <span className="nightNoteCount">
              <b>{won(value)}</b> <span>{number.format(n)}장</span>
            </span>
            {expanded && (
              <span className="nightNoteSubtotal">
                <span>{look.name}</span>
                <strong>{won(value * n)}</strong>
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}
