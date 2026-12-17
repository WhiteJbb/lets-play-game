import { BookOpen } from "lucide-react";
import { lazy, Suspense, useRef, useState } from "react";
import type { ReactNode } from "react";
import { catalog } from "../shared/games.ts";
import type { Id } from "../shared/games.ts";

const Reader = lazy(() => import("./rulebook-dialog.tsx"));
export const seats = (id: Id) => {
  if (id === "yut") return "2인 / 4인";
  const { min, max } = catalog[id];
  return (min === max ? min : min + "–" + max) + "인";
};

export function Rules({
  game,
  compact = false,
  inPlay = false,
  legacyMarket = false,
  legacyJourney = false,
  children,
}: {
  game: Id;
  compact?: boolean;
  inPlay?: boolean;
  legacyMarket?: boolean;
  legacyJourney?: boolean;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const initiator = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    window.requestAnimationFrame(() =>
      initiator.current?.focus({ preventScroll: true }),
    );
  }
  const name = (legacyMarket ? "골목 상권" : catalog[game].name) + " 게임 방법";
  return (
    <>
      <button
        ref={initiator}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={
          children ? "tile" : "ruleTrigger" + (compact ? " ruleCompact" : "")
        }
        aria-label={compact ? name : undefined}
        title={compact ? name : undefined}
        onClick={() => setOpen(true)}
      >
        {children ?? (
          <>
            <BookOpen size={17} aria-hidden="true" />
            <span>게임 방법</span>
          </>
        )}
      </button>
      {open && (
        <Suspense
          fallback={
            <span className="ruleLoading" role="status">
              게임 방법 여는 중…
            </span>
          }
        >
          <Reader
            game={game}
            inPlay={inPlay}
            legacyMarket={legacyMarket}
            close={close}
            legacyJourney={legacyJourney}
          />
        </Suspense>
      )}
    </>
  );
}
