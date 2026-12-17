import { useId, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Snapshot, Table } from "../shared/games.ts";
import {
  JOURNEY_YEARS,
  JOURNEY_TUITION,
  journeyChapter,
  journeyChapters,
  journeyKinds,
  journeyStops,
} from "../shared/journey.ts";
import type {
  JourneyKind,
  JourneyOption,
  JourneyPlayer,
  JourneyView,
} from "../shared/journey.ts";
import type { ActiveCue } from "./cues.ts";
import { MovingPiece } from "./table-motion.tsx";
import "./journey-board.css";
import chapterOne from "./media/journey/journey-start.webp";
import chapterTwo from "./media/journey/journey-growth.webp";
import chapterThree from "./media/journey/journey-dusk.webp";

const chapterArtwork = [chapterOne, chapterTwo, chapterThree];

const seatColors = ["#18594f", "#973d34", "#563f79", "#2e527e", "#785009"];
const role = (p: JourneyPlayer, year: number) =>
  p.path === "study"
    ? year < 3
      ? "배우는 중"
      : "전문 일을 시작했어요"
    : p.path === "field"
      ? "현장에서 일해요"
      : "출발을 앞두고 있어요";
const signed = (n: number) => (n > 0 ? `+${n}` : "−" + Math.abs(n));
const delta = (d: JourneyOption["effect"]) =>
  [
    d.funds && `자금 ${signed(d.funds)}`,
    d.skill && `역량 ${signed(d.skill)}`,
    d.memory && `추억 ${signed(d.memory)}`,
    d.promotion && "다음 해부터 급여 +1",
  ]
    .filter(Boolean)
    .join(" · ");

const steps = journeyChapters.map((_, c) =>
  journeyStops.flatMap((k, i) =>
    journeyChapter(i) === c ? [{ index: i, kind: k }] : [],
  ),
);
const routeHeights = [
  [52, 60, 61, 47, 44, 52, 53, 43, 50, 61, 51],
  [55, 58, 62, 54, 43, 47, 57, 58, 43, 48],
  [58, 60, 48, 45, 52, 58, 52, 43, 48, 55],
];

function MilestoneIcon({ kind }: { kind: JourneyKind }) {
  return (
    <span className="mileIcon" data-story={kind} aria-hidden="true">
      {journeyKinds[kind].mark}
    </span>
  );
}

