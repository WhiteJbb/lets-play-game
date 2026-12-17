import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { ThrowFrame, ThrowRenderer } from "./yut-throw-webgl.ts";
import "./yut-craft.css";

export function YutThrow({
  sticks,
  roll,
}: {
  sticks: readonly number[];
  roll?: number;
}) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const handler = useRef<ThrowRenderer | undefined>(undefined);
  const latest = useRef<ThrowFrame>({ sticks, roll, observedAt: 0 });
  const [visible, enter] = useState(false);
  const [capable, prefer] = useState(false);
  const [webgl, ready] = useState(false);
  const [failed, fail] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    function check() {
      const device = navigator as Navigator & {
        deviceMemory?: number;
        connection?: { saveData?: boolean };
      };
      prefer(
        !query.matches &&
          "WebGL2RenderingContext" in window &&
          typeof ResizeObserver !== "undefined" &&
          !(device.deviceMemory && device.deviceMemory < 4) &&
          !device.connection?.saveData,
      );
    }
    check();
    query.addEventListener("change", check);
    return () => query.removeEventListener("change", check);
  }, []);
  useEffect(() => {
    const target = root.current;
    if (!target || !capable || visible) return;
    if (!window.IntersectionObserver) {
      enter(true);
      return;
    }
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          enter(true);
          watcher.disconnect();
        }
      },
      { rootMargin: "90px" },
    );
    watcher.observe(target);
    return () => watcher.disconnect();
  }, [capable, visible]);
  useEffect(() => {
    latest.current = {
      sticks,
      roll,
      observedAt:
        roll !== latest.current.roll
          ? performance.now()
          : latest.current.observedAt,
    };
    const tick = requestAnimationFrame(() =>
      handler.current?.update(latest.current),
    );
    return () => cancelAnimationFrame(tick);
  }, [roll, sticks]);
  useEffect(() => {
    const tray = root.current,
      surface = canvas.current;
    if (!tray || !surface || !capable || !visible || failed) return;
    let cancelled = false;
    const fallback = () => {
      if (cancelled) return;
      fail(true);
      ready(false);
      handler.current?.dispose();
      handler.current = undefined;
    };
    void import("./yut-throw-webgl.ts")
      .then(({ createYutThrow }) => {
        if (cancelled || !tray.isConnected || !surface.isConnected) return;
        handler.current = createYutThrow(tray, surface, fallback);
        handler.current.update(latest.current);
        ready(true);
      })
      .catch(fallback);
    return () => {
      cancelled = true;
      handler.current?.dispose();
      handler.current = undefined;
      ready(false);
    };
  }, [capable, visible, failed]);
  return (
    <div
      className="throwTray yutThrow"
      ref={root}
      data-yut-renderer={webgl ? "webgl" : "flat"}
      aria-label={
        sticks.length
          ? `평평한 면 ${sticks.reduce((a, b) => a + b, 0)}개`
          : "윷가락 네 개"
      }
      role="img"
    >
      <div className="yutThrowStill" aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <i
            key={i}
            style={{ "--offset": i } as CSSProperties}
            className={sticks[i] || !sticks.length ? "flatStick" : "roundStick"}
            data-stick-face={sticks[i] ?? 1}
          />
        ))}
      </div>
      {capable && visible && !failed && (
        <canvas className="yutThrowCanvas" ref={canvas} aria-hidden="true" />
      )}
    </div>
  );
}
