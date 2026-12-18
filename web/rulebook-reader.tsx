import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Crosshair, ListOrdered, TriangleAlert, X } from "lucide-react";
import type { RuleBook } from "./rulebook-content.ts";
import type { RuleMemo } from "./rulebook-quick.ts";

type Section = readonly [key: string, label: string];
export const standardRuleSections = [
  ["setup", "준비"],
  ["turn", "차례"],
  ["actions", "특수 행동"],
  ["scoring", "승패"],
  ["example", "예시"],
] as const satisfies readonly Section[];

function QuickMemo({ memo }: { memo: RuleMemo }) {
  return (
    <section className="ruleQuick" aria-label="한눈에 보기">
      <h3 data-rule-section="overview" tabIndex={-1}>
        한눈에 보기
      </h3>
      <div className="ruleQuickGrid">
        <div className="ruleQuickGroup" data-rule-memo="goal">
          <strong>
            <Crosshair aria-hidden size={15} /> 이렇게 이겨요
          </strong>
          <p>{memo.goal}</p>
        </div>
        <div className="ruleQuickGroup" data-rule-memo="steps">
          <strong>
            <ListOrdered aria-hidden size={16} /> 내 차례에 할 일
          </strong>
          <ol role="list">
            {memo.steps.map((step, index) => (
              <li key={step}>
                <b aria-hidden="true">{index + 1}</b>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="ruleQuickGroup" data-rule-memo="exception">
          <strong>
            <TriangleAlert aria-hidden size={15} /> 놓치기 쉬운 규칙
          </strong>
          <p>{memo.exception}</p>
        </div>
      </div>
    </section>
  );
}

function Text({
  text,
  emphasis = [],
}: {
  text: string;
  emphasis?: readonly string[];
}) {
  // Keep source text byte-for-byte when read or copied; style only matching phrases.
  let offset = 0;
  const segments: ReactNode[] = [];
  for (;;) {
    const matches = emphasis
      .map((word) => ({ word, index: text.indexOf(word, offset) }))
      .filter(({ index }) => index >= 0)
      .sort((a, b) => a.index - b.index || b.word.length - a.word.length);
    const next = matches[0];
    if (!next) break;
    if (next.index > offset) segments.push(text.slice(offset, next.index));
    segments.push(<strong key={next.index}>{next.word}</strong>);
    offset = next.index + next.word.length;
  }
  segments.push(text.slice(offset));
  return <>{segments}</>;
}

function List({
  title,
  items,
  index,
  emphasis,
}: {
  title: string;
  items: readonly string[];
  index: string;
  emphasis?: readonly string[];
}) {
  const Items = index === "turn" ? "ol" : "ul";
  return (
    <section className="ruleSection" data-reference={index}>
      <h3 data-rule-section={index} tabIndex={-1}>
        {title}
      </h3>
      <Items>
        {items.map((item) => (
          <li key={item}>
            <Text text={item} emphasis={emphasis} />
          </li>
        ))}
      </Items>
    </section>
  );
}

export function RuleReference({
  entry,
  emphasis,
}: {
  entry: RuleBook;
  emphasis?: readonly string[];
}) {
  return (
    <div className="ruleReference">
      <div className="ruleObjective" data-reference="objective">
        <strong>목표 전체</strong>
        <p>
          <Text text={entry.objective} emphasis={emphasis} />
        </p>
      </div>
      <List
        index="setup"
        title="준비"
        items={entry.setup}
        emphasis={emphasis}
      />
      <List
        index="turn"
        title="내 차례"
        items={entry.turn}
        emphasis={emphasis}
      />
      <List
        index="actions"
        title="특수 행동과 제한"
        items={entry.actions}
        emphasis={emphasis}
      />
      <List
        index="scoring"
        title="승패와 동률"
        items={entry.scoring}
        emphasis={emphasis}
      />
      <section className="ruleExample" data-reference="example">
        <h3 data-rule-section="example" tabIndex={-1}>
          예시
        </h3>
        <p>
          <Text text={entry.example} emphasis={emphasis} />
        </p>
      </section>
    </div>
  );
}

export function RulebookReader({
  title,
  meta,
  close,
  inPlay,
  memo,
  sections,
  children,
}: {
  title: string;
  meta: string;
  close: () => void;
  inPlay: boolean;
  memo: RuleMemo;
  sections: readonly Section[];
  children: ReactNode;
}) {
  const [chapter, setChapter] = useState("overview");
  const dialog = useRef<HTMLDialogElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLElement>(null);
  const pendingJump = useRef<MutationObserver | null>(null);
  const headingId = useId();
  const bodyId = useId();
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    closer.current?.focus({ preventScroll: true });
    return () => {
      pendingJump.current?.disconnect();
      if (node?.open) node.close();
    };
  }, []);

  function jump(section: string) {
    setChapter(section);
    pendingJump.current?.disconnect();
    pendingJump.current = null;
    const pane = body.current;
    if (!pane) return;
    const arrive = () => {
      const destination = Array.from(
        pane.querySelectorAll<HTMLElement>("[data-rule-section]"),
      ).find((heading) => heading.dataset.ruleSection === section);
      if (!destination) return false;
      pane.scrollTop +=
        destination.getBoundingClientRect().top -
        pane.getBoundingClientRect().top -
        12;
      destination.focus({ preventScroll: true });
      return true;
    };
    if (arrive()) return;
    // A game-specific full rulebook may still be loading. Honor the
    // requested chapter once it appears, without holding the quick memo.
    const observer = new MutationObserver(() => {
      if (arrive()) {
        observer.disconnect();
        pendingJump.current = null;
      }
    });
    observer.observe(pane, { childList: true, subtree: true });
    pendingJump.current = observer;
  }

  function cycle(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Tab" || event.defaultPrevented) return;
    const targets = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        "button:not(:disabled), a[href], summary, [tabindex]:not([tabindex='-1'])",
      ),
    ).filter((node) => node.tabIndex >= 0 && node.getClientRects().length > 0);
    const first = targets[0],
      last = targets.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <dialog
      ref={dialog}
      className="ruleReader shellSheet"
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      onKeyDown={cycle}
    >
      <div className="rulePaper">
        <header className="ruleTitle">
          <div>
            <h2 id={headingId}>{title}</h2>
            <span className="ruleCategory">{meta}</span>
          </div>
          <button
            ref={closer}
            type="button"
            aria-label="게임 방법 닫기"
            className="ruleClose sheetClose"
            onClick={close}
          >
            <X size={21} aria-hidden="true" />
          </button>
        </header>
        <nav className="ruleContents" aria-label="룰북 목차">
          {([["overview", "한눈에"], ...sections] as readonly Section[]).map(
            ([section, label]) => (
              <button
                key={section}
                type="button"
                data-chapter={section}
                aria-current={chapter === section ? "location" : undefined}
                aria-controls={bodyId}
                onClick={() => jump(section)}
              >
                {label}
              </button>
            ),
          )}
        </nav>
        <article
          className="ruleBody"
          id={bodyId}
          ref={body}
          tabIndex={0}
          aria-label="게임 규칙 본문"
        >
          <QuickMemo memo={memo} />
          {children}
        </article>
        <footer className="ruleFooter">
          {inPlay && <span>읽는 동안에도 게임은 계속돼요.</span>}
          <button type="button" className="sheetAction" onClick={close}>
            {inPlay ? "테이블로 돌아가기" : "닫기"}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
