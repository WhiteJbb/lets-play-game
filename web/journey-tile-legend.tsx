import { useState, type CSSProperties } from "react";
import { JOURNEY_CELLS, type JourneyCell } from "../shared/journey-city.ts";
import {
  JOURNEY_SIGNS,
  JOURNEY_SIGN_CELLS,
  JOURNEY_SIGN_TIMING,
  journeySignKind,
  type JourneySignKind,
} from "./journey-tile-signs.ts";
import "./journey-tile-legend.css";

const groups = ["pass", "land", "stop", "start"] as const;
const tint = (kind: JourneySignKind) =>
  ({
    "--sign-bg": JOURNEY_SIGNS[kind].enamel,
    "--sign-ink": JOURNEY_SIGNS[kind].ink,
  }) as CSSProperties;
function Glyph({ kind }: { kind: JourneySignKind }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {JOURNEY_SIGNS[kind].strokes.map((line, i) => (
        <polyline key={i} points={line.join(" ")} />
      ))}
    </svg>
  );
}
const tileName = (cell: JourneyCell, kind: JourneySignKind) =>
  kind === "stop" || kind === "salary" || kind === "spouse" || kind === "start"
    ? cell.label
    : JOURNEY_SIGNS[kind].label;

export function JourneyTileLegend({
  id,
  mine,
  inspect,
  onClear,
}: {
  id?: string;
  mine?: string;
  inspect?: string;
  onClear?(): void;
}) {
  const [open, setOpen] = useState(false);
  const current = JOURNEY_CELLS[inspect ?? id ?? ""];
  const actual = current && journeySignKind(current);
  const showCurrent = current && actual;
  const self = mine ? JOURNEY_CELLS[mine] : undefined;
  return (
    <aside
      className="journeySignLegend"
      aria-label="도로 칸 안내"
      data-open={open}
    >
      {inspect && showCurrent && (
        <p className="journeySignReadout" style={tint(actual)}>
          <Glyph kind={actual} />
          <span>
            <b>{tileName(current, actual)}</b> ·{" "}
            {JOURNEY_SIGN_TIMING[JOURNEY_SIGNS[actual].timing]}
            <small>{JOURNEY_SIGNS[actual].text}</small>
          </span>
          {onClear && (
            <button
              type="button"
              aria-label="선택한 칸 설명 닫기"
              onClick={onClear}
            >
              ×
            </button>
          )}
        </p>
      )}
      <div className="journeySignDock">
        <button
          type="button"
          className="journeySignLegendToggle"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          도로 칸 범례 <span aria-hidden="true">{open ? "−" : "+"}</span>
        </button>
        {!open && !inspect && showCurrent && (
          <span className="journeySignCurrent" style={tint(actual)}>
            <Glyph kind={actual} />
            <span>
              {tileName(current, actual)} ·{" "}
              {JOURNEY_SIGN_TIMING[JOURNEY_SIGNS[actual].timing]}
            </span>
          </span>
        )}
      </div>
      {open && (
        <div className="journeySignKey">
          {self && (
            <p>
              내 위치 <b>{self.label}</b>
            </p>
          )}
          {groups.map((timing) => (
            <section key={timing}>
              <h3>{JOURNEY_SIGN_TIMING[timing]}</h3>
              <ul>
                {(Object.keys(JOURNEY_SIGNS) as JourneySignKind[])
                  .filter((kind) => JOURNEY_SIGNS[kind].timing === timing)
                  .map((kind) => (
                    <li key={kind}>
                      <span style={tint(kind)}>
                        <Glyph kind={kind} />
                      </span>
                      <div>
                        <b>{JOURNEY_SIGNS[kind].label}</b>
                        <small>{JOURNEY_SIGNS[kind].text}</small>
                      </div>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
          <p>표지 없는 칸은 일반 도로예요.</p>
        </div>
      )}
    </aside>
  );
}

export function JourneyTilePins({
  pin,
  onHover,
  onInspect,
}: {
  pin(key: string): (element: HTMLElement | null) => void;
  onHover(id?: string): void;
  onInspect(id: string): void;
}) {
  return (
    <>
      {JOURNEY_SIGN_CELLS.map(({ cell, kind }) => (
        <button
          type="button"
          className="journeyTilePin"
          key={cell.id}
          ref={pin("tile:" + cell.id)}
          data-visible="false"
          data-kind={kind}
          style={tint(kind)}
          aria-label={
            tileName(cell, kind) +
            " · " +
            JOURNEY_SIGN_TIMING[JOURNEY_SIGNS[kind].timing] +
            ". " +
            JOURNEY_SIGNS[kind].text
          }
          onFocus={() => onHover(cell.id)}
          onBlur={() => onHover()}
          onPointerEnter={() => onHover(cell.id)}
          onPointerLeave={() => onHover()}
          onClick={() => onInspect(cell.id)}
        >
          <Glyph kind={kind} />
          <span>{tileName(cell, kind)}</span>
        </button>
      ))}
    </>
  );
}
