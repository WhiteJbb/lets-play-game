import {
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import type {
  JourneyCityCard,
  JourneyPending,
} from "../shared/journey-city.ts";
import "./journey-decision-cards.css";

const files = import.meta.glob<string>("./media/journey-cards/*.webp", {
  eager: true,
  import: "default",
  query: "?url",
});
const money = (value: number) => `${value.toLocaleString("ko-KR")}만 원`;

export function JourneyCardArtwork({
  kind,
  definitionId,
  title = "",
}: {
  kind: string;
  definitionId?: string;
  title?: string;
}) {
  const stem =
    kind === "back"
      ? "card-back"
      : (kind === "job" || kind === "home") && definitionId
        ? kind + "-" + definitionId
        : kind === "investment" ||
            kind === "finance" ||
            /급여|월급|자금|투자|예금|펀드|보너스|회수/.test(title)
          ? "moment-finance"
          : kind === "family" || /결혼|배우자|아기|쌍둥이|가족|자녀/.test(title)
            ? "moment-family"
            : "moment-event";
  const src = files[`./media/journey-cards/${stem}.webp`];
  return (
    <span
      className="journeyCardArtwork"
      data-journey-art={stem}
      aria-hidden="true"
    >
      {src ? (
        <img src={src} alt="" width={384} height={240} decoding="async" />
      ) : (
        <i className="journeyCardArtworkInlay">{kind === "back" ? "✥" : ""}</i>
      )}
    </span>
  );
}

export function JourneyDecisionCards({
  decision,
  currentJob,
  wallet,
  locked,
  legal,
  choose,
  moveFocus,
}: {
  decision: JourneyPending;
  currentJob?: JourneyCityCard;
  wallet: number;
  locked: boolean;
  legal: ReadonlySet<string>;
  choose: (key: string) => void;
  moveFocus: (event: KeyboardEvent<HTMLElement>) => void;
}) {
  const heading = useId();
  const note = useId();
  const gallery = useRef<HTMLDivElement>(null);
  const [affordableOnly, setAffordableOnly] = useState(false);
  const job = decision.kind === "job";
  const reveal = decision.kind === "job-reveal";
  const confirm = decision.options[0];
  const pass = decision.options.find(
    (option) => option.id === (job ? "later" : "skip"),
  );
  const offer = decision.options.filter((option) => option !== pass);
  const affordable = offer.filter((option) => !option.blocked);
  const homes = affordableOnly ? affordable : offer;
  const filterHomes = (only: boolean) => {
    setAffordableOnly(only);
    gallery.current?.scrollTo({ top: 0 });
  };
  const enabled = (option: JourneyPending["options"][number]) =>
    !locked && !option.blocked && legal.has(option.key);
  return (
    <section
      data-journey-decision={decision.kind}
      className="journeyDecisionCards"
      aria-labelledby={heading}
      aria-describedby={note}
      onKeyDown={moveFocus}
    >
      <header>
        <h3 id={heading}>{decision.title}</h3>
        <p id={note}>
          {job ? (
            `이 진로의 카드 ${offer.length}장 · 뒷면 한 장을 뒤집어 직업과 급여를 확정하세요.`
          ) : reveal ? (
            "뽑은 직업이 내 카드에 들어왔어요."
          ) : (
            <>
              내 현금 <strong>{money(wallet)}</strong>
            </>
          )}
        </p>
      </header>
      {job ? (
        <div
          className="journeyCareerFan"
          data-size={offer.length}
          role="group"
          aria-label="섞인 직업 카드"
          style={{ "--fan-count": offer.length } as CSSProperties}
        >
          {offer.map((option, index) => (
            <button
              type="button"
              className="journeyCareerBack"
              key={option.key}
              data-journey-command
              data-journey-choice={option.key}
              aria-label={option.label}
              disabled={!enabled(option)}
              onClick={() => choose(option.key)}
              style={
                {
                  "--fan-tilt": `${Math.max(-13, Math.min(13, (index - (offer.length - 1) * 0.5) * 3))}deg`,
                  "--fan-lift": `${Math.abs(index - (offer.length - 1) * 0.5) * 3}px`,
                  "--fan-tight-tilt": `${((index % 5) - Math.min(4, offer.length - 1 - 5 * Math.floor(index / 5)) * 0.5) * 5}deg`,
                } as CSSProperties
              }
            >
              <JourneyCardArtwork kind="back" />
              <span aria-hidden="true">
                <strong>{index + 1}</strong>
              </span>
            </button>
          ))}
        </div>
      ) : reveal ? (
        <>
          {currentJob && (
            <article className="journeyCareerReveal" aria-label="확정된 직업">
              <JourneyCardArtwork
                kind="job"
                definitionId={currentJob.definitionId}
              />
              <div>
                <h4>{currentJob.title}</h4>
                <p>
                  급여 <strong>{money(currentJob.amount ?? 0)}</strong>
                </p>
              </div>
            </article>
          )}
          {confirm && (
            <button
              type="button"
              className="journeyDecisionPass journeyDecisionConfirm"
              data-journey-command
              data-journey-choice={confirm.key}
              disabled={!enabled(confirm)}
              onClick={() => choose(confirm.key)}
            >
              {confirm.label}
            </button>
          )}
        </>
      ) : (
        <>
          <div className="journeyHouseBrowse">
            <div role="group" aria-label="주택 목록 필터">
              <button
                type="button"
                aria-pressed={!affordableOnly}
                onClick={() => filterHomes(false)}
              >
                전체 <b>{offer.length}</b>
              </button>
              <button
                type="button"
                aria-pressed={affordableOnly}
                onClick={() => filterHomes(true)}
              >
                살 수 있는 집 <b>{affordable.length}</b>
              </button>
            </div>
            {homes.length > 3 && <span>아래로 내려 더 보기</span>}
          </div>
          <div
            className="journeyHouseChoices"
            ref={gallery}
            role="group"
            aria-label={
              affordableOnly ? "구매 가능한 주택 목록" : "전체 주택 목록"
            }
          >
            {homes.length === 0 && (
              <p className="journeyHouseEmpty" role="status">
                지금 현금으로 살 수 있는 집은 없어요. 전체 목록을 둘러보거나
                이번에는 지나갈 수 있어요.
              </p>
            )}
            {homes.map((option) => {
              const price = -(option.cash ?? 0);
              const balance = wallet - price;
              return (
                <article
                  key={option.key}
                  className="journeyHouseFace"
                  data-affordable={balance >= 0}
                >
                  <JourneyCardArtwork kind="home" definitionId={option.id} />
                  <div>
                    <h4>{option.label}</h4>
                    <dl>
                      <div>
                        <dt>가격</dt>
                        <dd>{money(price)}</dd>
                      </div>
                      <div>
                        <dt>{balance >= 0 ? "사고 남는 돈" : "부족한 돈"}</dt>
                        <dd>{money(Math.abs(balance))}</dd>
                      </div>
                    </dl>
                    {option.homeSale && (
                      <p>
                        은퇴 매각가 {option.homeSale[0].toLocaleString("ko-KR")}{" "}
                        ~ {money(option.homeSale[1])}
                      </p>
                    )}
                    <button
                      type="button"
                      aria-label={
                        option.label + (balance < 0 ? " · 현금 부족" : " 사기")
                      }
                      data-journey-command
                      data-journey-choice={option.key}
                      disabled={!enabled(option)}
                      onClick={() => choose(option.key)}
                    >
                      {balance >= 0 ? "이 집 사기" : "현금 부족"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
      {pass && (
        <button
          type="button"
          className="journeyDecisionPass"
          data-journey-command
          data-journey-choice={pass.key}
          disabled={!enabled(pass)}
          onClick={() => choose(pass.key)}
        >
          {pass.label}
        </button>
      )}
    </section>
  );
}
