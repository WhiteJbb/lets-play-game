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
  yutRoutes,
} from "../shared/classics.ts";
import { Card } from "./cards-art.tsx";
import type { ActiveCue } from "./cues.ts";
import { MotionCard, MovingPiece } from "./table-motion.tsx";
import "./classic-boards.css";
import "./physical-boards.css";
import "./handcrafted-tables.css";

type Props = {
  s: Snapshot;
  t: Table;
  locked: boolean;
  move: (key: string) => void;
  cue?: ActiveCue;
  capture: (node: HTMLElement) => void;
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
function BoardPiece({ chess, p }: { chess: boolean; p: string }) {
  return (
    <span
      aria-hidden="true"
      data-piece={p.toLowerCase()}
      className={`man ${p === p.toUpperCase() ? "lightArmy" : "darkArmy"}`}
    >
      {chess ? <Figure p={p} /> : <b>{janggiPieces[p]}</b>}
    </span>
  );
}
function Lines({
  facing,
  reversed,
}: {
  facing?: [number, number];
  reversed: boolean;
}) {
  const rank = (i: number) => 5 + Math.floor((reversed ? 89 - i : i) / 9) * 10;
  const file = (i: number) => 5 + ((reversed ? 89 - i : i) % 9) * 10;
  return (
    <svg className="janggiLines" viewBox="0 0 90 100" aria-hidden="true">
      <path className="palaceWash" d="M35 5h20v20H35ZM35 75h20v20H35Z" />
      <path className="boardFold" d="M5 50H85" />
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
      {facing && (
        <path
          className="facingKings"
          d={`M${file(facing[0])} ${rank(facing[0])}V${rank(facing[1])}`}
        />
      )}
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

function DuelSeal({ chess, dark = false }: { chess: boolean; dark?: boolean }) {
  return (
    <span aria-hidden="true" className={`duelSeal ${dark ? "reverse" : ""}`}>
      {chess ? <Figure p="k" /> : dark ? "漢" : "楚"}
    </span>
  );
}

function DuelBoard({ s, t, locked, move, cue }: Props) {
  const [picked, pick] = useState<number>();
  const [promotion, promote] = useState<Move[]>([]);
  const chess = s.game === "chess",
    cols = chess ? 8 : 9;
  const { pieces, last, check, facing, captures, ply, resting } = t.duel!;
  const actions = t.moves.filter((m) => m.key.startsWith("put:"));
  const current = actions.filter((m) => from(m) === picked);
  const title = (p: string) =>
    p
      ? chess
        ? (p === p.toUpperCase() ? "백 " : "흑 ") + chessPieces[p.toLowerCase()]
        : (p === p.toUpperCase() ? "초 " : "한 ") +
          (p === "s" ? "병" : pieceName[p.toLowerCase()])
      : "";
  const coords = last?.map((i) => square(i, cols));
  const danger =
    !t.result && check !== undefined
      ? chess
        ? "체크"
        : "장군"
      : !t.result && facing
        ? "빅장"
        : undefined;
  const sides = chess ? ["백", "흑"] : ["초", "한"];
  const takenBy = chess
    ? ["백이 잡은 기물", "흑이 잡은 기물"]
    : ["초가 잡은 기물", "한이 잡은 기물"];
  function commit(key: string) {
    promote([]);
    pick(undefined);
    move(key);
  }
  return (
    <div className={"duelFrame " + (chess ? "chessFrame" : "janggiFrame")}>
      <div className="duelTaken" aria-label="잡은 기물">
        {[1 - s.me, s.me].map((side) => (
          <div
            className="takenWell"
            key={side}
            data-self={side === s.me}
            aria-label={takenBy[side]}
          >
            <div className="takenCaption">
              <DuelSeal chess={chess} dark={side === 1} />
              <strong>{takenBy[side]}</strong>
              <span>{captures[side].length}</span>
            </div>
            {captures[side].length > 0 && (
              <ul>
                {captures[side].map((p, i) => (
                  <li key={i} aria-label={title(p)}>
                    <BoardPiece chess={chess} p={p} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      {danger && (
        <div className="duelPlate">
          <DuelSeal chess={chess} dark={t.turn === 1} />
          <div>
            <small>
              {danger === "빅장"
                ? "두 궁이 마주 봐요"
                : `${sides[t.turn]}의 ${chess ? "킹" : "궁"}이 위협받고 있어요`}
            </small>
            <strong>
              {s.me !== t.turn
                ? `${s.players[t.turn].name} 님이 응수할 차례예요`
                : danger === "빅장"
                  ? "궁을 피하거나 빅장을 받으세요"
                  : "위협을 막는 수를 두세요"}
            </strong>
          </div>
          <span className="duelWarning">{danger}</span>
        </div>
      )}
      <div className="woodRim">
        {chess && (
          <div aria-hidden="true" className="chessBorder">
            <b />
            <i />
            <b />
            <i />
          </div>
        )}
        <div
          className="duelGrid"
          role="group"
          aria-label={chess ? "체스판" : "장기판"}
        >
          {!chess && <Lines facing={facing} reversed={s.me === 1} />}
          {pieces.map((_, index) => {
            const i = s.me ? pieces.length - index - 1 : index;
            const p = pieces[i],
              coord = square(i, cols);
            const options = current.filter((m) => dest(m) === i);
            const canPick = actions.some((m) => from(m) === i);
            const chosen = picked === i;
            const take =
              options.length > 0 &&
              (!!p ||
                (chess &&
                  picked !== undefined &&
                  pieces[picked].toLowerCase() === "p" &&
                  picked % cols !== i % cols));
            const classes = [
              "duelCell",
              (i + Math.floor(i / cols)) % 2 ? "cedar" : "maple",
              last?.includes(i) ? "trail" : "",
              check === i ? "danger" : "",
              chosen ? "selected" : "",
              options.length ? "target" : "",
              p ? "occupied" : "",
              take ? "take" : "",
            ];
            return (
              <button
                key={i}
                type="button"
                data-square={coord}
                data-motion-square={"duel" + i}
                className={classes.join(" ")}
                data-step={
                  last?.[1] === i
                    ? "arrival"
                    : last?.[0] === i
                      ? "origin"
                      : undefined
                }
                disabled={locked || (!canPick && !options.length)}
                aria-label={[
                  coord,
                  title(p),
                  take ? "잡을 수 있는 칸" : options.length ? "이동 가능" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-pressed={chosen}
                onClick={() => {
                  if (options.length === 1) commit(options[0].key);
                  else if (options.length > 1)
                    promote(
                      [...options].sort(
                        (a, b) =>
                          "qrbn".indexOf(a.key.at(-1)!) -
                          "qrbn".indexOf(b.key.at(-1)!),
                      ),
                    );
                  else {
                    pick(chosen ? undefined : i);
                    promote([]);
                  }
                }}
              >
                {p && (
                  <MovingPiece
                    kind={
                      cue?.kind === "place" && last?.[1] === i
                        ? "pawn"
                        : undefined
                    }
                    from={last ? "duel" + last[0] : undefined}
                    to={"duel" + i}
                  >
                    <BoardPiece chess={chess} p={p} />
                  </MovingPiece>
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
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  promote([]);
                  e.currentTarget.parentElement
                    ?.querySelector<HTMLButtonElement>("[aria-pressed='true']")
                    ?.focus();
                }
              }}
            >
              <strong>폰을 어떤 기물로 바꿀까요?</strong>
              <div className="promotionPieces">
                {promotion.map((m, i) => {
                  const piece = m.key.split(":")[3];
                  return (
                    <button
                      className="gold"
                      key={piece}
                      autoFocus={i === 0}
                      disabled={locked}
                      onClick={() => commit(m.key)}
                    >
                      <BoardPiece
                        chess
                        p={s.me ? piece : piece.toUpperCase()}
                      />
                      {chessPieces[piece]}
                    </button>
                  );
                })}
              </div>
              <button
                className="light"
                onClick={(e) => {
                  e.currentTarget
                    .closest(".duelGrid")
                    ?.querySelector<HTMLButtonElement>("[aria-pressed='true']")
                    ?.focus();
                  promote([]);
                }}
              >
                취소
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="duelNotation">
        <DuelSeal chess={chess} dark={s.me === 1} />
        <div>
          <small>{ply ? `${ply}번째 수` : "첫 수"}</small>
          <strong>
            {resting
              ? "한 수 쉼"
              : (coords?.join(" → ") ?? "아직 두지 않았어요")}
          </strong>
        </div>
        {!!actions.length && (
          <p className="positionHelp">
            {picked === undefined
              ? "움직일 기물을 고르세요"
              : `${title(pieces[picked])} · 갈 수 있는 곳 ${new Set(current.map(dest)).size}칸`}
          </p>
        )}
      </div>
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
function YutBoard({ s, t, locked, move, cue }: Props) {
  const { positions, sticks, bank, last } = t.yut!;
  const [value, select] = useState(bank[0]);
  const [origin, pick] = useState<number>();
  const moves = t.moves.filter(
    (m) => m.key.startsWith("put:") && dest(m) === value,
  );
  const selected = moves.filter((m) => from(m) === origin);
  const routePoint = (n: number) =>
    n === 0 ? [91, 96] : n === YUT_DONE ? [96, 91] : points[n - 1];
  const paths =
    origin === undefined
      ? []
      : yutRoutes(origin, value).filter((path) =>
          selected.some((m) => Number(m.key.split(":")[3]) === path.at(-1)),
        );
  const reserve = positions[s.me % 2].filter((x) => !x).length;
  const roll = t.moves.find((m) => m.key === "roll");
  const at = (i: number) =>
    selected.find((m) => Number(m.key.split(":")[3]) === i);
  const score = sticks.reduce((a, b) => a + b, 0) || 5;
  const ordered = [s.me % 2, 1 - (s.me % 2)];
  const status = t.result
    ? "한 판 끝"
    : roll
      ? bank.length
        ? "한 번 더 던지세요"
        : "윷을 던지세요"
      : `${s.players[t.turn].name} 님 차례예요`;
  return (
    <div
      className="yutArea"
      data-phase={roll ? "cast" : moves.length ? "walk" : "wait"}
    >
      <div className="yutCourseHead">
        <div>
          <span>윷</span>
          <div>
            <small>윷놀이</small>
            <strong>{team(t.turn)} 차례</strong>
          </div>
        </div>
        <p>
          {moves.length
            ? origin === undefined
              ? "움직일 말을 고르세요"
              : "갈 곳을 누르세요"
            : status}
        </p>
      </div>
      <div className="yutBoard" role="group" aria-label="윷판">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <rect
            className="yutPaper"
            x="4"
            y="4"
            width="92"
            height="92"
            rx="1.2"
          />
          <path className="yutInlay" d="M6 6h88v88H6ZM8 8h84v84H8Z" />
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
          <g className="yutWind">
            <path d="M48 19c-8-2-10 2-9 4 1 3 9 2 15 2 7 0 8 5 2 7" />
            <path d="M48 70c8-2 15 2 11 5-2 2-10 1-14 2-5 2-4 5 1 6" />
            <path d="M22 48c1-5 9-5 11-2 3 4-2 7-5 4M78 52c-1 5-9 5-11 2-3-4 2-7 5-4" />
          </g>
          <path
            d="M88 81l2 -3 2 3 M83 8l-3 2 3 2 M8 17l2 3 2 -3 M17 88l3 2 -3 2"
            stroke="#68441f"
            strokeWidth=".9"
            fill="none"
          />
          {paths.map((path) => (
            <polyline
              key={path.join("-")}
              className="yutRouteInk"
              points={path.map((n) => routePoint(n).join(",")).join(" ")}
            />
          ))}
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
              data-motion-square={"yut" + n}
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
                <MovingPiece
                  kind={cue?.yutTo === n ? "pawn" : undefined}
                  from={cue?.yutFrom ? "yut" + cue.yutFrom : "yutHome" + owner}
                  to={"yut" + n}
                >
                  <b
                    className={owner ? "redPawn" : "bluePawn"}
                    data-stack={(count ?? 0) > 1}
                  >
                    {owner ? "홍" : "청"}
                    {(count ?? 0) > 1 && <sup>{count}</sup>}
                  </b>
                </MovingPiece>
              ) : (
                <i />
              )}
            </button>
          );
        })}
      </div>
      <section className="throwPanel" aria-label="윷가락과 이동">
        <div className="throwStation">
          <small>{sticks.length ? "나온 윷" : "윷가락"}</small>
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
              ? yutLabels[score] + " · " + score + "칸"
              : "아직 안 던졌어요"}
          </strong>
        </div>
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
                {yutLabels[v]} {v}칸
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
                <p>새 말을 꺼내거나 판 위의 말을 고르세요</p>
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
                        ? "완주하기"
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
      <div className="yutHome" aria-label="팀별 완주">
        {ordered.map((side) => {
          const finished = positions[side].filter(
            (at) => at === YUT_DONE,
          ).length;
          return (
            <div
              className={side ? "homeRed" : "homeBlue"}
              key={side}
              data-motion-square={"yutHome" + side}
            >
              <strong>
                {team(side)} <small>{finished}/4 완주</small>
              </strong>
              <span aria-hidden="true">
                {Array.from({ length: 4 }, (_, i) => (
                  <MovingPiece
                    key={i}
                    kind={
                      cue?.yutTo === YUT_DONE &&
                      i === finished - 1 &&
                      (cue.actor ?? 0) % 2 === side
                        ? "pawn"
                        : undefined
                    }
                    from={cue?.yutFrom ? "yut" + cue.yutFrom : "yutHome" + side}
                    to={"yutHome" + side}
                  >
                    <i className={i < finished ? "homePiece" : ""} />
                  </MovingPiece>
                ))}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
function MaidBoard({ s, t, move, locked, cue, capture }: Props) {
  const draw = t.moves.length > 0;
  const target = t.maid && s.players[t.maid.target];
  const count = t.maid?.count ?? 0;
  return (
    <section
      className="maidStage"
      aria-label="도둑잡기 뽑기대"
      data-open={draw}
    >
      {!target ? (
        <p className="maidEnd">마지막 한 장 · 조커</p>
      ) : (
        <>
          <header className="maidMarquee">
            <span className="maidCrest" aria-hidden="true">
              {[...target.name][0]}
            </span>
            <div>
              <strong>{target.name}의 손패</strong>
              <small>{count}장</small>
            </div>
          </header>
          <div className="maidPickBay" data-motion-anchor="deck">
            <div
              className="maidFan"
              role="group"
              aria-label={draw ? "뒷면 한 장 고르기" : "상대 손패 뒷면"}
            >
              {Array.from({ length: count }, (_, i) => {
                const m = draw ? t.moves[i] : undefined;
                const style = {
                  "--ordinal": i,
                  "--maid-tilt": ((i % 5) - 2) * 2.6 + "deg",
                } as CSSProperties;
                return m ? (
                  <button
                    disabled={locked}
                    key={m.key}
                    aria-label={m.label}
                    onClick={(event) => {
                      capture(event.currentTarget);
                      move(m.key);
                    }}
                  >
                    <span className="drawBack" style={style}>
                      <Card c={-1} />
                    </span>
                    <small>{String(i + 1).padStart(2, "0")}</small>
                  </button>
                ) : (
                  <span className="maidWatching" key={i} style={style}>
                    {cue?.kind === "draw" && i === count - 1 ? (
                      <MotionCard value={-1} kind="draw" />
                    ) : (
                      <Card c={-1} />
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

export default function ClassicBoards(props: Props) {
  if (props.t.duel) return <DuelBoard {...props} />;
  if (props.t.yut) return <YutBoard {...props} />;
  return <MaidBoard {...props} />;
}
