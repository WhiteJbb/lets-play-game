import { YUT_MARKED_STICK, yutLabels, yutValue } from "../shared/classics.ts";
import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import type { ThrowFrame, ThrowRenderer } from "./yut-throw-webgl.ts";
import "./yut-craft.css";
import { getYutLaunch } from "./yut-gesture.ts";

export function YutThrow({
  sticks,
  roll,
  onThrow,
  revision,
  locked,
}: {
  sticks: readonly number[];
  roll?: number;
  onThrow?: () => void;
  revision: number;
  locked: boolean;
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
  const hint = useId();
  const [dragging, setDragging] = useState(false);
  const [armed, setArmed] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [sending, setSending] = useState(false);
  const press = useRef<
    | {
        id: number;
        x: number;
        y: number;
        width: number;
        height: number;
        start: number;
        target: HTMLButtonElement;
      }
    | undefined
  >(undefined);
  const sent = useRef(false);
  const timeout = useRef<number | undefined>(undefined);
  const launchTimer = useRef<number | undefined>(undefined);
  const setPose = (x = 0, y = 0, tilt = 0) => {
    const style = root.current?.style;
    style?.setProperty("--grab-x", x + "px");
    style?.setProperty("--grab-y", y + "px");
    style?.setProperty("--grab-tilt", tilt + "deg");
  };
  function cancelDrag() {
    const previous = press.current;
    if (!previous) return;
    press.current = undefined;
    if (previous.target.hasPointerCapture(previous.id))
      previous.target.releasePointerCapture(previous.id);
    setPose();
    setDragging(false);
    setArmed(false);
  }
  useEffect(() => {
    cancelDrag();
    sent.current = false;
    setSending(false);
    window.clearTimeout(timeout.current);
  }, [revision]);
  useEffect(() => {
    if (!onThrow || locked) cancelDrag();
  }, [!!onThrow, locked]);
  useEffect(() => {
    function abort() {
      cancelDrag();
    }
    window.addEventListener("resize", abort);
    window.addEventListener("blur", abort);
    document.addEventListener("visibilitychange", abort);
    return () => {
      window.removeEventListener("resize", abort);
      window.removeEventListener("blur", abort);
      document.removeEventListener("visibilitychange", abort);
      window.clearTimeout(timeout.current);
      window.clearTimeout(launchTimer.current);
    };
  }, []);
  function fire(pose?: ReturnType<typeof getYutLaunch>) {
    if (locked || !onThrow || sent.current) return;
    sent.current = true;
    setSending(true);
    if (
      pose &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setPose(pose.x, pose.y, pose.tilt);
      setLaunching(true);
      window.clearTimeout(launchTimer.current);
      launchTimer.current = window.setTimeout(() => {
        setLaunching(false);
        setPose();
      }, 160);
    }
    // The physical gesture supplies no input to the server roll.
    onThrow();
    timeout.current = window.setTimeout(() => {
      sent.current = false;
      setSending(false);
    }, 900);
  }
  function begin(event: PointerEvent<HTMLButtonElement>) {
    if (
      locked ||
      sent.current ||
      !onThrow ||
      event.button !== 0 ||
      !event.isPrimary ||
      press.current
    )
      return;
    const bounds = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      width: bounds.width,
      height: bounds.height,
      start: performance.now(),
      target: event.currentTarget,
    };
    setDragging(true);
  }
  function drag(event: PointerEvent<HTMLButtonElement>) {
    const down = press.current;
    if (!down || event.pointerId !== down.id) return;
    const dx = event.clientX - down.x,
      dy = event.clientY - down.y;
    setArmed(
      !!getYutLaunch(
        dx,
        dy,
        down.width,
        down.height,
        performance.now() - down.start,
      ),
    );
    setPose(
      Math.max(-24, Math.min(24, dx * 0.25)),
      Math.max(-35, Math.min(16, dy * 0.38)),
      Math.max(-10, Math.min(10, dx * 0.11)),
    );
  }
  function release(event: PointerEvent<HTMLButtonElement>) {
    const down = press.current;
    if (!down || event.pointerId !== down.id) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const launch =
      Math.abs(bounds.width - down.width) < 2 &&
      Math.abs(bounds.height - down.height) < 2
        ? getYutLaunch(
            event.clientX - down.x,
            event.clientY - down.y,
            down.width,
            down.height,
            performance.now() - down.start,
          )
        : undefined;
    cancelDrag();
    if (launch) fire(launch);
  }
  return (
    <>
      <div
        className="throwTray yutThrow"
        ref={root}
        data-yut-renderer={webgl ? "webgl" : "flat"}
        data-grab={
          dragging
            ? armed
              ? "armed"
              : "held"
            : launching
              ? "launch"
              : undefined
        }
        aria-label={
          onThrow
            ? undefined
            : sticks.length
              ? `${yutLabels[yutValue(sticks)]} · 평평한 면 ${sticks.reduce((a, b) => a + b, 0)}개, 점이 새겨진 윷가락은 빽도용`
              : "윷가락 네 개"
        }
        role={onThrow ? undefined : "img"}
      >
        <div className="yutThrowStill" aria-hidden="true">
          {Array.from({ length: 4 }, (_, i) => (
            <i
              key={i}
              style={{ "--offset": i } as CSSProperties}
              className={
                sticks[i] || !sticks.length ? "flatStick" : "roundStick"
              }
              data-stick-face={sticks[i] ?? 1}
              data-backdo-stick={i === YUT_MARKED_STICK ? "" : undefined}
            />
          ))}
        </div>
        {capable && visible && !failed && (
          <canvas className="yutThrowCanvas" ref={canvas} aria-hidden="true" />
        )}
        {onThrow && (
          <button
            type="button"
            className="yutGrabTarget"
            aria-label="윷 던지기"
            aria-describedby={hint}
            aria-disabled={locked || sending}
            onPointerDown={begin}
            onPointerMove={drag}
            onPointerUp={release}
            onPointerCancel={cancelDrag}
            onLostPointerCapture={cancelDrag}
            onKeyDown={(event) => {
              if (event.key === "Escape") cancelDrag();
              if (event.key === "Enter" || event.key === " ")
                event.preventDefault();
            }}
          >
            <span aria-hidden="true">
              {armed ? "↑ 놓아서 던지기" : "↑ 잡고 위로 던지기"}
            </span>
          </button>
        )}
      </div>
      {onThrow && (
        <div className="yutGrabHelp">
          <small id={hint}>잡아 위로 밀고 놓기</small>
          <button
            type="button"
            className="yutAlternateThrow"
            disabled={locked || sending}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ")
                event.preventDefault();
            }}
            onClick={(event) => {
              if (event.detail > 0) fire();
            }}
          >
            동작 없이 던지기
          </button>
        </div>
      )}
    </>
  );
}
