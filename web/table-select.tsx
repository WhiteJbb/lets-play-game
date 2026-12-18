import {
  Children,
  Fragment,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import "./table-controls.css";

type Option = { value: string; text: string; disabled: boolean };
function textOf(node: ReactNode): string {
  return Children.toArray(node)
    .map((child) =>
      isValidElement<{ children?: ReactNode }>(child)
        ? textOf(child.props.children)
        : String(child),
    )
    .join("");
}
function optionsOf(children: ReactNode): Option[] {
  return Children.toArray(children).flatMap((child) => {
    if (
      !isValidElement<{
        children?: ReactNode;
        value?: string | number;
        disabled?: boolean;
      }>(child)
    )
      return [];
    if (child.type === Fragment) return optionsOf(child.props.children);
    if (child.type !== "option") return [];
    const text = textOf(child.props.children);
    return [
      {
        value: String(child.props.value ?? text),
        text,
        disabled: !!child.props.disabled,
      },
    ];
  });
}

/** Select-only combobox. Opening/exploring never commits a game action.
 * Keeps DOM focus on its button; listbox follows the active dialog/fullscreen
 * host and enters the top layer where supported. No browser-native popup. */
export function TableSelect({
  label,
  value,
  onValueChange,
  children,
  disabled = false,
  id,
  className = "",
  "aria-describedby": describedBy,
}: {
  label: string;
  value: string | number;
  onValueChange: (value: string) => void;
  children: ReactNode;
  disabled?: boolean;
  id?: string;
  className?: string;
  "aria-describedby"?: string;
}) {
  const uid = useId();
  const listId = `${uid}-list`;
  const options = optionsOf(children);
  const selection = options.findIndex(
    (option) => option.value === String(value),
  );
  const button = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const search = useRef({ text: "", at: 0 });
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [active, setActive] = useState(0);
  const open = host !== null && !disabled;
  const signature = options
    .map((option) => `${option.value}:${option.disabled}`)
    .join("\0");
  const enabled = options
    .map((option, index) => (!option.disabled ? index : -1))
    .filter((index) => index >= 0);
  const close = () => setHost(null);
  const show = () => {
    if (disabled || !enabled.length) return;
    setActive(
      selection >= 0 && !options[selection].disabled ? selection : enabled[0],
    );
    setHost(
      button.current?.closest<HTMLElement>("dialog[open]") ??
        (document.fullscreenElement as HTMLElement) ??
        document.body,
    );
  };
  const commit = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    close();
    if (option.value !== String(value)) onValueChange(option.value);
  };

  useEffect(() => {
    close();
  }, [disabled, signature]);
  useLayoutEffect(() => {
    if (!open || !popup.current || !button.current) return;
    const node = popup.current;
    // A manual popover lets Escape close this menu, never its parent dialog.
    const topLayer = typeof node.showPopover === "function";
    if (topLayer) node.showPopover();
    let frame = 0;
    const place = () => {
      const anchor = button.current;
      if (!anchor?.isConnected) return close();
      const rect = anchor.getBoundingClientRect();
      const viewport = window.visualViewport;
      const leftEdge = viewport?.offsetLeft ?? 0;
      const topEdge = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const edge = 10,
        gap = 6;
      const menuWidth = Math.min(Math.max(rect.width, 188), width - edge * 2);
      const below = topEdge + height - rect.bottom - edge - gap;
      const above = rect.top - topEdge - edge - gap;
      const desiredHeight = Math.min(316, node.scrollHeight);
      const upward = below < desiredHeight && above > below;
      const maxHeight = Math.max(
        44,
        Math.min(316, upward ? above : below, height - edge * 2),
      );
      node.style.width = `${menuWidth}px`;
      node.style.maxHeight = `${maxHeight}px`;
      const left = Math.max(
        leftEdge + edge,
        Math.min(rect.left, leftEdge + width - menuWidth - edge),
      );
      const top = Math.max(
        topEdge + edge,
        upward
          ? rect.top - gap - Math.min(node.scrollHeight, maxHeight)
          : Math.min(rect.bottom + gap, topEdge + height - maxHeight - edge),
      );
      node.style.left = `${left}px`;
      node.style.top = `${top}px`;
      if (!topLayer) {
        // Transform on a parent dialog creates a fixed containing block.
        const actual = node.getBoundingClientRect();
        node.style.left = `${left + left - actual.left}px`;
        node.style.top = `${top + top - actual.top}px`;
      }
      node.dataset.placement = upward ? "above" : "below";
    };
    place();
    // Follow the short dialog entrance animation without a perpetual render loop.
    const until = performance.now() + 220;
    const settle = () => {
      place();
      if (performance.now() < until) frame = requestAnimationFrame(settle);
    };
    frame = requestAnimationFrame(settle);
    const outside = (event: PointerEvent) => {
      if (
        !node.contains(event.target as Node) &&
        !button.current?.contains(event.target as Node)
      )
        close();
    };
    const focus = (event: FocusEvent) => {
      if (
        !node.contains(event.target as Node) &&
        event.target !== button.current
      )
        close();
    };
    const onScroll = (event: Event) => {
      if (!node.contains(event.target as Node)) place();
    };
    const observer = new ResizeObserver(place);
    observer.observe(button.current);
    window.addEventListener("resize", place);
    window.addEventListener("blur", close);
    window.addEventListener("scroll", onScroll, true);
    window.visualViewport?.addEventListener("resize", place);
    window.visualViewport?.addEventListener("scroll", place);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", focus);
    document.addEventListener("fullscreenchange", close);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("blur", close);
      window.removeEventListener("scroll", onScroll, true);
      window.visualViewport?.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("scroll", place);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("fullscreenchange", close);
      if (topLayer && node.matches(":popover-open")) node.hidePopover();
    };
  }, [open, host]);
  useLayoutEffect(() => {
    if (!open) return;
    popup.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const keyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const key = event.key;
    if (key === "Tab") {
      close();
      return;
    }
    if (key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (["Enter", " ", "ArrowDown", "ArrowUp", "Home", "End"].includes(key)) {
      event.preventDefault();
      event.stopPropagation();
      if (!open) {
        show();
        return;
      }
      if (key === "Enter" || key === " ") {
        commit(active);
        return;
      }
      if (key === "Home") setActive(enabled[0]);
      else if (key === "End") setActive(enabled.at(-1)!);
      else {
        const step = key === "ArrowDown" ? 1 : -1;
        setActive(
          enabled[
            (enabled.indexOf(active) + step + enabled.length) % enabled.length
          ],
        );
      }
    } else if (
      key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault();
      const now = Date.now();
      const text =
        (now - search.current.at < 600 ? search.current.text : "") +
        key.toLocaleLowerCase();
      search.current = { text, at: now };
      const query = [...text].every((char) => char === text[0])
        ? text[0]
        : text;
      const start = open ? active : selection;
      const ordered = [
        ...enabled.filter((index) => index > start),
        ...enabled.filter((index) => index <= start),
      ];
      const match = ordered.find((index) =>
        options[index].text.toLocaleLowerCase().startsWith(query),
      );
      if (!open) show();
      if (match !== undefined) setActive(match);
    }
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        id={id}
        className={`tableSelect ${className}`}
        role="combobox"
        aria-label={label}
        aria-describedby={describedBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${uid}-option-${active}` : undefined}
        disabled={disabled || !enabled.length}
        onKeyDown={keyDown}
        onClick={() => (open ? close() : show())}
      >
        <span className="tableSelectValue">
          {options[selection]?.text ?? "선택해 주세요"}
        </span>
        <ChevronDown className="tableSelectChevron" aria-hidden size={16} />
      </button>
      {open &&
        createPortal(
          <div
            ref={popup}
            id={listId}
            role="listbox"
            aria-label={label}
            className="tableSelectMenu"
            popover={
              typeof HTMLElement.prototype.showPopover === "function"
                ? "manual"
                : undefined
            }
            onPointerDown={(event) => {
              if (event.pointerType !== "touch") event.preventDefault();
            }}
          >
            {options.map((option, index) => (
              <div
                key={option.value}
                id={`${uid}-option-${index}`}
                role="option"
                aria-selected={index === selection}
                aria-disabled={option.disabled || undefined}
                data-index={index}
                data-value={option.value}
                data-active={index === active}
                className="tableSelectOption"
                onPointerMove={(event) => {
                  if (event.pointerType === "mouse" && !option.disabled) setActive(index);
                }}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  commit(index);
                }}
              >
                <span>{option.text}</span>
                <Check size={15} aria-hidden className="tableSelectCheck" />
              </div>
            ))}
          </div>,
          host,
        )}
    </>
  );
}
