import { useState } from "react";
import type { CSSProperties } from "react";
import type { Move, Snapshot, Table } from "../shared/games.ts";
import {
  chessPieces,
  janggiPieces,
  pieceName,
  square,
  spaceName,
  team,
  YUT_DONE,
  yutLabels,
} from "../shared/classics.ts";
import { Card } from "./cards-art.tsx";
import "./classic-boards.css";

type Props = {
  s: Snapshot;
  t: Table;
  locked: boolean;
  move: (key: string) => void;
};
const figures: Record<string, string> = {
  p: "M17 35Q21 31 21 25Q16 23 16 17A8 8 0 1 1 32 17Q32 23 27 25Q27 31 31 35Z",
  b: "M14 35Q20 31 19 27Q5 18 24 6Q43 18 29 27Q28 31 34 35Z M19 27H29 M19 11L25 18",
  n: "M12 35Q12 25 24 19L20 16L13 23L7 21L8 16L17 8L18 4L24 8L30 6Q41 11 36 35Z M21 12H22 M29 10Q34 18 30 26",
  r: "M12 35L16 30V18L11 15V6H17V11H21V6H27V11H31V6H37V15L32 18V30L36 35Z M16 18H32 M16 30H32",
  q: "M14 35L15 28L7 11L18 20L16 7L24 18L32 7L30 20L41 11L33 28L34 35Z M15 28H33",
  k: "M24 3V15M19 8H29 M14 35L15 29Q1 10 17 13L24 18L31 13Q47 10 33 29L34 35Z M15 29H33 M24 18V28",
};
function Figure({ p }: { p: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 48"
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={figures[p.toLowerCase()]} />
      <path d="M12 35H36L39 42H9Z" />
      {p.toLowerCase() === "q" &&
        [
          [7, 11],
          [16, 7],
          [32, 7],
          [41, 11],
        ].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2" />)}
    </svg>
  );
}
function Lines() {
  return (
    <svg className="janggiLines" viewBox="0 0 90 100" aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => (
        <path
          key={i}
          d={
            "M5 " +
            (5 + i * 10) +
            "h80" +
            (i < 9 ? "M" + (5 + i * 10) + " 5v90" : "")
          }
        />
      ))}
      <path d="M35 5l20 20m-20 0L55 5M35 75l20 20m-20 0L55 75" />
      {[
        [1, 2],
        [7, 2],
        [1, 7],
        [7, 7],
        [2, 3],
        [4, 3],
        [6, 3],
        [2, 6],
        [4, 6],
        [6, 6],
      ].map(([x, y]) => (
        <path
          key={x + ":" + y}
          transform={`translate(${5 + x * 10} ${5 + y * 10})`}
          d="M-1 -3v2h-2M1 -3v2h2M-1 3V1h-2M1 3V1h2"
        />
      ))}
    </svg>
  );
}
const from = (m: Move) => Number(m.key.split(":")[1]);
const dest = (m: Move) => Number(m.key.split(":")[2]);

