import { ChessMatchControls, ChessTime } from "./chess-controls.tsx";
import { useEffect, useRef, useState } from "react";
import { Flag } from "lucide-react";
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
  yutValue,
  yutDistance,
  yutRoutes,
} from "../shared/classics.ts";
import { Card } from "./cards-art.tsx";
import { SeatAvatar } from "./seat-avatar.tsx";
import type { ActiveCue } from "./cues.ts";
import { MovingPiece } from "./table-motion.tsx";
import { YutThrow } from "./yut-throw.tsx";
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
function Figure({ p }: { p: string }) {
  return (
    <span
      aria-hidden="true"
      className="chessPhoto"
      data-figure={p.toLowerCase()}
    />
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
            {chess && t.chessControl && (
              <ChessTime control={t.chessControl} side={side} />
            )}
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
        {chess && (
          <ChessMatchControls s={s} t={t} locked={locked} move={move} />
        )}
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
  const area = useRef<HTMLDivElement>(null);
  const [choice, choose] = useState<{
    rev: number;
    value: number;
    origin?: number;
  }>();
  // Preserve the 3D tray across consecutive snapshots; only local move
  // selections reset on a new authoritative revision.
  const active = choice?.rev === s.rev ? choice : undefined;
  const value = active?.value ?? bank[0];
  const origin = active?.origin;
  function pick(origin?: number, keyboard = false) {
    choose({ rev: s.rev, value, origin });
    if (!keyboard || origin === undefined) return;
    requestAnimationFrame(() => {
      area.current
        ?.querySelector<HTMLButtonElement>(
          ".yutNode[data-landing]:not(:disabled), .yutFinish:not(:disabled)",
        )
        ?.focus({ preventScroll: true });
    });
  }
  const select = (value: number) => choose({ rev: s.rev, value, origin });
  const moves = t.moves.filter(
    (m) => m.key.startsWith("put:") && dest(m) === value,
  );
  const selected = moves.filter((m) => from(m) === origin);
  const routePoint = (n: number) =>
    n === 0 ? [91, 96] : n === YUT_DONE ? [90, 100] : points[n - 1];
  const paths =
    origin === undefined
      ? []
      : (value === -1
          ? selected.map((m) => [origin, Number(m.key.split(":")[3])])
          : yutRoutes(origin, value)
        ).filter((path) =>
          selected.some((m) => Number(m.key.split(":")[3]) === path.at(-1)),
        );
  const reserve = positions[s.me % 2].filter((x) => !x).length;
  const roll = t.moves.find((m) => m.key === "roll");
  const skip = t.moves.find((m) => m.key === "skip-back");
  const at = (i: number) =>
    selected.find((m) => Number(m.key.split(":")[3]) === i);
  const finish = at(YUT_DONE);
  const completed =
    origin === undefined
      ? 0
      : positions[s.me % 2].filter((n) => n === origin).length;
  const stepLabel = value ? yutLabels[value] + " · " + yutDistance(value) : "";
  const finishLabel = finish
    ? `도착 칸 · ${stepLabel} 사용해 말 ${completed}개 완주`
    : "도착 칸";
  const score = yutValue(sticks);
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
      ref={area}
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
              ? `${stepLabel} · 움직일 말을 고르세요`
              : finish
                ? "도착 칸을 누르면 완주해요"
                : "표시된 칸을 고르세요"
            : status}
        </p>
      </div>
      <div className="yutCourse">
        <div className="yutBoard" role="group" aria-label="윷판">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <path className="yutTrackOuter" d="M10 10H90V90H10Z" />
            <path className="yutTrackInner" d="M10 10L90 90M90 10L10 90" />
            <path
              className="yutDirection"
              d="M90 78V75m-1.5 1.5L90 75l1.5 1.5"
            />
            {paths.map((path) => (
              <polyline
                key={path.join("-")}
                className="yutRouteInk"
                points={path.map((n) => routePoint(n).join(",")).join(" ")}
              />
            ))}
            <text className="yutGate" x="88" y="96.5" textAnchor="end">
              출구
            </text>
          </svg>
          {points.map(([x, y], j) => {
            const n = j + 1;
            const stacks = positions
              .map((p, owner) => ({
                owner,
                count: p.filter((v) => v === n).length,
              }))
              .filter(({ count }) => count > 0);
            const can = moves.some((m) => from(m) === n);
            const target = at(n);
            const label = [
              spaceName(n),
              ...stacks.map(
                ({ owner, count }) => team(owner) + " 말 " + count + "개",
              ),
            ].join(" · ");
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
                aria-pressed={can ? origin === n : undefined}
                data-stack-sides={stacks.length}
                data-ready={can || undefined}
                data-landing={!!target || undefined}
                aria-label={target ? target.label + " · " + label : label}
                disabled={locked || (!can && !target)}
                onClick={(event) =>
                  target
                    ? move(target.key)
                    : pick(n === origin ? undefined : n, event.detail === 0)
                }
              >
                {stacks.length ? (
                  stacks.map(({ owner, count }) => (
                    <MovingPiece
                      key={owner}
                      kind={
                        cue?.yutTo === n && (cue.actor ?? t.turn) % 2 === owner
                          ? "pawn"
                          : undefined
                      }
                      from={
                        cue?.yutFrom ? "yut" + cue.yutFrom : "yutHome" + owner
                      }
                      to={"yut" + n}
                    >
                      <span
                        className="yutToken"
                        data-side={owner}
                        data-layers={count}
                        aria-hidden="true"
                      >
                        {Array.from({ length: count - 1 }, (_, index) => (
                          <span
                            className="yutStackLayer"
                            key={index}
                            style={
                              { "--layer": count - 1 - index } as CSSProperties
                            }
                          />
                        ))}
                        <b
                          className={owner ? "redPawn" : "bluePawn"}
                          data-owner={owner}
                          data-stack={count > 1}
                        >
                          <span className="yutTeamMark">
                            {owner ? "홍" : "청"}
                          </span>
                          {count > 1 && (
                            <span className="yutStackCount">{count}</span>
                          )}
                        </b>
                      </span>
                    </MovingPiece>
                  ))
                ) : (
                  <i />
                )}
              </button>
            );
          })}
        </div>
        <div className="yutGateRail">
          <button
            type="button"
            className="yutFinish"
            data-yut-finish=""
            disabled={locked || !finish}
            aria-label={finishLabel}
            onClick={() => finish && move(finish.key)}
          >
            <Flag size={17} aria-hidden="true" />
            <span>도착 칸</span>
            {finish && <strong>말 {completed}개 완주</strong>}
          </button>
        </div>
      </div>
      <section
        className="throwPanel"
        data-station={roll ? "roll" : "move"}
        aria-label="윷가락과 이동"
      >
        <div className="earned" role="group" aria-label="사용할 결과">
          {bank.length > 1 &&
            [...new Set(bank)].map((v) => (
              <button
                key={v}
                disabled={!!roll || locked}
                aria-pressed={v === value}
                onClick={() => {
                  select(v);
                }}
              >
                {yutLabels[v]} {yutDistance(v)}
                {bank.filter((s) => s === v).length > 1
                  ? " ×" + bank.filter((s) => s === v).length
                  : ""}
              </button>
            ))}
        </div>
        {!roll && !!moves.length && (
          <>
            {!!reserve && value !== -1 && (
              <button
                className="light"
                aria-pressed={origin === 0}
                disabled={locked}
                onClick={(event) =>
                  pick(origin === 0 ? undefined : 0, event.detail === 0)
                }
              >
                새 말 꺼내기 · {reserve}개
              </button>
            )}
            {origin === undefined ? (
              <p>
                {reserve
                  ? "새 말이나 테두리 표시가 있는 말을 고르세요."
                  : "테두리 표시가 있는 말을 고르세요."}
              </p>
            ) : (
              <div className="yutChoices">
                {selected
                  .filter((m) => Number(m.key.split(":")[3]) !== YUT_DONE)
                  .map((m) => (
                    <button
                      key={m.key}
                      className="gold"
                      disabled={locked}
                      onClick={() => move(m.key)}
                    >
                      {yutLabels[value]} ·{" "}
                      {selected.length > 1
                        ? Number(m.key.split(":")[3]) > 20
                          ? "지름길"
                          : "바깥길"
                        : "이동"}{" "}
                      · {yutDistance(value)}
                    </button>
                  ))}
              </div>
            )}
          </>
        )}
        {skip && value === -1 && (
          <button
            className="light"
            disabled={locked}
            onClick={() => move(skip.key)}
          >
            {skip.label}
          </button>
        )}
        <div className="throwStation">
          <small>던지기 판</small>
          <YutThrow
            sticks={sticks}
            roll={cue?.kind === "roll" ? cue.id : undefined}
            onThrow={roll ? () => move(roll.key) : undefined}
            revision={s.rev}
            locked={locked}
          />
          <strong>
            {sticks.length
              ? yutLabels[score] + " · " + yutDistance(score)
              : "아직 안 던졌어요"}
          </strong>
        </div>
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
function MaidPile({ s, t }: Pick<Props, "s" | "t">) {
  const events = t.maid?.discards ?? [];
  const seen = useRef(events.at(-1)?.seq ?? 0);
  const [flights, setFlights] = useState<typeof events>([]);
  const pile = useRef<HTMLDivElement>(null);
  const [origins, setOrigins] = useState<
    Record<number, { x: number; y: number }>
  >({});
  useEffect(() => {
    const fresh = events.filter((e) => e.seq > seen.current);
    if (!fresh.length) return;
    seen.current = fresh.at(-1)!.seq;
    const center = pile.current?.getBoundingClientRect();
    const room = pile.current?.closest(".play");
    const coords: Record<number, { x: number; y: number }> = {};
    for (const e of fresh) {
      const source =
        e.actor === s.me
          ? room?.querySelector(".maidOwnHand")
          : room?.querySelector(`[data-motion-seat="${e.actor}"]`);
      const box = source?.getBoundingClientRect();
      const angle =
        (((e.actor - s.me + s.players.length) % s.players.length) /
          s.players.length) *
          Math.PI *
          2 +
        Math.PI / 2;
      coords[e.seq] =
        center && box
          ? {
              x: box.x + box.width / 2 - center.x - center.width / 2,
              y: box.y + box.height / 2 - center.y - center.height / 2,
            }
          : { x: Math.cos(angle) * 220, y: Math.sin(angle) * 130 };
    }
    setOrigins((old) => ({ ...old, ...coords }));
    setFlights((old) => [...old, ...fresh]);
  }, [events, s.me, s.players.length]);
  // A reconnect mounts with the current sequence baseline, never replaying old pairs.
  const last = events.at(-1);
  return (
    <div
      className="maidPublicPile"
      ref={pile}
      aria-label="모두의 버린 카드"
      data-discard-count={events.length * 2}
    >
      <div className="maidPileCards" aria-hidden="true">
        {events.slice(-4).map((e, i) => (
          <span
            key={e.seq}
            className="maidPilePair"
            style={{ "--pile-layer": i } as CSSProperties}
          >
            {e.cards.map((c) => (
              <Card key={c} c={c} />
            ))}
          </span>
        ))}
        {!last && (
          <span className="maidPileEmpty">
            PAIR
            <br />
            PILE
          </span>
        )}
        {flights.map((e) => (
          <span
            className="maidPairFlight"
            key={e.seq}
            data-discard-seq={e.seq}
            data-discard-actor={e.actor}
            onAnimationEnd={() =>
              setFlights((old) => old.filter((f) => f.seq !== e.seq))
            }
            style={
              {
                "--from-x": (origins[e.seq]?.x ?? 0) + "px",
                "--from-y": (origins[e.seq]?.y ?? 0) + "px",
              } as CSSProperties
            }
          >
            {e.cards.map((c) => (
              <Card key={c} c={c} />
            ))}
          </span>
        ))}
      </div>
      <p role="status">
        {last
          ? `${s.players[last.actor]?.name} · 한 쌍을 버렸어요`
          : "버린 짝이 이곳에 쌓여요"}
        <small>
          {events.length}쌍 · {events.length * 2}장 공개
        </small>
      </p>
    </div>
  );
}
function MaidBoard({ s, t, move, locked, capture }: Props) {
  const preparing = t.maid?.phase === "prepare";
  const discarding = t.maid?.phase === "discard";
  const draw = t.maid?.phase === "draw" && t.moves.length > 0;
  const target = t.maid && s.players[t.maid.target];
  const count = t.maid?.count ?? 0;
  return (
    <section
      className="maidStage"
      aria-label="도둑잡기 뽑기대"
      data-open={draw}
      data-preparing={preparing}
    >
      <MaidPile key={s.boardVersion + ":" + s.me} s={s} t={t} />
      {preparing ? (
        <div className="maidPreparation">
          <div className="maidReadySeats">
            {s.players.map((p, i) => (
              <span key={i} data-ready={t.maid?.ready[i]}>
                {p.name} · {t.stats[i].hidden}장 ·{" "}
                {t.maid?.ready[i] ? "준비 완료" : "정리 중"}
              </span>
            ))}
          </div>
          <small>모두 준비되면 차례대로 서로의 패에서 한 장씩 뽑아요.</small>
        </div>
      ) : discarding ? (
        <div className="maidPendingTurn">
          <strong>{s.players[t.turn]?.name}님이 짝을 버리는 중</strong>
          <small>
            {s.me === t.turn
              ? "내 패에서 두 장을 골라 트레이에 올려 주세요."
              : "짝을 버리면 다음 차례가 시작돼요."}
          </small>
        </div>
      ) : !target || t.result ? (
        <p className="maidEnd">마지막 한 장 · 조커</p>
      ) : (
        <>
          <header className="maidMarquee">
            <SeatAvatar avatar={target.avatar} className="maidCrest" />
            <div>
              <small>
                {draw
                  ? "여기서 한 장 뽑아요"
                  : t.maid?.target === s.me
                    ? "지금 내 패에서 뽑는 중"
                    : "지금 뽑는 패"}
              </small>
              <strong>{target.name}님의 패</strong>
            </div>
            <span className="maidCount">{count}장</span>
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
                    data-draw-position={i + 1}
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
                  <span
                    className="maidWatching"
                    key={i}
                    style={style}
                    data-draw-position={i + 1}
                  >
                    <Card c={-1} />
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
