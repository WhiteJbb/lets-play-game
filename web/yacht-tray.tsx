import type { CSSProperties } from "react";
import { LockKeyhole } from "lucide-react";
import type { Table } from "../shared/games.ts";
import type { ActiveCue } from "./cues.ts";
import { DiceCourt, DiceFace } from "./dice-court.tsx";
import "./yacht-tray.css";

const offsets = [-12, 11, -5, 15, -11];

export function YachtTray({
  dice,
  table,
  cue,
  locked,
  move,
}: {
  dice: number[];
  table: Table;
  cue?: ActiveCue;
  locked: boolean;
  move: (key: string) => void;
}) {
  const hasThrow = dice.some(Boolean);
  const kept = table.kept ?? [];
  return (
    <div className="yachtTrayAssembly">
      <div className="yachtKeepPlaque">
        <span>
          <LockKeyhole size={12} aria-hidden="true" /> 킵한 주사위
        </span>
        <b aria-live="polite">{kept.length} / 5</b>
      </div>
      <DiceCourt
        className="dice yachtPlayTray"
        values={dice}
        kept={kept}
        roll={cue?.kind === "roll" ? cue.id : undefined}
        shift={cue?.kind === "keep" ? cue.id : undefined}
      >
        <div className="yachtRollWell" aria-hidden="true">
          <span className="trayPress">No. 5</span>
          {!hasThrow && <span className="trayAwait">첫 굴림 전</span>}
        </div>
        {dice.map((n, i) => {
          const parked = kept.includes(i);
          const key = "keep:" + i;
          const style = {
            "--die-col": i + 1,
            "--throw-y": offsets[i] + "px",
          } as CSSProperties;
          return (
            <div className="yachtDieCells" key={i}>
              <div
                className="yachtKeepBay"
                data-bay={i}
                data-occupied={parked}
                style={style}
                aria-hidden="true"
              >
                <span data-die-home="keep" data-die-index={i} />
                <small>{String(i + 1).padStart(2, "0")}</small>
              </div>
              <span
                className="yachtThrowHome"
                data-die-home="roll"
                data-die-index={i}
                style={style}
                aria-hidden="true"
              />
              <button
                type="button"
                className="yachtDieControl"
                data-kept={parked}
                data-die-location={parked ? "keep" : "roll"}
                style={style}
                disabled={locked || !table.moves.some((m) => m.key === key)}
                aria-label={
                  i +
                  1 +
                  "번 주사위 " +
                  (n ? n + "점" : "아직 굴리지 않음") +
                  " · " +
                  (parked ? "킵 풀기" : "킵")
                }
                aria-pressed={parked}
                onClick={() => move(key)}
              >
                <DiceFace value={n} ordinal={i} />
              </button>
            </div>
          );
        })}
      </DiceCourt>
    </div>
  );
}
