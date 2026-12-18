import {
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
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
import { worldReady, type WorldPresentation } from "./night-market-timing.ts";
import { newOwnership, ownershipEdge } from "./night-market-ownership.ts";
import { createWorldPlayback } from "./night-market-playback.ts";
import { cityPrintCell, cityTilesAtlas } from "./night-city-art.ts";
import { WorldSpecialArt } from "./world-special-art.tsx";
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
  receiptDismissed?: number;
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
  receiptDismissed,
}: NightMarketSceneProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<ReturnType<typeof newNightWorld> | null>(null);
  const [layout, setLayout] = useState<WorldLayout | null>(null);
  const [side, setSide] = useState(false);
  const [lost, setLost] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const previousTitles = useRef(market.titles);
  const [purchased, setPurchased] = useState<number[]>([]);
  const purchaseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => {
    const next = newOwnership(previousTitles.current, market.titles);
    previousTitles.current = market.titles;
    if (!next.length) return;
    clearTimeout(purchaseTimer.current);
    setPurchased(next);
    purchaseTimer.current = setTimeout(
      () => setPurchased([]),
      ownershipEdge.flashMs,
    );
  }, [market.titles]);
  useEffect(() => () => clearTimeout(purchaseTimer.current), []);
  const [slow, setSlow] = useState(false);
  const [speed, setSpeed] = useState(false);
  const [motion, setMotion] = useState<WorldPresentation>(worldReady);
  const callback = useRef(onPresentation);
  callback.current = onPresentation;
  const effectiveFast = fast ?? speed;
  const playback = useRef<ReturnType<typeof createWorldPlayback> | null>(null);
  if (!playback.current)
    playback.current = createWorldPlayback(
      (value) => {
        setMotion(value);
        callback.current?.(value);
      },
      (plan, elapsed) => api.current?.setPlayback(plan, elapsed),
      () => {
        if (!api.current) return;
        api.current.dispose();
        api.current = null;
        setSlow(true);
        setLost(true);
      },
    );
  useLayoutEffect(() => {
    playback.current!.set(
      market,
      active ?? -1,
      performance.now(),
      effectiveFast,
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      !!silent || document.hidden,
    );
  }, [market, active, silent, effectiveFast]);
  useEffect(() => {
    let frame = 0;
    const tick = (now: number) => {
      playback.current!.tick(now);
      frame = requestAnimationFrame(tick);
    };
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const hidden = () => {
      if (document.hidden || query.matches) playback.current!.skip();
    };
    frame = requestAnimationFrame(tick);
    document.addEventListener("visibilitychange", hidden);
    query.addEventListener("change", hidden);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", hidden);
      query.removeEventListener("change", hidden);
    };
  }, []);
  useEffect(() => {
    if (receiptDismissed !== undefined)
      playback.current!.continueReceipt(receiptDismissed, performance.now());
  }, [receiptDismissed]);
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
  const mode =
    layout && drawn && !lost ? "three" : lost ? "fallback" : "loading";
  const [flightPath, setFlightPath] = useState<{
    x: number;
    y: number;
    toX: number;
    toY: number;
  }>();
  useLayoutEffect(() => {
    const root = canvas.current?.parentElement,
      flight = motion.flight;
    if (!root || !flight || mode === "three") {
      setFlightPath(undefined);
      return;
    }
    const measure = () => {
      const a = root
        .querySelector(`[data-market-world-tile="${flight.from}"]`)
        ?.getBoundingClientRect();
      const b = root
        .querySelector(`[data-market-world-tile="${flight.to}"]`)
        ?.getBoundingClientRect();
      if (!a || !b) return;
      const r = root.getBoundingClientRect();
      setFlightPath({
        x: a.left + a.width / 2 - r.left,
        y: a.top + a.height / 2 - r.top,
        toX: b.left + b.width / 2 - r.left,
        toY: b.top + b.height / 2 - r.top,
      });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(root);
    return () => watch.disconnect();
  }, [motion.flight?.from, motion.flight?.to, mode]);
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
      motion.phase === "ready" &&
      !motion.reward &&
      showBuild &&
      nextBuild &&
      own !== null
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
        api.current = newNightWorld(node, setLayout, () => setDrawn(true));
        api.current.set(session.current);
        playback.current!.sync();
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
        motion.phase === "ready" &&
        !motion.reward &&
        showBuild &&
        nextBuild &&
        own !== null
          ? { city: nextBuild.city, level: nextBuild.level, owner: own }
          : undefined,
    };
    if (api.current) api.current.set(session.current);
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
    motion.reward,
  ]);

  const busy = motion.phase !== "ready";
  const movingSeat = busy ? motion.actor : undefined;
  const positions = new Map<number, number[]>();
  (motion.positions ? motion.positions : market.positions).forEach(
    (actual, seat) => {
      if (seat === movingSeat && motion.flight) return;
      const id = seat === movingSeat ? (motion.tile ?? actual) : actual;
      if ((motion.bankrupt ?? market.bankrupt)[seat] && seat !== movingSeat)
        return;
      const at = positions.get(id) ?? [];
      at.push(seat);
      positions.set(id, at);
    },
  );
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
      style={
        {
          "--night-city-atlas": cityTilesAtlas
            ? `url("${cityTilesAtlas}")`
            : undefined,
        } as CSSProperties
      }
    >
      <canvas ref={canvas} className="nightWorldCanvas" aria-hidden="true" />
      <div className="nightWorldLegend" aria-hidden="true">
        <span>세계 도시</span>
        <span className="nightWorldOwnershipKey">테두리·번호 = 소유자</span>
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
          onClick={() => playback.current!.skip()}
        >
          연출 건너뛰기
        </button>
      )}
      {fast === undefined && (
        <button
          type="button"
          className="nightWorldCamera nightWorldSpeed"
          aria-pressed={speed}
          onClick={() => setSpeed((x) => !x)}
        >
          빠른 진행
        </button>
      )}
      {busy &&
        motion.showDice &&
        (motion.phase === "dice" || motion.phase === "windup") &&
        (mode === "three" ? (
          <div
            className="nightWorldNativeRoll"
            data-world-roll-reveal
            data-world-dice-display="native"
            aria-label={
              motion.dice
                ? `주사위 ${motion.dice[0]}와 ${motion.dice[1]}, 합계 ${motion.dice[0] + motion.dice[1]}칸`
                : "주사위를 굴리는 중"
            }
            role="status"
            aria-live="polite"
            style={{
              left: `${layout!.diceLabel.left}%`,
              top: `calc(${layout!.diceLabel.top}% + 12px)`,
            }}
          >
            <small>
              {movingSeat === own
                ? "내 주사위"
                : `${players[movingSeat ?? 0]?.name ?? "플레이어"}의 주사위`}
            </small>
            <strong>
              {motion.dice
                ? `${motion.dice[0] + motion.dice[1]}칸`
                : "굴리는 중"}
            </strong>
            {motion.dice && (
              <span>
                {market.phase === "transfer"
                  ? "잠시 후 환승권 선택"
                  : "잠시 후 이동"}
              </span>
            )}
          </div>
        ) : (
          <div
            className="nightWorldRollReveal"
            role="status"
            aria-live="polite"
            data-world-roll-reveal
            data-world-dice-display="fallback"
          >
            <small>
              {movingSeat === own
                ? "내 주사위"
                : `${players[movingSeat ?? 0]?.name ?? "플레이어"}의 주사위`}
            </small>
            {motion.dice ? (
              <>
                <div
                  className="nightWorldRevealDice"
                  aria-label={`주사위 ${motion.dice[0]}와 ${motion.dice[1]}`}
                >
                  {motion.dice.map((value, i) => (
                    <span key={i}>
                      {["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"][value]}
                    </span>
                  ))}
                </div>
                <strong>
                  {motion.dice[0] + motion.dice[1]}
                  <small>칸</small>
                </strong>
                <p>
                  {market.phase === "transfer"
                    ? "잠시 후 환승권을 선택해요"
                    : "잠시 후 표시된 말이 이동해요"}
                </p>
              </>
            ) : (
              <>
                <div className="nightWorldRevealTumble" aria-hidden="true">
                  ⚄ ⚂
                </div>
                <p>주사위를 굴리는 중</p>
              </>
            )}
          </div>
        ))}
      {mode !== "three" && motion.flight && flightPath && (
        <div
          className="nightWorldFlightPiece"
          data-world-flight-progress={motion.flight.progress.toFixed(3)}
          style={
            {
              left: `${flightPath.x + (flightPath.toX - flightPath.x) * motion.flight.progress}px`,
              top: `${flightPath.y + (flightPath.toY - flightPath.y) * motion.flight.progress}px`,
              "--flight-lift": `${Math.sin(motion.flight.progress * Math.PI) * 65}px`,
            } as CSSProperties
          }
        >
          <WorldSpecialArt kind="airport" compact />
          <span>{players[movingSeat ?? 0]?.name} · 전용기</span>
        </div>
      )}
      {busy && movingSeat !== undefined && (
        <div
          className="nightWorldTraveler"
          role="status"
          style={
            {
              "--traveler-color": marketSeatColors[movingSeat],
            } as CSSProperties
          }
        >
          <i />{" "}
          <b>{movingSeat === own ? "내 말" : players[movingSeat]?.name}</b>
          <span>
            {motion.tile === undefined ? "" : nightSpaces[motion.tile]?.name}
          </span>
          <small>
            {motion.phase === "travel"
              ? "이동 중"
              : motion.phase === "landing"
                ? "도착"
                : "출발 준비"}
          </small>
        </div>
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
              data-purchased={purchased.includes(sp.id) || undefined}
              data-edge={edge(sp)}
              data-active={onTurn || undefined}
              data-own-position={
                (own !== null && owners.includes(own)) || undefined
              }
              data-city-art={
                !!cityTilesAtlas && !!print && (title?.level ?? 0) === 0
              }
              data-motion-actor={
                busy && motion.tile === sp.id ? movingSeat : undefined
              }
              data-motion-step={(busy && motion.tile === sp.id) || undefined}
              aria-label={resultTitle}
              title={resultTitle}
              aria-pressed={chosen}
              onClick={() => onInspect(sp.id)}
            >
              <span className="nightWorldTileName">
                {!isCity && <WorldMark kind={sp.kind} />}
                <span>{sp.name}</span>
                {title && (
                  <b className="nightWorldTileOwner" aria-hidden="true">
                    {labelNum(title.owner)} 소유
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
                    <span
                      key={o}
                      data-pawn-seat={o}
                      style={{ color: marketSeatColors[o] }}
                    >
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
        {mode !== "three" && <WorldSpecialArt kind="bank" />}
      </span>
      {lost && (
        <small className="nightWorld2d" role="status">
          {slow
            ? "3D 응답이 느려 평면 지도로 전환했어요. 이동은 계속됩니다."
            : "3D를 사용할 수 없어 평면 지도로 표시합니다."}
        </small>
      )}
    </div>
  );
}