function StopMap({
  stage,
  selected,
  activeStop,
  s,
  data,
  cue,
}: {
  stage: number;
  selected: boolean;
  activeStop: number;
  s: Snapshot;
  data: JourneyView;
  cue?: ActiveCue;
}) {
  const id = `mile-strip-${stage}`;
  const coords = steps[stage].map((_, i) => [
    8 + (i * 84) / (steps[stage].length - 1),
    routeHeights[stage][i],
  ]);
  return (
    <section
      className="mileStrip"
      id={id}
      aria-label={journeyChapters[stage]}
      data-stage={stage}
      data-selected={selected}
    >
      <img
        src={chapterArtwork[stage]}
        className="mileArtwork"
        loading="lazy"
        decoding="async"
        alt=""
      />
      <header>
        <span>0{stage + 1}</span>
        <strong>{journeyChapters[stage]}</strong>
      </header>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="mileLine"
        aria-hidden="true"
      >
        <polyline
          points={coords.map(([x, y]) => `${x},${y}`).join(" ")}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {steps[stage].map(({ index, kind }, i) => {
        const [x, y] = coords[i];
        const visitors = data.people.flatMap((p, seat) =>
          p.position === index ? [seat] : [],
        );
        return (
          <div
            className="mileStop"
            key={index}
            style={{ left: x + "%", top: y + "%" }}
            data-motion-square={`journey-${index}`}
            data-current={activeStop === index}
            aria-label={`${index === 0 ? "출발점" : `${index}번째 정류장 · ${journeyKinds[kind].name}`}${visitors.length ? ` · ${visitors.map((seat) => s.players[seat].name).join(", ")}` : ""}`}
          >
            <MilestoneIcon kind={kind} />
            {!!visitors.length && (
              <div className="mileMarkers">
                {visitors.map((seat) => (
                  <MovingPiece
                    key={seat}
                    kind={
                      cue?.kind === "roll" &&
                      data.last?.actor === seat &&
                      index === data.last.to
                        ? "pawn"
                        : undefined
                    }
                    from={data.last ? `journey-${data.last.from}` : undefined}
                    to={`journey-${index}`}
                  >
                    <span
                      className="milePawn"
                      data-mine={s.me === seat}
                      style={
                        { "--seat-ink": seatColors[seat] } as CSSProperties
                      }
                      aria-hidden="true"
                    >
                      {seat + 1}
                    </span>
                  </MovingPiece>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

function Spinner({ roll, spinning }: { roll?: number; spinning?: number }) {
  const degrees = ((roll ?? 1) - 1) * 90;
  return (
    <div
      className="mileSpinner"
      role="img"
      aria-label={roll ? `룰렛 결과 ${roll}칸` : "1부터 4까지 있는 길 룰렛"}
    >
      <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
        <circle
          cx="60"
          cy="60"
          r="57"
          fill="#c39457"
          stroke="#795734"
          strokeWidth="3"
        />
        <circle cx="60" cy="60" r="50" fill="#f4daa8" />
        <path
          d="M60 60L25 25a49.5 49.5 0 0 1 70 0ZM60 60l35 35a49.5 49.5 0 0 1-70 0Z"
          fill="#405f50"
        />
        <path
          d="M60 60L95 25a49.5 49.5 0 0 1 0 70ZM60 60L25 95a49.5 49.5 0 0 1 0-70Z"
          fill="#d6a460"
        />
        <g
          className="mileSpinnerDigits"
          textAnchor="middle"
          dominantBaseline="middle"
        >
          <text x="60" y="22">
            1
          </text>
          <text x="98" y="60">
            2
          </text>
          <text x="60" y="98">
            3
          </text>
          <text x="22" y="60">
            4
          </text>
        </g>
        <g
          key={spinning ?? "rest"}
          className="mileNeedle"
          data-spinning={spinning !== undefined}
          style={{ "--sector": `${degrees}deg` } as CSSProperties}
        >
          <path
            d="M60 27l5 34-5 9-5-9Z"
            fill="#a14936"
            stroke="#56291d"
            strokeWidth="1.5"
          />
          <circle
            cx="60"
            cy="60"
            r="5"
            fill="#fff0c4"
            stroke="#5f482d"
            strokeWidth="1.8"
          />
        </g>
      </svg>
    </div>
  );
}

function Passport({
  person,
  name,
  year,
  finished,
}: {
  person: JourneyPlayer;
  name: string;
  year: number;
  finished: boolean;
}) {
  return (
    <details className="milePassport" open={finished || undefined}>
      <summary>
        <span>{name} 님의 기록</span>
        <strong>{person.score}점</strong>
      </summary>
      <div className="milePassportBody">
        <p>
          {role(person, year)}
          {person.pay ? ` · 연간 급여 ${person.pay}` : ""}
        </p>
        <dl>
          <div>
            <dt>자금</dt>
            <dd>{person.funds}</dd>
          </div>
          <div>
            <dt>역량</dt>
            <dd>{person.skill}</dd>
          </div>
          <div>
            <dt>추억</dt>
            <dd>{person.memory}</dd>
          </div>
          <div>
            <dt>배지</dt>
            <dd>{person.badges}</dd>
          </div>
        </dl>
        <small>자금 + 역량×2 + 추억×2 + 배지×3</small>
      </div>
    </details>
  );
}

export default function JourneyBoard({
  t,
  s,
  move,
  locked,
  cue,
}: {
  t: Table;
  s: Snapshot;
  move: (key: string) => void;
  locked: boolean;
  cue?: ActiveCue;
}) {
  const data = t.journey!;
  const actor = s.players[t.turn];
  const choiceHint = useId();
  const tabs = useRef<HTMLDivElement>(null);
  const [browsing, chooseChapter] = useState<{
    edition?: number;
    chapter: number;
  }>();
  const heldChapter =
    browsing && browsing.edition === s.boardVersion
      ? browsing.chapter
      : undefined;
  const focusSeat = t.result ? (data.last?.actor ?? t.turn) : t.turn;
  const activeStop = data.people[focusSeat].position;
  const activeChapter = journeyChapter(activeStop);
  const selected = heldChapter ?? activeChapter;
  const activeDescription =
    activeStop === 0
      ? "출발점"
      : `${activeStop}번째 정류장 · ${journeyKinds[journeyStops[activeStop]].name}`;
  const mine = !t.result && s.me === t.turn;
  const available = (key: string) =>
    !locked && t.moves.some((a) => a.key === key);
  return (
    <div
      className="journeyBoard"
      data-phase={data.phase}
      aria-label="열 해의 인생 여정"
    >
      <div
        className="mileYear"
        aria-label={`${data.year}년차, 총 ${JOURNEY_YEARS}년`}
      >
        <span>해를 따라</span>
        <div aria-hidden="true">
          {Array.from({ length: JOURNEY_YEARS }, (_, i) => (
            <i
              key={i}
              data-year={i + 1}
              data-now={i + 1 === data.year}
              data-past={i + 1 < data.year}
            >
              {i + 1}
            </i>
          ))}
        </div>
        <strong>{t.result ? "기록 마감" : `${data.year}년차`}</strong>
      </div>
      <div className="mileAction" aria-label="이번 해 조작">
        {data.phase === "origin" ? (
          <div className="mileStart">
            <div>
              <small>출발</small>
              <h3>
                {mine
                  ? "첫 길을 고르세요"
                  : `${actor.name} 님이 첫 길을 골라요`}
              </h3>
            </div>
            <div className="mileOrigins">
              <button
                type="button"
                aria-label="바로 일 시작"
                aria-describedby={choiceHint + "-work"}
                disabled={!available("origin:field")}
                onClick={() => move("origin:field")}
              >
                <MilestoneIcon kind="work" />
                <strong>바로 일 시작</strong>
                <small id={choiceHint + "-work"}>첫해부터 해마다 급여 4</small>
              </button>
              <button
                type="button"
                aria-label="공부하고 일 시작"
                aria-describedby={choiceHint + "-study"}
                disabled={!available("origin:study")}
                onClick={() => move("origin:study")}
              >
                <MilestoneIcon kind="learn" />
                <strong>공부하고 일 시작</strong>
                <small id={choiceHint + "-study"}>
                  교육비 {JOURNEY_TUITION} · 역량 +2
                  <br />첫 2년은 급여 없음 · 3년차부터 급여 5
                </small>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="mileWheel">
              <Spinner
                roll={data.last?.roll}
                spinning={cue?.kind === "roll" ? cue.id : undefined}
              />
              {data.last && (
                <div className="mileLastMove">
                  {(data.phase === "travel" || t.result) && (
                    <span>지난 이동</span>
                  )}
                  <small>
                    {s.players[data.last.actor].name} 님 · {data.last.roll}칸
                    {data.last.pay > 0 && ` · 자금 +${data.last.pay}`}
                  </small>
                </div>
              )}
              {data.phase === "travel" && mine && (
                <button
                  className="mileGo"
                  type="button"
                  disabled={!available("roll")}
                  onClick={() => move("roll")}
                >
                  길 룰렛 돌리기
                </button>
              )}
            </div>
            {data.event ? (
              <article className="mileStory" data-story={data.event.kind}>
                <header>
                  <MilestoneIcon kind={data.event.kind} />
                  <div>
                    <small>{journeyKinds[data.event.kind].name} 정류장</small>
                    <h3>{data.event.title}</h3>
                  </div>
                </header>
                <p>{data.event.text}</p>
                {mine ? (
                  <div className="mileOptions">
                    {data.event.choices.map((o) => (
                      <button
                        type="button"
                        key={o.key}
                        aria-label={o.text}
                        aria-describedby={
                          choiceHint + "-" + o.key.replace(":", "-")
                        }
                        disabled={!available(o.key)}
                        onClick={() => move(o.key)}
                      >
                        <strong>{o.text}</strong>
                        <small id={choiceHint + "-" + o.key.replace(":", "-")}>
                          {delta(o.effect)}
                          {o.blocked && (
                            <span className="mileBlocked">{o.blocked}</span>
                          )}
                        </small>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mileWaiting">{actor.name} 님이 선택해요.</p>
                )}
              </article>
            ) : (
              <article className="mileStory" data-story="rest">
                <header>
                  <MilestoneIcon kind="rest" />
                  <div>
                    <small>{t.result ? "정산" : "내년으로"}</small>
                    <h3>
                      {t.result
                        ? "여정 마감"
                        : mine
                          ? "다음 정류장으로 떠나요"
                          : `${actor.name} 님이 출발할 차례예요`}
                    </h3>
                  </div>
                </header>
                <p>
                  {t.result
                    ? "기록장에서 자금, 역량, 추억과 모은 배지를 확인하세요."
                    : "룰렛을 돌리면 1~4칸 이동해요. 올해 정류장에 어떤 이야기가 있을까요?"}
                </p>
              </article>
            )}
          </>
        )}
      </div>
      <div className="mileAtlas">
        <div className="mileLocation">
          <span>
            <strong>
              {t.result
                ? "마지막 이동"
                : mine
                  ? "내 위치"
                  : `${actor.name} 님 위치`}
            </strong>
            <span>
              {journeyChapters[activeChapter]} · {activeDescription}
            </span>
          </span>
          {heldChapter !== undefined && (
            <button
              type="button"
              onClick={() => {
                chooseChapter(undefined);
                tabs.current
                  ?.querySelector<HTMLElement>(
                    `[data-mile-tab="${activeChapter}"]`,
                  )
                  ?.focus({ preventScroll: true });
              }}
            >
              진행 위치 따라가기
            </button>
          )}
        </div>
        <div
          className="mileTabs"
          role="group"
          aria-label="지도의 구간"
          ref={tabs}
        >
          {journeyChapters.map((title, i) => (
            <button
              type="button"
              key={title}
              data-mile-tab={i}
              aria-pressed={selected === i}
              aria-controls={`mile-strip-${i}`}
              onClick={() =>
                chooseChapter({ edition: s.boardVersion, chapter: i })
              }
            >
              {i + 1}. {title}
            </button>
          ))}
        </div>
        <div className="mileStrips">
          {journeyChapters.map((name, i) => (
            <StopMap
              key={name}
              stage={i}
              selected={selected === i}
              activeStop={activeStop}
              s={s}
              data={data}
              cue={cue}
            />
          ))}
        </div>
        <div className="mileLegend" aria-label="정류장 표식">
          {Object.entries(journeyKinds).map(([kind, { name }]) => (
            <span key={kind}>
              <MilestoneIcon kind={kind as JourneyKind} /> {name}
            </span>
          ))}
        </div>
      </div>
      <Passport
        person={data.people[s.me]}
        name={s.players[s.me].name}
        year={data.year}
        finished={!!t.result}
      />
    </div>
  );
}
