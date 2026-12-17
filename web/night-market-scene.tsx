import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  nightSpaces,
  won,
  type NightMarketView,
  type NightSpace,
} from "../shared/night-market.ts";
import { marketSeatColors } from "./night-market-colors.ts";
import type {
  newNightWorld,
  SceneState,
  WorldLayout,
} from "./night-market-world.ts";
import {
  worldReady,
  worldReadyFor,
  type WorldPresentation,
} from "./night-market-timing.ts";
import { cityPrintCell, cityTilesAtlas } from "./night-city-art.ts";
import { WorldMark } from "./night-city-deed.tsx";
import "./night-market-scene.css";

export type NightMarketSceneProps = {
  market: NightMarketView;
  players: ReadonlyArray<{ name?: string; nick?: string }>;
  active: number | null;
  own: number | null;
  selectedTile?: number | null;
  silent?: boolean;
  fast?: boolean;
  onPresentation?: (value: WorldPresentation) => void;
  routeOwner?: number | null;
  onInspect: (tile: number) => void;
  onMove?: (key: string) => void;
};

function edge(tile: NightSpace) {
  if (tile.row === 0) return "north";
  if (tile.row === 7) return "south";
  return tile.col === 0 ? "west" : "east";
}
const labelNum = (n: number) => String(n + 1).padStart(2, "0");

