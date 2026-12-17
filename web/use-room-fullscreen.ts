import { useEffect, useRef, useState } from "react";

type Mode = "normal" | "native" | "focus";

function exitNative(node: HTMLElement) {
  const doc = node.ownerDocument;
  if (doc.fullscreenElement === node)
    return doc.exitFullscreen().catch(() => {});
}

export function useRoomFullscreen(available: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const epoch = useRef(0);
  const switching = useRef(false);
  const [mode, setMode] = useState<Mode>("normal");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || !available) {
      setMode("normal");
      setPending(false);
      return;
    }
    const doc = node.ownerDocument;
    const sync = () =>
      setMode((prev) =>
        doc.fullscreenElement === node
          ? "native"
          : prev === "native"
            ? "normal"
            : prev,
      );
    doc.addEventListener("fullscreenchange", sync);
    return () => {
      doc.removeEventListener("fullscreenchange", sync);
      ++epoch.current;
      switching.current = false;
      void exitNative(node);
    };
  }, [available]);

  useEffect(() => {
    if (!available || mode !== "focus") return;
    const node = ref.current;
    if (!node) return;
    const doc = node.ownerDocument;
    const onEscape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !doc.querySelector("dialog[open]")
      ) {
        event.preventDefault();
        setMode("normal");
      }
    };
    doc.documentElement.classList.add("roomFocusOn");
    doc.addEventListener("keydown", onEscape);
    return () => {
      doc.documentElement.classList.remove("roomFocusOn");
      doc.removeEventListener("keydown", onEscape);
    };
  }, [available, mode]);

  async function toggle() {
    const node = ref.current;
    if (!available || !node || switching.current) return;
    const doc = node.ownerDocument;
    if (mode === "focus") {
      setMode("normal");
      return;
    }
    if (doc.fullscreenElement === node) {
      await exitNative(node);
      return;
    }
    // Do not stack a new fullscreen element over another browser-owned view.
    if (doc.fullscreenElement) return;
    if (
      typeof node.requestFullscreen !== "function" ||
      !doc.fullscreenEnabled
    ) {
      setMode("focus");
      return;
    }

    const request = ++epoch.current;
    switching.current = true;
    setPending(true);
    try {
      // Call within the button's user gesture, before any await or timer.
      await node.requestFullscreen();
      if (request !== epoch.current) return void exitNative(node);
      if (doc.fullscreenElement === node) setMode("native");
    } catch {
      // In-app browsers may expose the API but refuse the request.
      if (
        request === epoch.current &&
        node.isConnected &&
        !doc.fullscreenElement
      )
        setMode("focus");
    } finally {
      if (request === epoch.current) {
        switching.current = false;
        setPending(false);
      }
    }
  }

  return {
    ref,
    mode: available ? mode : "normal",
    pending: available && pending,
    toggle,
  };
}
