import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Pips } from "./art.tsx";
import type { DiceRenderer, Frame } from "./dice-court-webgl.ts";
import "./dice-court.css";

const none: readonly number[] = [];
const capable = () => {
  const device = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  return (
    "WebGL2RenderingContext" in window &&
    !(device.deviceMemory && device.deviceMemory < 4) &&
    !(device.hardwareConcurrency && device.hardwareConcurrency < 3) &&
    !device.connection?.saveData
  );
};

export function DiceFace({
  value,
  ordinal,
}: {
  value: number;
  ordinal: number;
}) {
  return (
    <span
      className={"die diceToken" + (!value ? " empty" : "")}
      data-die-slot={ordinal}
      data-result-face={value}
    >
      {value ? (
        <span className="flatDie" aria-hidden="true">
          <Pips num={value} />
        </span>
      ) : (
        <i aria-hidden="true" />
      )}
    </span>
  );
}

export function DiceCourt({
  className,
  children,
  values,
  kept = none,
  roll,
  shift,
}: {
  className: string;
  children: ReactNode;
  values: readonly number[];
  kept?: readonly number[];
  roll?: number;
  shift?: number;
}) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const impl = useRef<DiceRenderer | undefined>(undefined);
  const last = useRef<Frame>({ values, kept, roll, shift, observedAt: 0 });
  const [visibility, show] = useState(false);
  const [allowed, permit] = useState(false);
  const [failed, fail] = useState(false);
  const [useGL, ready] = useState(false);

  useEffect(() => {
    const pref = window.matchMedia("(prefers-reduced-motion: reduce)");
    const check = () => permit(!pref.matches && capable());
    check();
    pref.addEventListener("change", check);
    return () => pref.removeEventListener("change", check);
  }, []);

  useEffect(() => {
    const area = root.current;
    if (!area || !allowed || visibility) return;
    if (typeof IntersectionObserver !== "function") {
      show(true);
      return;
    }
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          show(true);
          watcher.disconnect();
        }
      },
      { rootMargin: "140px" },
    );
    watcher.observe(area);
    return () => watcher.disconnect();
  }, [allowed, visibility]);

  useEffect(() => {
    last.current = {
      values,
      kept,
      roll,
      shift,
      observedAt:
        roll !== last.current.roll || shift !== last.current.shift
          ? performance.now()
          : last.current.observedAt,
    };
    // Wait until the matching room cue and its snapshot have both committed.
    const frame = requestAnimationFrame(() =>
      impl.current?.paint(last.current),
    );
    return () => cancelAnimationFrame(frame);
  }, [kept, roll, shift, values]);

  useEffect(() => {
    const area = root.current,
      view = canvas.current;
    if (!area || !view || !allowed || !visibility || failed) return;
    let cleanup = false;
    function fallback() {
      if (cleanup) return;
      fail(true);
      ready(false);
      impl.current?.dispose();
      impl.current = undefined;
    }
    void import("./dice-court-webgl.ts")
      .then(({ createDiceRenderer }) => {
        if (cleanup || !area.isConnected || !view.isConnected) return;
        impl.current = createDiceRenderer(area, view, fallback);
        impl.current.paint(last.current);
        ready(true);
      })
      .catch(fallback);

    return () => {
      cleanup = true;
      ready(false);
      impl.current?.dispose();
      impl.current = undefined;
    };
  }, [allowed, failed, visibility]);

  return (
    <div
      className={className + " diceCourt"}
      ref={root}
      data-dice-renderer={useGL ? "webgl" : "flat"}
    >
      {children}
      {allowed && visibility && !failed && (
        <canvas className="diceCanvas" ref={canvas} aria-hidden="true" />
      )}
    </div>
  );
}