export default function NightMarketScene({
  market,
  players,
  active,
  own,
  selectedTile,
  routeOwner,
  onInspect,
  silent,
  fast,
  onPresentation,
}: NightMarketSceneProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<ReturnType<typeof newNightWorld> | null>(null);
  const [layout, setLayout] = useState<WorldLayout | null>(null);
  const [side, setSide] = useState(false);
  const [lost, setLost] = useState(false);
  const [speed, setSpeed] = useState(false);
  const [motion, setMotion] = useState<WorldPresentation>(worldReady);
  const callback = useRef(onPresentation);
  callback.current = onPresentation;
  const effectiveFast = fast ?? speed;
  const nextBuild =
    own !== null && own === active && market.phase === "build"
      ? market.construction
      : undefined;
  const buildKey = nextBuild ? `${nextBuild.city}:${nextBuild.level}` : null;
  const [dismissed, setDismissed] = useState<string | null>(null);
  const showBuild = Boolean(nextBuild && buildKey !== dismissed);
  useEffect(() => {
    if (!buildKey) setDismissed(null);
  }, [buildKey]);
  const mode = layout && !lost ? "three" : lost ? "fallback" : "loading";
  const session = useRef<SceneState>({
    market,
    active: active ?? -1,
    own,
    routeOwner,
    selectedTile,
    side,
    silent,
    fast: effectiveFast,
    preview:
      motion.phase === "ready" && showBuild && nextBuild && own !== null
        ? { city: nextBuild.city, level: nextBuild.level, owner: own }
        : undefined,
  });
  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const disconnected = () => {
      api.current?.dispose();
      api.current = null;
      setLost(true);
    };
    let canceled = false;
    node.addEventListener("night-market-context-lost", disconnected);
    // Paint the DOM board immediately; the GL renderer is loaded separately.
    void import("./night-market-world.ts")
      .then(({ newNightWorld }) => {
        if (canceled) return;
        api.current = newNightWorld(node, setLayout, (value) => {
          setMotion(value);
          callback.current?.(value);
        });
        api.current.set(session.current);
      })
      .catch(() => {
        if (!canceled) setLost(true);
      });
    return () => {
      canceled = true;
      node.removeEventListener("night-market-context-lost", disconnected);
      api.current?.dispose();
      api.current = null;
    };
  }, []);
  useEffect(() => {
    session.current = {
      market,
      active: active ?? -1,
      own,
      routeOwner,
      selectedTile,
      side,
      silent,
      fast: effectiveFast,
      preview:
        motion.phase === "ready" && showBuild && nextBuild && own !== null
          ? { city: nextBuild.city, level: nextBuild.level, owner: own }
          : undefined,
    };
    if (api.current) api.current.set(session.current);
    else {
      const ready = worldReadyFor(market, active ?? -1);
      setMotion(ready);
      callback.current?.(ready);
    }
  }, [
    market,
    active,
    own,
    routeOwner,
    selectedTile,
    side,
    silent,
    effectiveFast,
    nextBuild,
    showBuild,
    motion.phase,
  ]);

  useEffect(() => {
    if (!lost) return;
    const ready = worldReadyFor(session.current.market, session.current.active);
    setMotion(ready);
    callback.current?.(ready);
  }, [lost]);
  const busy = mode === "three" && motion.phase !== "ready";
  const movingSeat = busy ? motion.actor : undefined;
  const positions = new Map<number, number[]>();
  market.positions.forEach((actual, seat) => {
    const id = seat === movingSeat ? (motion.tile ?? actual) : actual;
    if (market.bankrupt[seat]) return;
    const at = positions.get(id) ?? [];
    at.push(seat);
    positions.set(id, at);
  });
  const selected = selectedTile == null ? undefined : nightSpaces[selectedTile];
  const pin = selected && selected.kind === "city" && layout?.pins[selected.id];
  const mapPins =
    selected && selected.kind === "city" && market.titles[selected.id];
  return (
    <div
      className="nightWorld"
      data-market-3d={mode}
      data-market-camera={side ? "side" : "main"}
      data-world-motion={busy ? motion.phase : "ready"}
      data-world-motion-id={motion.id}
      data-world-step={busy ? motion.tile : undefined}
      aria-label="세계 도시 야경 보드"
      style={{ "--night-city-atlas": cityTilesAtlas ? `url("${cityTilesAtlas}")` : undefined } as CSSProperties}
    >
      <canvas ref={canvas} className="nightWorldCanvas" aria-hidden="true" />
      <div className="nightWorldLegend" aria-hidden="true">
        <span>세계 도시</span>
        <small>
          {market.routes.length === 0
            ? "연결 노선 없음"
            : `${market.routes.length}개 노선 개통`}
        </small>
      </div>
      {busy && (
        <button
          type="button"
          className="nightWorldCamera nightWorldSkip"
          onClick={() => api.current?.skipPresentation()}
        >
          연출 건너뛰기
        </button>
      )}
      {mode === "three" && fast === undefined && (
        <button
          type="button"
          className="nightWorldCamera nightWorldSpeed"
          aria-pressed={speed}
          onClick={() => setSpeed((x) => !x)}
        >
          빠른 진행
        </button>
      )}
      {busy && motion.phase === "windup" && motion.dice && (
        <output
          className="nightWorldDiceResult"
          aria-label={`주사위 ${motion.dice[0]}와 ${motion.dice[1]}, 합계 ${motion.dice[0] + motion.dice[1]}`}
        >
          {motion.dice[0]} + {motion.dice[1]}{" "}
          <b>= {motion.dice[0] + motion.dice[1]}</b>
        </output>
      )}
      {mode === "three" && !busy && nextBuild && (
        <button
          type="button"
          className="nightWorldCamera nightWorldPreview"
          aria-pressed={showBuild}
          onClick={() => setDismissed(showBuild ? buildKey : null)}
        >
          {showBuild ? "견본 접기" : "다음 건물 보기"}
        </button>
      )}
      {mode === "three" && (
        <button
          type="button"
          className="nightWorldCamera"
          aria-pressed={side}
          onClick={() => setSide((x) => !x)}
        >
          {side ? "기본 시점" : "측면 보기"}
        </button>
      )}
      <div className="nightWorldFallbackMap" aria-hidden="true">
        <svg viewBox="0 0 360 150" role="presentation">
          <path d="M20 31 40 17 75 20 94 40 76 52 66 72 56 59 43 56 37 43Z M83 72 110 82 124 104 112 130 99 144 98 128 84 112 81 88Z M157 35 183 28 199 30 208 23 235 20 263 18 306 23 332 39 319 53 291 56 268 81 245 79 227 58 204 61 186 48 188 37 163 49Z M163 57 186 58 201 74 199 98 181 123 169 110 157 82 155 68Z M287 102 315 89 327 96 338 114 325 124 304 122 289 126Z" />
        </svg>
        <span>야경 지도</span>
      </div>
      <div className="nightWorldTiles" aria-label="판의 32칸">
        {nightSpaces.map((sp) => {
          const title = market.titles[sp.id],
            owners = positions.get(sp.id) ?? [],
            isCity = sp.kind === "city",
            projected = mode === "three" ? layout?.tiles[sp.id] : undefined;
          const chosen = selectedTile === sp.id,
            onTurn = owners.includes(movingSeat ?? active ?? -1);
          const print = isCity ? cityPrintCell(sp.id) : undefined;
          const seatName = (seat: number) =>
            players[seat]?.nick ?? players[seat]?.name ?? `${seat + 1}번`;
          const exact = isCity
            ? won(title ? market.rent[sp.id] : sp.price)
            : "";
          const matchText = isCity
            ? `${title ? "통행료 " : "땅값 "}${exact}`
            : "";
          const resultTitle = [
            sp.name,
            matchText,
            title
              ? `${seatName(title.owner)} 소유, ${["빈 땅", "저층 건물", "호텔", "랜드마크"][title.level]}`
              : "",
            owners.length ? `도착: ${owners.map(seatName).join(", ")}` : "",
          ]
            .filter(Boolean)
            .join(", ");
          const style = {
            "--tile-left": projected ? `${projected.left}%` : undefined,
            "--tile-top": projected ? `${projected.top}%` : undefined,
            "--tile-width": projected ? `${projected.width}%` : undefined,
            "--tile-column": sp.col + 1,
            "--tile-row": sp.row + 1,
            "--print-x": print ? print.col * 25 + "%" : undefined,
            "--print-y": print ? print.row * (100 / 3) + "%" : undefined,
            "--tile-owner": title
              ? (marketSeatColors[title.owner] ?? "#e6bd80")
              : undefined,
          } as CSSProperties;
          return (
            <button
              key={sp.id}
              className="nightWorldTile"
              type="button"
              style={style}
              data-market-world-tile={sp.id}
              data-market-kind={sp.kind}
              data-market-level={title?.level ?? "none"}
              data-market-owner={title?.owner ?? "none"}
              data-edge={edge(sp)}
              data-active={onTurn || undefined}
              data-own-position={(own !== null && owners.includes(own)) || undefined}
              data-city-art={!!cityTilesAtlas && !!print && (title?.level ?? 0) === 0}
              data-motion-step={(busy && motion.tile === sp.id) || undefined}
              aria-label={resultTitle}
              title={resultTitle}
              aria-pressed={chosen}
              onClick={() => onInspect(sp.id)}
            >
              <span className="nightWorldTileName">
                {!isCity && (
                  <WorldMark kind={sp.kind} />
                )}
                <span>{sp.name}</span>
                {title && (
                  <b className="nightWorldTileOwner" aria-hidden="true">
                    {labelNum(title.owner)}
                  </b>
                )}
              </span>
              {isCity && (
                <span className="nightWorldTileMoney" aria-hidden="true">
                  {exact}
                </span>
              )}
              {mode !== "three" && owners.length > 0 && (
                <span aria-hidden="true" className="nightWorldFallbackPawns">
                  {owners.map((o) => (
                    <span key={o} style={{ color: marketSeatColors[o] }}>
                      {o + 1}
                    </span>
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {mode === "three" && !busy && showBuild && nextBuild && (
        <span
          className="nightWorldPreviewLabel"
          data-market-construction-preview
          style={{
            left: `${layout!.preview.left}%`,
            top: `${layout!.preview.top}%`,
          }}
        >
          <span>다음 건물 견본</span>
          {nextBuild.name}
        </span>
      )}
      {mode === "three" && pin && selected && mapPins && (
        <span
          className="nightWorldChosenPin"
          aria-hidden="true"
          style={{
            left: `${pin.left}%`,
            top: `${pin.top}%`,
            color: marketSeatColors[mapPins.owner],
          }}
        >
          {selected.name}
        </span>
      )}
      <span
        className="nightWorldBank"
        data-market-bank
        aria-hidden="true"
        style={
          mode === "three"
            ? { left: `${layout!.bank.left}%`, top: `${layout!.bank.top}%` }
            : undefined
        }
      >
        <WorldMark kind="bank" /> 은행
      </span>
      {lost && (
        <small className="nightWorld2d" role="status">
          3D를 사용할 수 없어 평면 지도로 표시합니다.
        </small>
      )}
    </div>
  );
}