function DuelBoard({ s, t, locked, move }: Props) {
  const [picked, pick] = useState<number>();
  const [promotion, promote] = useState<Move[]>([]);
  const chess = s.game === "chess",
    cols = chess ? 8 : 9;
  const { pieces, last, check } = t.duel!;
  const actions = t.moves.filter((m) => m.key.startsWith("put:"));
  const current = actions.filter((m) => from(m) === picked);
  const title = (p: string) =>
    p
      ? chess
        ? (p === p.toUpperCase() ? "백 " : "흑 ") + chessPieces[p.toLowerCase()]
        : (p === p.toUpperCase() ? "초 " : "한 ") +
          (p === "s" ? "병" : pieceName[p.toLowerCase()])
      : "";
  return (
    <div className={"duelFrame " + (chess ? "chessFrame" : "janggiFrame")}>
      <div className="woodRim">
        <div
          className="duelGrid"
          role="group"
          aria-label={chess ? "체스판" : "장기판"}
        >
          {!chess && <Lines />}
          {pieces.map((_, index) => {
            const i = s.me ? pieces.length - index - 1 : index;
            const p = pieces[i],
              coord = square(i, cols);
            const options = current.filter((m) => dest(m) === i);
            const canPick = actions.some((m) => from(m) === i);
            const chosen = picked === i;
            const classes = [
              "duelCell",
              (i + Math.floor(i / cols)) % 2 ? "cedar" : "maple",
              last?.includes(i) ? "trail" : "",
              check === i ? "danger" : "",
              chosen ? "selected" : "",
              options.length ? "target" : "",
              p ? "occupied" : "",
            ];
            return (
              <button
                key={i}
                type="button"
                data-square={coord}
                className={classes.join(" ")}
                disabled={locked || (!canPick && !options.length)}
                aria-label={[coord, title(p), options.length ? "이동 가능" : ""]
                  .filter(Boolean)
                  .join(" ")}
                aria-pressed={chosen}
                onClick={() => {
                  if (options.length === 1) move(options[0].key);
                  else if (options.length > 1) promote(options);
                  else {
                    pick(chosen ? undefined : i);
                    promote([]);
                  }
                }}
              >
                {p && (
                  <span
                    aria-hidden="true"
                    className={
                      "man " +
                      (p === p.toUpperCase() ? "lightArmy" : "darkArmy") +
                      (last?.[1] === i ? " landed" : "")
                    }
                  >
                    {chess ? <Figure p={p} /> : <b>{janggiPieces[p]}</b>}
                  </span>
                )}
                {index % cols === 0 && (
                  <small className="rowMark">{coord.slice(1)}</small>
                )}
                {index >= pieces.length - cols && (
                  <small className="fileMark">{coord[0]}</small>
                )}
              </button>
            );
          })}
          {!!promotion.length && (
            <div
              className="promotion"
              role="group"
              aria-label="승격할 기물 선택"
            >
              <strong>어떤 기물로 승격할까요?</strong>
              {promotion.map((m) => {
                const p = m.key.split(":")[3];
                return (
                  <button
                    className="gold"
                    key={p}
                    disabled={locked}
                    onClick={() => move(m.key)}
                  >
                    {chessPieces[p]}
                  </button>
                );
              })}
              <button className="light" onClick={() => promote([])}>
                취소
              </button>
            </div>
          )}
        </div>
      </div>
      {!!actions.length && (
        <p className="positionHelp" aria-live="polite">
          {picked === undefined
            ? "내 기물을 선택하세요"
            : title(pieces[picked]) + " · 표시된 칸으로 이동"}
        </p>
      )}
    </div>
  );
}

