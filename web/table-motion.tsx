import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { ActiveCue } from "./cues.ts";
import { Card } from "./cards-art.tsx";
import "./table-motion.css";

export type Flight = "deal" | "draw" | "play" | "reveal" | "pawn";
type Point = { x: number; y: number; width: number; height: number };
const center = (node: Element): Point => {
  const { x, y, width, height } = node.getBoundingClientRect();
  return { x: x + width / 2, y: y + height / 2, width, height };
};
const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v));

export function MotionCard({
  value,
  kind,
  ordinal,
  className,
}: {
  value: number;
  kind?: Flight;
  ordinal?: number;
  className?: string;
}) {
  return (
    <span
      className={"motionCard" + (className ? " " + className : "")}
      data-flight={kind}
      data-ordinal={ordinal}
    >
      <span className="motionCardPlane">
        <span className="motionCardFace">
          <Card c={value} />
        </span>
        {value >= 0 && kind && kind !== "play" && (
          <span aria-hidden="true" className="motionCardBack" />
        )}
      </span>
    </span>
  );
}

export function MovingPiece({
  children,
  from,
  to,
  kind,
}: {
  children: ReactNode;
  from?: string;
  to?: string;
  kind?: "pawn";
}) {
  return (
    <span
      className="motionPiece"
      data-flight={kind}
      data-from={from}
      data-to={to}
    >
      {children}
    </span>
  );
}

/** Read actual layout once per confirmed cue; never put another playable card on the scene. */
export function useTableMotion(cue: ActiveCue | undefined, viewer: number) {
  const ref = useRef<HTMLDivElement>(null);
  const launch = useRef<
    { point: Point; after: number; kind: "play" | "draw" } | undefined
  >(undefined);
  const last = useRef<number>(-1);
  function capture(node: HTMLElement, revision: number, kind: "play" | "draw") {
    launch.current = { point: center(node), after: revision, kind };
  }
  useLayoutEffect(() => {
    const stage = ref.current;
    if (!stage || !cue || last.current === cue.id) return;
    last.current = cue.id;
    const pref = window.matchMedia("(prefers-reduced-motion: reduce)");
    const saved = launch.current;
    launch.current = undefined;
    if (
      pref.matches ||
      document.visibilityState === "hidden" ||
      typeof Element.prototype.animate !== "function"
    )
      return;

    const selector = (a: string) => stage.querySelector<HTMLElement>(a);
    const table = selector(".tableBody");
    if (!table) return;
    const boardMid = center(table);
    const seat =
      cue.actor === undefined
        ? undefined
        : selector('[data-motion-seat="' + cue.actor + '"]');
    const deck = selector('[data-motion-anchor="deck"]');
    const localSource =
      saved && saved.after === cue.id - 1 && cue.actor === viewer
        ? saved
        : undefined;

    const ownCards = [
      ...stage.querySelectorAll<HTMLElement>(".hand [data-flight]"),
    ];
    const other = [
      ...stage.querySelectorAll<HTMLElement>("[data-flight]"),
    ].filter((node) => !node.closest(".hand"));
    const active: { animation: Animation; target: HTMLElement }[] = [];
    const reset = () => {
      for (const { animation, target } of active) {
        animation.cancel();
        delete target.dataset.motionActive;
      }
    };

    for (const target of [...ownCards, ...other].slice(0, 18)) {
      const dest = center(target);
      if (
        dest.width <= 0 ||
        dest.height <= 0 ||
        dest.y + dest.height < -100 ||
        dest.y - dest.height > innerHeight + 140
      )
        continue;
      const kind = target.dataset.flight as Flight;
      const flying = kind !== "reveal";
      let source = dest;
      if (kind === "play") {
        const hand = selector('[data-motion-anchor="hand"]');
        source =
          localSource?.kind === "play"
            ? localSource.point
            : cue.actor === viewer && hand
              ? center(hand)
              : seat
                ? center(seat)
                : boardMid;
      } else if (kind === "deal" || kind === "draw") {
        source =
          localSource?.kind === "draw"
            ? localSource.point
            : deck
              ? center(deck)
              : { ...boardMid, y: boardMid.y - 35 };
      } else if (kind === "pawn") {
        const to =
          target.dataset.to &&
          selector('[data-motion-square="' + target.dataset.to + '"]');
        const from =
          target.dataset.from === "dominoHand" && cue.actor !== viewer
            ? seat
            : target.dataset.from &&
              selector('[data-motion-square="' + target.dataset.from + '"]');
        if (from && to) {
          const a = center(from),
            b = center(to);
          source = { ...dest, x: dest.x + a.x - b.x, y: dest.y + a.y - b.y };
        } else {
          source = { ...dest, y: dest.y - 24 };
        }
      }

      const dx = clamp(source.x - dest.x, innerWidth * 0.8);
      const dy = clamp(source.y - dest.y, innerHeight * 0.8);
      const order = Number(target.dataset.ordinal ?? "0");
      const delay =
        kind === "deal"
          ? Math.min(6, order) * 25
          : kind === "draw"
            ? Math.min(2, order) * 24
            : 0;
      const time =
        kind === "pawn"
          ? 245
          : kind === "deal"
            ? 235
            : kind === "reveal"
              ? 255
              : 290;
      const tilt = Math.abs(dx) < 10 ? -5 : dx > 0 ? 9 : -9;
      const rise = kind === "pawn" ? 10 : 18;
      target.dataset.motionActive = kind;

      const frame = (
        x: number,
        y: number,
        z: number,
        size: number,
        off: number,
      ): Keyframe => ({
        transform:
          "translate3d(" +
          x +
          "px," +
          y +
          "px,0) rotate(" +
          z +
          "deg) scale(" +
          size +
          ")",
        offset: off,
      });
      if (flying) {
        const animator = target.animate(
          [
            frame(dx, dy, kind === "pawn" ? 0 : tilt, 0.94, 0),
            frame(
              dx * 0.4,
              dy * 0.4 - rise,
              kind === "pawn" ? 0 : tilt * 0.4,
              1.045,
              0.51,
            ),
            frame(dx * 0.06, dy * 0.06 + 2, 0, 1, 0.82),
            frame(0, 0, 0, 1, 1),
          ],
          {
            duration: time,
            delay,
            easing: "cubic-bezier(.18,.56,.25,1)",
            fill: "backwards",
          },
        );
        active.push({ animation: animator, target });
        animator.onfinish = () => {
          if (!target.querySelector(".motionCardBack"))
            delete target.dataset.motionActive;
        };
      }

      const plane = target.querySelector<HTMLElement>(".motionCardPlane");
      if (plane && plane.querySelector(".motionCardBack")) {
        const flip = plane.animate(
          [
            { transform: "perspective(380px) rotateY(-180deg)", offset: 0 },
            { transform: "perspective(380px) rotateY(-160deg)", offset: 0.37 },
            { transform: "perspective(380px) rotateY(0deg)", offset: 1 },
          ],
          {
            duration: time,
            delay,
            easing: "cubic-bezier(.16,.64,.23,1)",
            fill: "backwards",
          },
        );
        active.push({ animation: flip, target });
        flip.onfinish = () => {
          delete target.dataset.motionActive;
        };
      }
    }
    pref.addEventListener("change", reset);
    return () => {
      reset();
      pref.removeEventListener("change", reset);
    };
  }, [cue, viewer]);
  return { ref, capture };
}
