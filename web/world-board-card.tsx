import {
  useEffect,
  useLayoutEffect,
  useRef,
  useId,
  type ReactNode,
  type RefObject,
} from "react";
import { containDialogTab } from "./dialog-keyboard.ts";
import "./world-board-card.css";

/** Native focus/choice semantics without a screen-covering panel or blurred veil. */
export function WorldBoardCard({
  title,
  required = false,
  anchor,
  close,
  children,
  kind,
  nonModal = false,
}: {
  title: string;
  required?: boolean;
  anchor: RefObject<HTMLDivElement | null>;
  close: () => void;
  children: ReactNode;
  kind: "ticket" | "reward";
  nonModal?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useLayoutEffect(() => {
    const place = () => {
      const map = anchor.current?.querySelector(".nightMarketMap");
      const rect = map?.getBoundingClientRect();
      if (!rect || !ref.current) return;
      ref.current.style.setProperty(
        "--card-x",
        `${rect.left + rect.width * 0.5}px`,
      );
      let centerY = rect.top + rect.height * 0.5,
        available = rect.height * 0.66;
      const world = map?.querySelector<HTMLElement>(".nightWorld");
      if (world?.dataset.market3d !== "three") {
        const top = world
          ?.querySelector('[data-edge="north"]')
          ?.getBoundingClientRect();
        const bottom = world
          ?.querySelector('[data-edge="south"]')
          ?.getBoundingClientRect();
        if (top && bottom && bottom.top > top.bottom) {
          available = bottom.top - top.bottom - 16;
          centerY = (bottom.top + top.bottom) / 2;
        }
      }
      if (window.innerWidth < 650) available = window.innerHeight * 0.72;
      ref.current.style.setProperty("--card-y", `${centerY}px`);
      ref.current.style.setProperty(
        "--card-width",
        `${Math.min(kind === "ticket" ? 570 : 340, rect.width * 0.75)}px`,
      );
      // Keep the top/bottom route unobscured on shorter desktop windows too.
      const height = ref.current.offsetHeight;
      ref.current.style.setProperty(
        "--card-scale",
        String(height ? Math.min(1, available / height) : 1),
      );
    };
    place();
    const watch = new ResizeObserver(place);
    if (anchor.current) watch.observe(anchor.current);
    if (ref.current) watch.observe(ref.current);
    window.addEventListener("resize", place);
    document.addEventListener("fullscreenchange", place);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", place);
      document.removeEventListener("fullscreenchange", place);
    };
  }, [anchor, kind]);
  useEffect(() => {
    const node = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    if (nonModal) node.show();
    else {
      node.showModal();
      node.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    }
    return () => {
      if (node.open) node.close();
      if (!nonModal && previous?.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, [nonModal]);
  return (
    <dialog
      ref={ref}
      className={`nightBoardCard nightBoardCard-${kind}`}
      aria-labelledby={id}
      onKeyDown={nonModal ? undefined : containDialogTab}
      onCancel={(e) => {
        e.preventDefault();
        if (!required) close();
      }}
      onClick={(e) => {
        if (!required && e.target === e.currentTarget) close();
      }}
    >
      <h2 id={id} className="nightBoardCardTitle">
        {title}
      </h2>
      {children}
    </dialog>
  );
}
