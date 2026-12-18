import type { KeyboardEvent } from "react";

/** Keep Tab in the active sheet; native dialog handles inertness and Escape. */
export function containDialogTab(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== "Tab" || event.defaultPrevented) return;
  const nodes = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      "button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]",
    ),
  ].filter(
    (n) =>
      n.tabIndex >= 0 &&
      n.getClientRects().length > 0 &&
      getComputedStyle(n).visibility !== "hidden",
  );
  const first = nodes[0],
    last = nodes.at(-1);
  if (!first || !last) {
    event.preventDefault();
    return;
  }
  if (
    event.shiftKey &&
    (document.activeElement === first ||
      document.activeElement === event.currentTarget)
  ) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