// Position 20 is the gate, not the reserve. Inner paths cross at 23.
const points = Array.from({ length: 29 }, (_, i) => {
  const n = i + 1;
  if (n <= 5) return [90, 90 - n * 16];
  if (n <= 10) return [90 - (n - 5) * 16, 10];
  if (n <= 15) return [10, 10 + (n - 10) * 16];
  if (n <= 20) return [10 + (n - 15) * 16, 90];
  const d = ((n < 26 ? n - 20 : n < 28 ? n - 25 : n - 24) * 80) / 6;
  return [n < 26 ? 90 - d : 10 + d, 10 + d];
});
function YutBoard({ s, t, locked, move }: Props) {
  const { positions, sticks, bank, last } = t.yut!;
  const [value, select] = useState(bank[0]);
  const [origin, pick] = useState<number>();
  const moves = t.moves.filter(
    (m) => m.key.startsWith("put:") && dest(m) === value,
  );
  const selected = moves.filter((m) => from(m) === origin);
  const reserve = positions[s.me % 2].filter((x) => !x).length;
  const roll = t.moves.find((m) => m.key === "roll");
  const at = (i: number) =>
    selected.find((m) => Number(m.key.split(":")[3]) === i);
  const score = sticks.reduce((a, b) => a + b, 0) || 5;
  return (
    <div className="yutArea">
      <div className="yutBoard" role="group" aria-label="윷판">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <path
            d="M10 10H90V90H10Z M10 10L90 90M90 10L10 90"
            stroke="#906035"
            strokeWidth=".85"
            fill="none"
          />
          <g fill="none" stroke="#8d5d2a" strokeWidth=".32" opacity=".75">
            <path
              d="M8 15V8H15M85 8H92V15M8 85V92H15M85 92H92V85"
              strokeWidth=".85"
            />
            <path
              d="M14 11.6H86M14 88.4H86M11.6 14V86M88.4 14V86"
              strokeDasharray="1 1.4"
            />
            <path d="M44 50L50 44L56 50L50 56ZM43 50L50 43L57 50L50 57Z" />
            <circle cx="50" cy="50" r="31" strokeDasharray=".4 1.9" />
          </g>
          <path
            d="M88 81l2 -3 2 3 M83 8l-3 2 3 2 M8 17l2 3 2 -3 M17 88l3 2 -3 2"
            stroke="#68441f"
            strokeWidth=".9"
            fill="none"
          />
          <text
            x="80"
            y="85"
            fontSize="4"
            fontWeight="bold"
            textAnchor="middle"
            fill="#734628"
          >
            출구
          </text>
        </svg>
        {points.map(([x, y], j) => {
          const n = j + 1;
          const owner = positions.findIndex((p) => p.includes(n));
          const count = positions[owner]?.filter((v) => v === n).length;
          const can = moves.some((m) => from(m) === n);
          const target = at(n);
          const label =
            spaceName(n) +
            (count ? " · " + team(owner) + " " + count + "개" : "");
          return (
            <button
              key={n}
              style={{ left: x + "%", top: y + "%" }}
              className={[
                "yutNode",
                n === 23 || (n <= 20 && n % 5 === 0) ? "major" : "",
                can ? "ready" : "",
                target ? "aim" : "",
                last === n ? "latest" : "",
              ].join(" ")}
              aria-pressed={origin === n}
              aria-label={target ? target.label : label}
              disabled={locked || (!can && !target)}
              onClick={() =>
                target ? move(target.key) : pick(n === origin ? undefined : n)
              }
            >
              {count ? (
                <b className={owner ? "redPawn" : "bluePawn"}>
                  {owner ? "홍" : "청"}
                  {count > 1 ? count : ""}
                </b>
              ) : (
                <i />
              )}
            </button>
          );
        })}
      </div>
      <section className="throwPanel">
        <div className="throwTray" aria-hidden="true">
          {Array.from({ length: 4 }, (_, i) => (
            <i
              key={i}
              style={{ "--offset": i } as CSSProperties}
              className={sticks[i] || !sticks.length ? "flatStick" : ""}
            />
          ))}
        </div>
        <strong>
          {sticks.length
            ? "방금 " + yutLabels[score] + " · " + score + "칸"
            : "윷가락 네 개"}
        </strong>
        <div className="earned" role="group" aria-label="사용할 결과">
          {bank.length > 1 &&
            [...new Set(bank)].map((v) => (
              <button
                key={v}
                disabled={!moves.length || locked}
                aria-pressed={v === value}
                onClick={() => {
                  select(v);
                  pick(undefined);
                }}
              >
                {yutLabels[v]}
                {bank.filter((s) => s === v).length > 1
                  ? " ×" + bank.filter((s) => s === v).length
                  : ""}
              </button>
            ))}
        </div>
        {roll ? (
          <button
            className="gold"
            disabled={locked}
            onClick={() => move(roll.key)}
          >
            {roll.label}
          </button>
        ) : (
          !!moves.length && (
            <>
              {!!reserve && (
                <button
                  className="light"
                  aria-pressed={origin === 0}
                  disabled={locked}
                  onClick={() => pick(origin === 0 ? undefined : 0)}
                >
                  새 말 꺼내기 · {reserve}개
                </button>
              )}
              {origin === undefined ? (
                <p>새 말이나 판 위의 말을 골라요</p>
              ) : (
                <div className="yutChoices">
                  {selected.map((m) => (
                    <button
                      key={m.key}
                      className="gold"
                      disabled={locked}
                      onClick={() => move(m.key)}
                    >
                      {yutLabels[value]} ·{" "}
                      {Number(m.key.split(":")[3]) === YUT_DONE
                        ? "완주"
                        : selected.length > 1
                          ? Number(m.key.split(":")[3]) > 20
                            ? "지름길"
                            : "바깥길"
                          : "이동"}{" "}
                      · {value}칸
                    </button>
                  ))}
                </div>
              )}
            </>
          )
        )}
      </section>
    </div>
  );
}
export default function ClassicBoards(props: Props) {
  const { t, move, locked } = props;
  if (t.duel) return <DuelBoard {...props} />;
  if (t.yut) return <YutBoard {...props} />;
  if (!t.moves.length) return null;
  return (
    <div className="maidFan" role="group" aria-label="뒷면 한 장 고르기">
      {t.moves.map((m, i) => (
        <button
          disabled={locked}
          key={m.key}
          aria-label={m.label}
          onClick={() => move(m.key)}
        >
          <span
            className="drawBack"
            style={{ "--ordinal": i } as CSSProperties}
          >
            <Card c={-1} />
          </span>
          <small>{i + 1}</small>
        </button>
      ))}
    </div>
  );
}
