import { lazy, Suspense, useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { catalog } from "../shared/games.ts";
import type { Id } from "../shared/games.ts";
import { books, legacyJourneyBook } from "./rulebook-content.ts";
import { seats } from "./rules.tsx";
import "./rulebook.css";

const NightGuide = lazy(() => import("./night-market-guide.tsx"));

function List({
  title,
  items,
  index,
}: {
  title: string;
  items: readonly string[];
  index?: string;
}) {
  return (
    <section className="ruleSection">
      <h3 data-rule-section={index} tabIndex={index ? -1 : undefined}>
        {title}
      </h3>
      <ul>
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

export default function Reader({
  game,
  close,
  inPlay,
  legacyMarket,
  legacyJourney = false,
}: {
  game: Id;
  close: () => void;
  inPlay: boolean;
  legacyMarket: boolean;
  legacyJourney?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLElement>(null);
  const headingId = useId();
  const g = catalog[game];
  const isNewMarket = game === "world-trip" && !legacyMarket;
  const olderJourney = game === "journey" && legacyJourney;
  const entry = isNewMarket
    ? undefined
    : olderJourney
      ? legacyJourneyBook
      : books[game];
  const name = legacyMarket ? "골목 상권 · 이전 규칙" : g.name;
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    closer.current?.focus();
    return () => {
      if (node?.open) node.close();
    };
  }, []);

  function jump(section: string) {
    const pane = body.current;
    const heading = pane?.querySelector<HTMLElement>(
      '[data-rule-section="' + section + '"]',
    );
    if (!pane || !heading) return;
    pane.scrollTop +=
      heading.getBoundingClientRect().top -
      pane.getBoundingClientRect().top -
      12;
    heading.focus({ preventScroll: true });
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
    >
      <div className="rulePaper">
        <header className="ruleTitle">
          <div>
            <h2 id={headingId}>{name}</h2>
            <span className="ruleCategory">
              {g.kind} · {olderJourney ? "2–5인 · 이전 규칙" : seats(game)}
            </span>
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
        {(entry || isNewMarket) && (
          <nav className="ruleContents" aria-label="룰북 목차">
            {(isNewMarket
              ? [
                  ["turn", "차례"],
                  ["build", "매입·건설"],
                  ["routes", "전용기·노선"],
                  ["actions", "특수 칸"],
                  ["scoring", "최종 정산"],
                ]
              : [
                  ["setup", "준비"],
                  ["turn", "차례"],
                  ["actions", "특수 행동"],
                  ["scoring", "승패"],
                  ["example", "예시"],
                ]
            ).map(([section, label]) => (
              <button key={section} type="button" onClick={() => jump(section)}>
                {label}
              </button>
            ))}
          </nav>
        )}
        <article
          ref={body}
          className="ruleBody"
          tabIndex={0}
          aria-label="게임 규칙 본문"
        >
          {isNewMarket ? (
            <Suspense fallback={<p role="status">게임 방법 여는 중…</p>}>
              <NightGuide />
            </Suspense>
          ) : entry ? (
            <>
              <div className="ruleObjective">
                <strong>이렇게 이겨요</strong>
                <p>{entry.objective}</p>
              </div>
              <List index="setup" title="준비" items={entry.setup} />
              <List index="turn" title="내 차례" items={entry.turn} />
              <List
                index="actions"
                title="특수 행동과 제한"
                items={entry.actions}
              />
              <List index="scoring" title="승패와 동률" items={entry.scoring} />
              <div className="ruleExample">
                <h3 data-rule-section="example" tabIndex={-1}>
                  예시
                </h3>
                <p>{entry.example}</p>
              </div>
            </>
          ) : (
            <>
              <div className="ruleObjective">
                <strong>{g.name}</strong>
                <p>{g.tag}</p>
              </div>
              <List title="게임 규칙" items={g.rules} />
            </>
          )}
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
