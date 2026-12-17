import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { catalog, ids } from "../shared/games.ts";
import type { Id } from "../shared/games.ts";
import { books } from "./rulebook-content.ts";
import { seats } from "./rules.tsx";
import "./rulebook.css";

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
}: {
  game: Id;
  close: () => void;
  inPlay: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLElement>(null);
  const headingId = useId();
  const g = catalog[game];
  const entry = books[game];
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
            <p>
              게임 방법{" "}
              <span aria-hidden="true">
                · {String(ids.indexOf(game) + 1).padStart(2, "0")}
              </span>
            </p>
            <h2 id={headingId}>{g.name}</h2>
            <span className="ruleCategory">
              {g.kind} · {seats(game)}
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
        {entry && (
          <nav className="ruleContents" aria-label="룰북 목차">
            {[
              ["setup", "준비"],
              ["turn", "차례"],
              ["actions", "특수 행동"],
              ["scoring", "승패"],
              ["example", "예시"],
            ].map(([section, label]) => (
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
          {entry ? (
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
          <span>
            {inPlay
              ? "팝업을 읽는 동안에도 게임은 계속돼요."
              : "TABLE NO. 5의 현재 플레이 기준"}
          </span>
          <button type="button" className="sheetAction" onClick={close}>
            {inPlay ? "테이블로 돌아가기" : "닫기"}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
