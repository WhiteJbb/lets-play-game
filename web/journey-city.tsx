import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  JOURNEY_CELLS,
  JOURNEY_COSTS,
  JOURNEY_FORKS,
  JOURNEY_START,
  type JourneyCityView,
  type JourneyLane,
} from "../shared/journey-city.ts";
import {
  CITY_DISTRICTS,
  JOURNEY_SEAT_COLORS,
} from "../shared/journey-city-spatial.ts";
import type {
  JourneyRenderer,
  ProjectedPoint,
} from "./journey-city-renderer.ts";
import type { JourneyPresentation } from "./journey-presentation.ts";
import "./journey-city.css";
import { JourneyFallback } from "./journey-fallback.tsx";
import { JourneyTileLegend, JourneyTilePins } from "./journey-tile-legend.tsx";

export type JourneyCamera = "overview" | "turn";
export type JourneyRouteChoice = {
  key: string;
  branch: JourneyLane;
  label: string;
  detail?: string;
  disabled?: boolean;
};
export type JourneyCityProps = {
  view: JourneyCityView;
  viewerSeat: number;
  activeSeat: number;
  names?: readonly string[];
  camera?: JourneyCamera;
  focusSeat?: number;
  focusNode?: string;
  highlight?: JourneyLane;
  routeChoices?: readonly JourneyRouteChoice[];
  onRoute?(key: string): void;
  onHighlight?(branch?: JourneyLane): void;
  onCar?(seat: number): void;
  onReady?(available: boolean): void;
  onMotionComplete?(id: number): void;
  onEffectsBusy?(busy: boolean): void;
  onPortraitReady?(
    capture?: (seat: number) => Promise<string | undefined>,
  ): void;
  presentation?: JourneyPresentation;
  quick?: boolean;
  fast?: boolean;
  silent?: boolean;
  fallback?: ReactNode;
};
type LayerNodes = Map<string, HTMLElement>;
function setOverlay(
  nodes: LayerNodes,
  coords: ProjectedPoint[],
  cash?: number,
) {
  const keys = new Set(coords.map((x) => x.key));
  for (const [key, element] of nodes)
    if (!keys.has(key) && element.dataset.visible !== "false")
      element.dataset.visible = "false";
  for (const p of coords) {
    const node = nodes.get(p.key);
    if (!node) continue;
    if (node.dataset.visible !== String(p.visible))
      node.dataset.visible = String(p.visible);
    node.style.setProperty("--pin-x", p.x.toFixed(1) + "px");
    node.style.setProperty("--pin-y", p.y.toFixed(1) + "px");
    if (p.opacity !== undefined) node.style.opacity = String(p.opacity);
    if (p.key === "pay")
      node.textContent = cash
        ? "+" + cash.toLocaleString("ko-KR") + "만 원"
        : "";
  }
}

