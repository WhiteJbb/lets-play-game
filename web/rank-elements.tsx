import { RP_SCALE_HELP } from "../shared/rank-scale.ts";
import { containDialogTab } from "./dialog-keyboard.ts";
import {
  useEffect,
  useId,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import type {
  RankBadge,
  RankOwnOutcome,
  RankPairOutcome,
  RankVersus,
} from "../shared/rank.ts";
import { TierPin } from "./tier-pin.tsx";
import { number, rpText } from "./rank-read.ts";
import "./rank.css";

export const outcomeText: Record<RankOwnOutcome, string> = {
  win: "승리",
  loss: "패배",
  draw: "무승부",
  survived: "생존",
};
export const pairText: Record<RankPairOutcome, string> = {
  win: "승",
  loss: "패",
  draw: "무",
  unknown: "비교 불가",
  team: "같은 편",
};
export const matchMode = { normal: "일반전", ranked: "랭크전" } as const;
export const divisions = { solo: "개인전", team: "팀전" } as const;

export function RankModal({
  children,
  heading,
  kicker,
  close,
  extraClass = "",
}: {
  children: ReactNode;
  heading: string;
  kicker?: string;
  close: () => void;
  extraClass?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const name = useId();
  useEffect(() => {
    const node = ref.current;
    node?.showModal();
    node
      ?.querySelector<HTMLElement>("[data-rank-modal-focus]")
      ?.focus({ preventScroll: true });
    return () => {
      node?.close();
    };
  }, []);
  return (
    <dialog
      onKeyDown={containDialogTab}
      ref={ref}
      className={"shellSheet rankSheet " + extraClass}
      aria-labelledby={name}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        close();
      }}
    >
      <header className="rankSheetHead">
        <div>
          {kicker && <p className="rankKicker">{kicker}</p>}
          <h2 id={name} tabIndex={-1} data-rank-modal-focus>
            {heading}
          </h2>
        </div>
        <button
          type="button"
          aria-label="닫기"
          className="sheetClose"
          onClick={close}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function RankTabs<T extends string>({
  selected,
  change,
  tabs,
  label,
  children,
}: {
  selected: T;
  change: (value: T) => void;
  tabs: readonly (readonly [T, string])[];
  label: string;
  children: ReactNode;
}) {
  const id = useId();
  const buttons = useRef(new Map<T, HTMLButtonElement>());
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const to =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? tabs.length - 1
          : event.key === "ArrowLeft"
            ? (index + tabs.length - 1) % tabs.length
            : event.key === "ArrowRight"
              ? (index + 1) % tabs.length
              : -1;
    if (to < 0) return;
    event.preventDefault();
    const [value] = tabs[to];
    change(value);
    buttons.current.get(value)?.focus({ preventScroll: true });
  };
  return (
    <>
      <div className="rankTabs" role="tablist" aria-label={label}>
        {tabs.map(([key, title], index) => (
          <button
            type="button"
            role="tab"
            id={id + key}
            key={key}
            aria-controls={id + "panel"}
            aria-selected={selected === key}
            tabIndex={selected === key ? 0 : -1}
            ref={(button) => {
              if (button) buttons.current.set(key, button);
              else buttons.current.delete(key);
            }}
            onClick={() => change(key)}
            onKeyDown={(event) => move(event, index)}
          >
            {title}
          </button>
        ))}
      </div>
      <section
        id={id + "panel"}
        aria-labelledby={id + selected}
        role="tabpanel"
        className="rankTabContent"
        tabIndex={0}
      >
        {children}
      </section>
    </>
  );
}

export function RankBadgeLine({
  badge,
  showRp = false,
}: {
  badge: RankBadge;
  showRp?: boolean;
}) {
  const publicRp =
    showRp && badge.placed >= badge.placementGoal ? badge.rp : undefined;
  return (
    <div className="rankBadgeLine" data-rank-tier={badge.tier}>
      <TierPin tier={badge.tier} />
      <strong>{badge.label}</strong>
      {publicRp !== undefined && (
        <b title={RP_SCALE_HELP}>{rpText(publicRp)}</b>
      )}
    </div>
  );
}

export function RankLoad({
  loading,
  blocked,
  retry,
}: {
  loading?: boolean;
  blocked?: boolean;
  retry?: () => void;
}) {
  return (
    <div className="rankEmpty" role="status">
      <p>
        {loading
          ? "전적을 불러오는 중…"
          : blocked
            ? "이 전적은 볼 수 없어요."
            : "전적을 불러오지 못했어요."}
      </p>
      {!loading && !blocked && retry && (
        <button type="button" className="rankSecondary" onClick={retry}>
          다시 시도
        </button>
      )}
    </div>
  );
}

export function RecentPairs({ pairs }: { pairs: RankVersus["recent"] }) {
  if (!pairs.length) return null;
  return (
    <div className="rankRecentPairs">
      <span>최근 맞대결 · 내 기준</span>
      <ol aria-label="최근 맞대결, 오래된 순서">
        {pairs.map((pair, index) => (
          <li
            key={index}
            data-pair={pair}
            aria-label={
              (index === pairs.length - 1 ? "최근 " : "") + outcomeText[pair]
            }
          >
            {pairText[pair]}
          </li>
        ))}
      </ol>
    </div>
  );
}
export function VersusCounts({ versus }: { versus: RankVersus }) {
  return (
    <p className="rankVersusCounts">
      <span>함께 {number.format(versus.together)}판</span>
      <span>비교 가능 {number.format(versus.comparable)}판</span>
    </p>
  );
}
