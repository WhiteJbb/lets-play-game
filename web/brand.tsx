import type { MouseEventHandler } from "react";

export function Brand({
  onHome,
}: { onHome?: MouseEventHandler<HTMLAnchorElement> } = {}) {
  const mark = (
    <>
      <span className="clubMark" aria-hidden="true">
        <span>05</span>
      </span>
      <strong>
        TABLE <span>NO.</span> 5
      </strong>
    </>
  );
  return onHome ? (
    <a
      className="clubBrand brandHome"
      href="/"
      rel="noopener"
      aria-label="TABLE NO. 5 메인페이지"
      onClick={onHome}
    >
      {mark}
    </a>
  ) : (
    <div className="clubBrand" aria-label="TABLE NO. 5">
      {mark}
    </div>
  );
}
