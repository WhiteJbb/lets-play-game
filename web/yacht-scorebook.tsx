import {
  useEffect,
  useState,
  useId,
  type CSSProperties,
  type Ref,
} from "react";
import { Check, ChevronDown, Minus, PencilLine } from "lucide-react";
import { YACHT_UPPER_TARGET } from "../shared/games.ts";
import type { Snapshot, Table } from "../shared/games.ts";
import "./yacht-scorebook.css";
import { ConfirmAction } from "./confirm-action.tsx";

export function YachtScorebook({
  t,
  s,
  move,
  locked,
  open,
  toggle,
  headingRef,
}: {
  t: Table;
  s: Snapshot;
  move: (key: string) => void;
  locked: boolean;
  open: boolean;
  toggle: () => void;
  headingRef: Ref<HTMLButtonElement>;
}) {
  const sheet = t.sheet!;
  const tableId = useId();
  const [zero, setZero] = useState<{ key: string; label: string } | null>(null);
  useEffect(() => {
    if (
      zero &&
      (locked || !t.moves.some((m) => m.key === zero.key && m.label === "0"))
    )
      setZero(null);
  }, [locked, t.moves, zero]);
  const moves = new Map(
    t.moves
      .filter(({ key }) => key.startsWith("score:"))
      .map((m) => [m.key, m]),
  );
  const column = (i: number) => ({
    "data-you": i === s.me || undefined,
    "data-turn": (!t.result && i === t.turn) || undefined,
  });
  const rowFor = (label: string, j: number) => {
    const action = moves.get("score:" + j);
    return (
      <tr key={j} data-score-row>
        <th scope="row">{label}</th>
        {sheet.rows.map((row, i) => {
          const candidate = i === s.me ? action : undefined;
          return (
            <td
              key={i}
              {...column(i)}
              data-score-state={
                candidate ? "candidate" : row[j] === null ? "empty" : "recorded"
              }
            >
              {candidate ? (
                <button
                  type="button"
                  disabled={locked}
                  aria-label={label + " " + candidate.label + "점"}
                  data-zero={candidate.label === "0" || undefined}
                  onClick={() => {
                    if (candidate.label === "0")
                      setZero({ key: candidate.key, label });
                    else move(candidate.key);
                  }}
                >
                  <PencilLine size={13} aria-hidden="true" /> {candidate.label}
                </button>
              ) : row[j] !== null ? (
                <span className="scoreCommitted">
                  <Check size={12} aria-hidden="true" /> {row[j]}
                  <span className="scoreSrOnly">점 기록됨</span>
                </span>
              ) : (
                <span className="scoreEmpty">
                  <span aria-hidden="true">—</span>
                  <span className="scoreSrOnly">아직 기록하지 않음</span>
                </span>
              )}
            </td>
          );
        })}
      </tr>
    );
  };
  return (
    <section
      className={"sheet yachtScorebook " + (!open ? "collapsed" : "")}
      style={{ "--score-seats": s.players.length } as CSSProperties}
      aria-label="요트 다이스 점수판"
    >
      <button
        className="sheetHead"
        ref={headingRef}
        type="button"
        aria-expanded={open}
        aria-controls={tableId}
        onClick={toggle}
      >
        <span className="scoreTitle">
          <strong>점수판</strong>
          <small>
            {t.result
              ? "최종 기록"
              : moves.size
                ? "기록할 점수를 골라요"
                : "12개 항목"}
          </small>
        </span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      {open && (
        <>
          <div className="scoreLegend" aria-label="점수판 표시">
            <span>
              <PencilLine size={12} aria-hidden="true" /> 기록 가능
            </span>
            <span>
              <Check size={12} aria-hidden="true" /> 기록됨
            </span>
            <span>
              <Minus size={12} aria-hidden="true" /> 빈 칸
            </span>
          </div>
          <div
            className="sheetBody"
            id={tableId}
            role={s.players.length > 3 ? "region" : undefined}
            aria-label={
              s.players.length > 3 ? "플레이어 열 가로 스크롤" : undefined
            }
            tabIndex={s.players.length > 3 ? 0 : undefined}
          >
            <table aria-label="플레이어별 점수표">
              {/* Column sizing belongs to columns, not sticky row headers. */}
              <colgroup>
                <col style={{ width: "var(--score-label-width)" }} />
                {s.players.map((_, i) => (
                  <col key={i} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">조합</th>
                  {s.players.map((p, i) => (
                    <th
                      scope="col"
                      key={i}
                      {...column(i)}
                      title={p.name}
                      aria-label={
                        p.name +
                        (i === s.me ? " (나)" : "") +
                        (!t.result && t.turn === i ? " · 현재 차례" : "")
                      }
                    >
                      {i === s.me ? "나" : p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="scoreGroup">
                  <th scope="rowgroup" colSpan={s.players.length + 1}>
                    상단 <small>숫자 1–6</small>
                  </th>
                </tr>
                {sheet.labels.slice(0, 6).map(rowFor)}
                <tr className="scoreSummary">
                  <th scope="row">상단 소계</th>
                  {sheet.upper.map(({ subtotal }, i) => (
                    <td key={i} {...column(i)}>
                      {subtotal}
                    </td>
                  ))}
                </tr>
                <tr className="scoreSummary scoreBonus">
                  <th scope="row">
                    상단 보너스 <small>{YACHT_UPPER_TARGET}점부터</small>
                  </th>
                  {sheet.upper.map(({ subtotal, bonus }, i) => (
                    <td key={i} {...column(i)} data-bonus={bonus > 0}>
                      {bonus > 0 ? (
                        "+" + bonus
                      ) : (
                        <span
                          className="scoreProgress"
                          role="meter"
                          aria-label="상단 보너스 목표"
                          aria-valuemin={0}
                          aria-valuenow={subtotal}
                          aria-valuemax={YACHT_UPPER_TARGET}
                          aria-valuetext={
                            subtotal + "점 / 목표 " + YACHT_UPPER_TARGET + "점"
                          }
                        >
                          {subtotal}/{YACHT_UPPER_TARGET}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              </tbody>
              <tbody>
                <tr className="scoreGroup">
                  <th scope="rowgroup" colSpan={s.players.length + 1}>
                    하단 <small>주사위 조합</small>
                  </th>
                </tr>
                {sheet.labels.slice(6).map((label, i) => rowFor(label, i + 6))}
              </tbody>
              <tfoot>
                <tr className="scoreTotal">
                  <th scope="row">합계</th>
                  {t.stats.map((p, i) => (
                    <td key={i} {...column(i)}>
                      {p.value}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
      {zero && (
        <ConfirmAction
          context="점수 기록"
          heading={zero.label + "에 0점을 기록할까요?"}
          detail="이 항목을 0점으로 채우고 차례를 마칩니다. 기록한 항목은 다시 사용할 수 없어요."
          action="0점 기록"
          cancelLabel="다른 항목 보기"
          busy={locked || !moves.has(zero.key)}
          close={() => setZero(null)}
          accept={() => {
            if (!locked && moves.get(zero.key)?.label === "0") {
              const key = zero.key;
              setZero(null);
              move(key);
            }
          }}
        />
      )}
    </section>
  );
}