export function JourneyCity(props: JourneyCityProps) {
  const {
    view,
    viewerSeat,
    activeSeat,
    names,
    camera = "turn",
    focusSeat,
    focusNode,
    highlight,
    routeChoices,
    onRoute,
    onHighlight,
    onCar,
    quick = props.fast ?? false,
    silent = false,
    presentation,
    fallback,
  } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const instance = useRef<JourneyRenderer>(undefined);
  const nodes = useRef<LayerNodes>(new Map());
  const latest = useRef(props);
  latest.current = props;
  const hovered = useRef<JourneyLane | undefined>(undefined);
  const [status, setStatus] = useState<"opening" | "three" | "fallback">(
    "opening",
  );
  const [reduced, setReduced] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [hoverTile, setHoverTile] = useState<string>();
  const [inspectTile, setInspectTile] = useState<string>();
  const active = view.players.find((p) => p.seat === activeSeat);
  const place = active?.position ?? JOURNEY_START;
  const mine = view.players.find((p) => p.seat === viewerSeat)?.position;
  const shownTile = presentation ? undefined : focusNode ?? (focusSeat === undefined ? place : view.players.find((p) => p.seat === focusSeat)?.position ?? place);
  const fork =
    JOURNEY_FORKS.find((f) => f.at === place) ??
    JOURNEY_FORKS[(JOURNEY_CELLS[place]?.segment || 1) - 1];
  const config = {
    view,
    viewerSeat,
    activeSeat,
    camera,
    focusSeat,
    focusNode,
    highlight,
    routeChoice: !!routeChoices?.length,
    silent,
    reduced,
    presentation,
    quick,
  };
  const snapshot = useRef(config);
  snapshot.current = config;

  useEffect(() => {
    const pref = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(pref.matches);
    pref.addEventListener("change", update);
    return () => pref.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    let alive = true,
      disposed = false;
    const fail = () => {
      if (!alive || disposed) return;
      disposed = true;
      instance.current?.dispose();
      instance.current = undefined;
      latest.current.onReady?.(false);
      latest.current.onEffectsBusy?.(false);
      latest.current.onPortraitReady?.(undefined);
      setStatus("fallback");
    };
    void import("./journey-city-renderer.ts")
      .then(({ makeJourneyRenderer }) => {
        if (!alive || !canvas.current) return;
        try {
          const api = makeJourneyRenderer(
            canvas.current,
            (coords, pay) => setOverlay(nodes.current, coords, pay),
            fail,
            (id) => latest.current.onMotionComplete?.(id),
            (busy) => latest.current.onEffectsBusy?.(busy),
          );
          instance.current = api;
          api.show(snapshot.current);
          setStatus("three");
          latest.current.onReady?.(true);
          latest.current.onPortraitReady?.(async (seat) =>
            instance.current?.portrait(seat),
          );
        } catch {
          fail();
        }
      })
      .catch(fail);
    return () => {
      alive = false;
      disposed = true;
      instance.current?.dispose();
      instance.current = undefined;
      latest.current.onPortraitReady?.(undefined);
    };
  }, []);
  useLayoutEffect(() => {
    instance.current?.show(config);
  }, [
    view,
    viewerSeat,
    activeSeat,
    camera,
    focusSeat,
    focusNode,
    highlight,
    routeChoices,
    reduced,
    presentation?.id,
    presentation?.stage,
    quick,
    silent,
  ]);

  const pin = (key: string) => (element: HTMLElement | null) => {
    if (element) nodes.current.set(key, element);
    else nodes.current.delete(key);
  };
  const setHover = (branch?: JourneyLane) => {
    if (hovered.current !== branch) {
      hovered.current = branch;
      onHighlight?.(branch);
    }
  };
  const legal = (branch: JourneyLane | undefined) =>
    routeChoices?.find((c) => c.branch === branch && !c.disabled);
  if (status === "fallback") {
    return (
      <div className="journeyCity" data-renderer="fallback">
        {fallback ?? <JourneyFallback movement={view.movement} presentation={presentation}
          complete={props.onMotionComplete} name={names?.[activeSeat] ?? "여행자"} position={place} />}
        <JourneyTileLegend id={shownTile} mine={mine} />
      </div>
    );
  }
  return (
    <div className="journeyCity" data-renderer={status} data-map={camera}>
      <canvas
        ref={canvas}
        role="img"
        aria-label="인생여정 입체 도시와 자동차"
        onPointerMove={(event) => {
          const hit = instance.current?.at(event.clientX, event.clientY);
          setHover(legal(hit?.branch)?.branch);
          event.currentTarget.style.cursor =
            (hit?.seat !== undefined && onCar) || legal(hit?.branch)
              ? "pointer"
              : "default";
        }}
        onPointerLeave={() => setHover(undefined)}
        onClick={(event) => {
          const hit = instance.current?.at(event.clientX, event.clientY);
          if (hit?.seat !== undefined) {
            onCar?.(hit.seat);
            return;
          }
          const c = legal(hit?.branch);
          if (c) onRoute?.(c.key);
        }}
      />
      {status === "opening" && (
        <span className="cityLoading" role="status">
          도시 모형을 펼치는 중…
        </span>
      )}
      <div className="cityOverlay">
        {camera === "overview" ? (
          CITY_DISTRICTS.map((d) => (
            <span
              key={d.id}
              ref={pin(d.id)}
              data-visible="false"
              className="cityMapLabel"
            >
              {d.label}
            </span>
          ))
        ) : (
          <>
            {routeChoices?.map((choice) => (
              <button
                type="button"
                key={choice.key}
                ref={pin("route" + choice.branch)}
                data-visible="false"
                className="cityRouteSign"
                data-branch={choice.branch}
                data-highlight={highlight === choice.branch}
                disabled={choice.disabled}
                onPointerEnter={() =>
                  !choice.disabled && setHover(choice.branch)
                }
                onPointerLeave={() => setHover(undefined)}
                onFocus={() => setHover(choice.branch)}
                onBlur={() => setHover(undefined)}
                onClick={() => !choice.disabled && onRoute?.(choice.key)}
              >
                <strong>{choice.label}</strong>
                {fork && (
                  <small>합류 {fork[choice.branch].cells.length + 1}칸</small>
                )}
                {fork?.segment === 1 && (
                  <small>
                    {choice.branch === "A"
                      ? `3번째 칸 · 급여 ${JOURNEY_COSTS.workSalary}만 원`
                      : `학비 ${JOURNEY_COSTS.tuition}만 원`}
                  </small>
                )}
                {choice.detail && highlight === choice.branch && (
                  <span className="cityRouteTip">{choice.detail}</span>
                )}
              </button>
            ))}
            {fork && (
              <span
                className="cityStopLabel"
                ref={pin("stop")}
                data-visible="false"
              >
                {JOURNEY_CELLS[fork.stop].label}
              </span>
            )}
            {view.players.map((p) => (
              <button
                type="button"
                className="cityCarPin"
                key={p.seat}
                ref={pin("car" + p.seat)}
                data-visible="false"
                disabled={!onCar}
                aria-label={
                  (names?.[p.seat] ?? p.seat + 1 + "번 좌석") +
                  " 자동차 · 탑승객 " +
                  p.passengers.length +
                  "명"
                }
                data-mine={p.seat === viewerSeat}
                data-active={p.seat === activeSeat}
                onClick={() => onCar?.(p.seat)}
              >
                <i
                  aria-hidden="true"
                  style={{ background: JOURNEY_SEAT_COLORS[p.seat % 6] }}
                />
                {names?.[p.seat] ?? p.seat + 1 + "번"}
              </button>
            ))}
          </>
        )}
        {view.shop && (
          <span className="cityWorkshop" ref={pin("shop")} data-visible="false">
            {(names?.[view.shop.owner] ?? view.shop.owner + 1 + "번 좌석") +
              "의 동네 가게"}
          </span>
        )}
        {camera === "turn" && !presentation && !routeChoices?.length && (
          <JourneyTilePins pin={pin} onHover={setHoverTile}
            onInspect={(id) => setInspectTile((prev) => prev === id ? undefined : id)} />
        )}
        <span
          className="cityPay"
          ref={pin("pay")}
          data-visible="false"
          aria-hidden="true"
        />
      </div>
      <JourneyTileLegend id={shownTile} mine={mine}
        inspect={camera === "turn" && !presentation && !routeChoices?.length ? hoverTile ?? inspectTile : undefined}
        onClear={() => {setHoverTile(undefined); setInspectTile(undefined);}} />
    </div>
  );
}
export default JourneyCity;
