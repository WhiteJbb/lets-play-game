import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { ArrowRight, Dices, MapPin, Store } from "lucide-react";
import type { Snapshot, Table } from "../shared/games.ts";
import type { ActiveCue } from "./cues.ts";
import {
  marketTiles,
  marketDistricts,
  marketTiers,
  marketMultipliers,
  marketUpgrade,
} from "../shared/market.ts";
import "./market-board.css";
import marketScene from "./media/editions/cover-market.webp";
const positions: readonly [number, number][] = [
  [5, 5],
  [5, 4],
  [5, 3],
  [5, 2],
  [5, 1],
  [4, 1],
  [3, 1],
  [2, 1],
  [1, 1],
  [1, 2],
  [1, 3],
  [1, 4],
  [1, 5],
  [2, 5],
  [3, 5],
  [4, 5],
];
const hues = ["#ffdda1", "#96dbcb", "#f7a49a", "#aabfff", "#d6a6ef"];
const routeArrow = (i: number) =>
  i === 0
    ? 180
    : i === 4
      ? -90
      : i === 8
        ? 0
        : i === 12
          ? 90
          : i < 4
            ? 180
            : i < 8
              ? -90
              : i < 12
                ? 0
                : 90;
const parcelMarks: Record<string, string> = {
  bread: "M3 12c-3-4 1-9 6-9s9 5 6 9H3Zm4-4 2-3m1 4 2-3",
  paper: "M4 2h8l2 3v11H4Zm3 6h4m-4 3h4",
  wood: "m2 13 8-9 4 3-8 9Zm6-6 3 3",
  tea: "M3 6h10v4q0 4-5 4t-5-4Zm10 1h2q4 2-2 4M2 16h13",
  radio: "M2 7h14v8H2Zm3 2h3v4H5zm6 2h3m-3 2h3M5 7l8-5",
  photo: "M2 6h4l2-2h4l2 2h2v9H2Zm10 4a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  record: "M16 9a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM9 8v2",
  plant: "M6 11h6l-1 5H7ZM9 11V5m0 4q-6 0-5-5 5 2 5 5Zm0-2q5 0 6-4-4 0-6 4Z",
  film: "M4 2h10v14H4ZM4 6h10M4 12h10M7 2v4m4-4v4m-4 6v4m4-4v4",
  book: "M2 4q4-2 7 1 3-3 7-1v11q-4-2-7 1-3-3-7-1Zm7 1v11",
  gate: "M3 16V5h12v11M2 5 9 2l7 3M6 16v-5q0-3 3-3t3 3v5",
  fair: "m9 1 2 6 6 2-6 2-2 6-2-6-6-2 6-2Zm0 7v2",
  tree: "M9 16v-5m-4 0c-3 0-3-3-1-5-1-6 9-6 10 0 2 2 2 5-1 5Z",
  lamp: "M7 15h4m-2-1V4q0-3 3-3h2M13 3h3l-1 3h-1Zm-8 8 3-3m-3 0 3 3",
  rain: "M2 10h14m-12 2h10m-7 2h4M9 2C4 7 8 10 9 8c3 0 3-3 0-6Z",
};
function ParcelArt({ icon, tier }: { icon: string; tier?: number }) {
  return (
    <svg className="marketParcelArt" viewBox="0 0 18 18" aria-hidden="true">
      {tier === undefined ? (
        <path
          d={parcelMarks[icon]}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ) : (
        <g
          fill="none"
          stroke="currentColor"
          strokeWidth="1.15"
          strokeLinejoin="round"
        >
          {tier === 0 && (
            <>
              <path d="M2 8h14v8H2Zm-1 0 8-6 8 6M6 16v-4h6v4" />
              <path
                d={parcelMarks[icon]}
                transform="translate(6 8) scale(.33)"
              />
            </>
          )}
          {tier === 1 && (
            <path d="M2 7h14l-2-4H4ZM4 7v9m10-9v9M3 11h12M7 3v4m4-4v4" />
          )}
          {tier === 2 && (
            <path d="M2 4h14v12H2zm-1 0 8-3 8 3M2 9h14M5 6v2m4-2v2m4-2v2m-6 8v-4h4v4" />
          )}
          {tier === 3 && (
            <path d="M2 16h14M4 16V7h10v9M3 7l6-5 6 5M9 2V0M6 10v3m6-3v3m-4 3v-3h2v3M2 16v-4m14 4v-4" />
          )}
        </g>
      )}
    </svg>
  );
}
export default function MarketBoard({
  s,
  t,
  locked,
  move,
  cue,
}: {
  s: Snapshot;
  t: Table;
  locked: boolean;
  move: (key: string) => void;
  cue?: ActiveCue;
}) {
  const v = t.market!;
  const map = useRef<HTMLDivElement>(null);
  const walkingPawn = useRef<HTMLSpanElement>(null);
  const lastRoll = useRef<number>(-1);
  useLayoutEffect(() => {
    const board = map.current,
      token = walkingPawn.current;
    const seat = cue?.actor;
    const fromFace = v.face,
      to = v.landed;
    if (
      !board ||
      !token ||
      cue?.kind !== "roll" ||
      seat === undefined ||
      fromFace === undefined ||
      to === undefined ||
      lastRoll.current === cue.id
    )
      return;
    lastRoll.current = cue.id;
    const pref = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (
      pref.matches ||
      document.visibilityState === "hidden" ||
      typeof token.animate !== "function"
    )
      return;
    const anchor = board.querySelector<HTMLElement>(
      `[data-market-tile="${to}"] [data-market-pawn="${seat}"]`,
    );
    if (!anchor) return;
    const ground = board.getBoundingClientRect();
    const end = anchor.getBoundingClientRect();
    const along = Array.from({ length: fromFace + 1 }, (_, step) => {
      const i =
        (to - fromFace + step + marketTiles.length) % marketTiles.length;
      return board
        .querySelector<HTMLElement>(`[data-market-tile="${i}"]`)
        ?.getBoundingClientRect();
    });
    if (along.some((p) => !p) || !ground.width || !ground.height) return;
    const locations = along.map((p, step) =>
      step === fromFace
        ? [end.left + end.width / 2, end.top + end.height / 2]
        : [p!.left + p!.width * 0.68, p!.top + p!.height * 0.75],
    );
    const pose = (x: number, y: number, raise: number) =>
      `translate3d(${x - ground.left - board.clientLeft - token.offsetWidth / 2}px, ${y - ground.top - board.clientTop - token.offsetHeight / 2 - raise}px, 0)`;
    const frames: Keyframe[] = locations.flatMap(([x, y], i) => {
      const next = locations[i + 1];
      const at = { transform: pose(x, y, 0), offset: i / fromFace };
      return next
        ? [
            at,
            {
              transform: pose((x + next[0]) / 2, (y + next[1]) / 2, 5),
              offset: (i + 0.5) / fromFace,
            },
          ]
        : [at];
    });
    token.textContent = String(seat + 1);
    token.style.setProperty("--pawn", hues[seat]);
    board.dataset.walking = "true";
    anchor.dataset.walking = "true";
    const travel = token.animate(frames, {
      duration: 142 + fromFace * 65,
      fill: "backwards",
    });
    const endTravel = () => {
      delete board.dataset.walking;
      delete anchor.dataset.walking;
    };
    const reduce = () => {
      travel.cancel();
      endTravel();
    };
    travel.onfinish = endTravel;
    pref.addEventListener("change", reduce);
    return () => {
      reduce();
      pref.removeEventListener("change", reduce);
    };
  }, [cue, v.face, v.landed]);
  const [browse, setBrowse] = useState<{ index: number; revision: number }>();
  const current = v.landed ?? v.positions[t.result ? s.me : t.turn];
  const selected = browse?.revision === s.rev ? browse.index : current;
  const tile = marketTiles[selected],
    title = v.titles[selected];
  const district =
    tile.kind === "plot" ? marketDistricts[tile.district] : "동네 시설";
  const statusId = useId();
  const actionId = useId();
  const ownTurn = !t.result && t.turn === s.me;
  const target = marketTiles[current];
  const browsing = selected !== current;
  const remember = (index: number) => setBrowse({ index, revision: s.rev });
  return (
    <section className="marketGame" aria-label="골목 상권 게임판">
      {!t.result && (
        <section className="marketTurn" aria-labelledby={actionId}>
          <header className="marketDeskHeader">
            <span>
              {v.round} / {v.rounds} 라운드
            </span>
            {v.face !== undefined && (
              <span className="marketFace" aria-label={"주사위 " + v.face}>
                <Dices size={15} aria-hidden="true" />
                {v.face}칸 이동
              </span>
            )}
          </header>
          <div className="marketActionHeading">
            <strong id={actionId}>
              {v.phase === "resolve" ? "도착" : "현재 위치"}: {target.name}
            </strong>
            <small>
              {ownTurn
                ? `내 자금 ${v.wallets[s.me]}칩`
                : `${s.players[t.turn].name} 님 차례`}
            </small>
          </div>
          <div className="marketActions" aria-label="골목 행동">
            {t.moves.map((m) => (
              <button
                type="button"
                key={m.key}
                disabled={locked}
                className={
                  m.key === "marketNext" ? "marketSecondary" : "marketPrimary"
                }
                aria-describedby={actionId}
                onClick={() => move(m.key)}
              >
                {m.key === "roll" ? (
                  <Dices size={16} aria-hidden="true" />
                ) : m.key === "marketNext" ? (
                  <ArrowRight size={16} aria-hidden="true" />
                ) : (
                  <Store size={16} aria-hidden="true" />
                )}
                {m.label}
              </button>
            ))}
          </div>
        </section>
      )}
      <div
        className="marketMap"
        ref={map}
        role="group"
        aria-label="골목 경로 · 16칸"
      >
        <span
          ref={walkingPawn}
          className="marketTravelPawn"
          aria-hidden="true"
        />
        <div className="marketCenter">
          <img
            className="marketSceneArt"
            src={marketScene}
            alt=""
            width={480}
            height={480}
            decoding="async"
          />
          <small>TABLE NO. 5</small>
          <strong>골목 상권</strong>
          <span>BLOCK MARKET</span>
          <i className="marketClockwise">
            <span aria-hidden="true">↻</span> 시계 방향
          </i>
        </div>
        {marketTiles.map((land, i) => {
          const [row, col] = positions[i],
            owner = v.titles[i],
            pawns = v.positions.flatMap((p, j) => (p === i ? [j] : []));
          return (
            <button
              type="button"
              key={land.name}
              className="marketTile"
              data-market-tile={i}
              data-kind={land.kind}
              data-district={land.kind === "plot" ? land.district : undefined}
              data-owner={owner?.owner}
              data-building={owner?.tier}
              data-active={selected === i}
              data-landed={v.landed === i}
              aria-label={
                land.name +
                (owner ? ", " + s.players[owner.owner].name + " 소유" : "") +
                (pawns.length
                  ? ", 방문 " + pawns.map((j) => s.players[j].name).join(", ")
                  : "")
              }
              aria-pressed={selected === i}
              aria-controls={statusId + "-detail"}
              onClick={() => remember(i)}
              style={
                {
                  gridArea: `${row} / ${col}`,
                  "--market-owner": owner ? hues[owner.owner] : undefined,
                } as CSSProperties
              }
            >
              <span className="marketParcelHead">
                <ParcelArt icon={land.icon} tier={owner?.tier} />
                {owner && (
                  <span className="marketDeedSeal" aria-hidden="true">
                    {owner.owner + 1}
                  </span>
                )}
                <span
                  className="marketRoute"
                  style={{ rotate: routeArrow(i) + "deg" }}
                  aria-hidden="true"
                >
                  ➝
                </span>
              </span>
              <strong>{land.name}</strong>
              <small>
                {land.kind === "plot"
                  ? owner
                    ? marketTiers[owner.tier]
                    : land.price + "칩"
                  : land.kind === "park"
                    ? "쉼터"
                    : (land.kind === "fee" ? "−" : "+") + land.amount + "칩"}
              </small>
              <span className="marketPawns" aria-hidden="true">
                {pawns.map((j) => (
                  <b
                    key={j}
                    data-market-pawn={j}
                    style={{ "--pawn": hues[j] } as CSSProperties}
                  >
                    {j + 1}
                  </b>
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="marketDesk">
        {t.result && (
          <p className="marketDeskHeader marketFinalRound">
            {v.round} / {v.rounds} 라운드
          </p>
        )}
        <article
          className="marketDeed"
          id={statusId + "-detail"}
          aria-labelledby={statusId}
        >
          <div className="marketDeedTitle">
            <MapPin size={16} aria-hidden="true" />
            <small>
              {browsing
                ? "둘러보기"
                : t.result
                  ? "내 마지막 칸"
                  : v.phase === "resolve"
                    ? "도착한 칸"
                    : "현재 칸"}{" "}
              · {district}
            </small>
            {browsing && (
              <button
                type="button"
                className="marketBackToLive"
                onClick={() => {
                  setBrowse(undefined);
                  map.current
                    ?.querySelector<HTMLElement>(
                      `[data-market-tile="${current}"]`,
                    )
                    ?.focus({ preventScroll: true });
                }}
              >
                {v.phase === "resolve" ? "도착한 칸 보기" : "현재 칸 보기"}
              </button>
            )}
          </div>
          <h3 id={statusId}>{tile.name}</h3>
          {tile.kind === "plot" ? (
            <>
              <p>
                {title
                  ? s.players[title.owner].name +
                    " · " +
                    marketTiers[title.tier]
                  : "아직 주인이 없어요"}
              </p>
              <dl>
                <div>
                  <dt>{title ? "평가액" : "매입가"}</dt>
                  <dd>
                    {tile.price +
                      (title
                        ? marketUpgrade
                            .slice(0, title.tier)
                            .reduce((a, b) => a + b, 0)
                        : 0)}
                    칩
                  </dd>
                </div>
                <div>
                  <dt>임대료</dt>
                  <dd>{tile.rent * marketMultipliers[title?.tier ?? 0]}칩</dd>
                </div>
              </dl>
            </>
          ) : (
            <p>
              {tile.kind === "park"
                ? "여기서는 비용이 없어요."
                : tile.kind === "start"
                  ? "한 바퀴 돌아오면 " + tile.amount + "칩을 받아요."
                  : tile.amount +
                    "칩 " +
                    (tile.kind === "fee" ? "정산" : "지원금")}
            </p>
          )}
        </article>
        <ul className="marketLedger" aria-label="플레이어 골목 자산">
          {s.players.map((p, i) => (
            <li
              key={i}
              data-acting={t.turn === i && !t.result}
              style={{ "--pawn": hues[i] } as CSSProperties}
            >
              <span>{i + 1}</span>
              <strong>
                {p.name}
                {i === s.me ? " · 나" : ""}
              </strong>
              <b>{(t.result ? v.worth : v.wallets)[i]}칩</b>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
