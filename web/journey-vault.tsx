import type { ReactNode } from "react";
import { JOURNEY_COSTS } from "../shared/journey-city.ts";
import { useEffect, useRef, useState } from "react";
import { JourneyPhysicalCard } from "./journey-event-card.tsx";
import "./journey-vault.css";

type Mode = "cards" | "settlement" | "passengers";
type Card = {
  id: string;
  owner: number;
  definitionId?: string;
  title: string;
  description: string;
  kind: string;
  zone: "table" | "hand" | "album";
  status: string;
  acquiredTurn: number;
  cell: string;
  choice?: string;
  amount?: number;
  retirementValue?: number;
  useKey?: string;
};
type Player = {
  seat: number;
  position: string;
  cash: number;
  carSeats: number;
  handCount: number;
  home?: { title: string; sale: readonly [number, number] };
  passengers: readonly {
    id: string;
    role: "driver" | "spouse" | "child";
    seat: number;
    eventId?: string;
  }[];
  branchHistory: readonly { segment: number; lane: "A" | "B" }[];
  representative?: readonly { title: string; cell: string }[];
  settlement?: {
    childCount?: number;
    childBonus?: number;
    eventCount?: number;
    eventBonus?: number;
    arrivalOrder?: number;
    arrivalBonus?: number;
    cash: number;
    homeSale: number;
    bonus: number;
    debt: number;
    net: number;
  };
};
type Props = {
  mode: Mode;
  close: () => void;
  view: { players: readonly Player[]; cards: readonly Card[] };
  names: readonly string[];
  viewerSeat: number;
  passengerSeat?: number;
  legal: ReadonlySet<string>;
  locked: boolean;
  allDone: boolean;
  initialCard?: string;
  onUse: (key: string) => void;
  onCards?: () => void;
  onJump: (cell: string) => void;
  onNext?: () => void;
  nextDisabled?: boolean;
  rankContent?: ReactNode;
  onBack?: () => void;
  portrait?: string;
  portraitLoading?: boolean;
  rankSeat: number;
  onRankSeat: (seat: number) => void;
};
const topics = {
  table: "펼친 카드",
  hand: "손패",
  album: "인생 앨범",
  all: "전체",
} as const;
const states: Record<string, string> = {
  active: "유효",
  stored: "보관 중",
  applied: "적용됨",
  closed: "종료",
  used: "사용함",
};
const kinds: Record<string, string> = {
  job: "직업",
  home: "주택",
  investment: "투자 증서",
  event: "사건",
  keepsake: "기념 카드",
};
const destinations = [
  ["바로 취업", "대학가"],
  ["현장 파견", "야간 수업"],
  ["혼자 살기", "결혼식장"],
  ["동네 작업실", "가족 공원"],
  ["직장 유지", "창업 거리"],
  ["정기 예금", "지역 펀드"],
  ["은퇴 산책로", "마지막 프로젝트"],
];
const people = { driver: "운전자", spouse: "배우자", child: "아이" };
const currency = (value: number) => `${value.toLocaleString("ko-KR")}만 원`;
export function JourneyVault({
  mode,
  close,
  view,
  names,
  viewerSeat,
  passengerSeat,
  legal,
  locked,
  allDone,
  initialCard,
  onUse,
  onCards,
  onJump,
  onNext,
  nextDisabled,
  rankContent,
  onBack,
  portrait,
  portraitLoading,
  rankSeat,
  onRankSeat,
}: Props) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [tab, setTab] = useState<keyof typeof topics>("all");
  const [selected, setSelected] = useState<string | undefined>(initialCard);
  useEffect(() => {
    const node = dlg.current;
    const previous = document.activeElement;
    node?.showModal();
    setModalVisible(node?.open === true);
    return () => {
      node?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, []);
  const mine = view.cards.filter((card) => card.owner === viewerSeat);
  const shown = mine.filter((card) => tab === "all" || card.zone === tab);
  const current = shown.find((c) => c.id === selected) ?? shown[0];
  const retired = view.players
    .filter((p) => p.settlement && (allDone || p.seat === viewerSeat))
    .sort((a, b) => b.settlement!.net - a.settlement!.net || a.seat - b.seat);
  const subject = retired.find((p) => p.seat === rankSeat) ?? retired[0];
  const ownSettlement = subject?.seat === viewerSeat;
  const investments = ownSettlement
    ? mine.filter(
        (card) => card.kind === "investment" && card.status === "closed",
      )
    : [];
  const party = view.players.find(
    (p) => p.seat === (passengerSeat ?? viewerSeat),
  );
  const nominate = (cell: string) => {
    close();
    onJump(cell);
  };
  const passengers = (p: Player) => (
    <ol className="journeyVaultSeats">
      {Array.from({ length: p.carSeats }, (_, seat) => {
        const rider = p.passengers.find((x) => x.seat === seat);
        return (
          <li key={seat} data-role={rider?.role ?? "empty"}>
            <i aria-hidden="true" />
            <span>{rider ? people[rider.role] : "빈 좌석"}</span>
          </li>
        );
      })}
    </ol>
  );
  return (
    <dialog
      ref={dlg}
      className="journeyVault"
      data-mode={mode}
      data-final-outcome={(mode === "settlement" && allDone) || undefined}
      aria-labelledby="journey-vault-heading"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2 id="journey-vault-heading">
          {mode === "cards"
            ? "내 카드"
            : mode === "settlement"
              ? "은퇴 정산"
              : "탑승 기록"}
        </h2>
        <button type="button" aria-label="닫기" onClick={close} autoFocus>
          닫기
        </button>
      </header>
      {mode === "cards" && (
        <>
          <nav aria-label="카드 종류">
            {(Object.keys(topics) as (keyof typeof topics)[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() => {
                  setTab(key);
                  setSelected(undefined);
                }}
              >
                {topics[key]}{" "}
                {mine.filter((c) => key === "all" || c.zone === key).length}
              </button>
            ))}
          </nav>
          {!current ? (
            <p className="journeyVaultEmpty">이곳에 놓인 카드가 아직 없어요.</p>
          ) : (
            <div className="journeyVaultLayout">
              <div className="journeyVaultDeck" aria-label="보유 카드">
                {shown.map((card) => (
                  <button
                    type="button"
                    key={card.id}
                    aria-pressed={current.id === card.id}
                    onClick={() => setSelected(card.id)}
                  >
                    <JourneyPhysicalCard
                      compact
                      kind={card.kind}
                      definitionId={card.definitionId}
                      title={card.title}
                      amount={card.amount}
                      retirementValue={card.retirementValue}
                      badge={kinds[card.kind] ?? "카드"}
                    />
                    <small className="journeyVaultCardState">
                      {states[card.status] ?? card.status}
                    </small>
                  </button>
                ))}
              </div>
              <article className="journeyVaultFace" aria-label="선택한 카드">
                <JourneyPhysicalCard
                  kind={current.kind}
                  definitionId={current.definitionId}
                  title={current.title}
                  description={current.description}
                  amount={current.amount}
                  retirementValue={current.retirementValue}
                  badge={kinds[current.kind] ?? "카드"}
                />
                <dl>
                  <div>
                    <dt>획득한 턴</dt>
                    <dd>{current.acquiredTurn}</dd>
                  </div>
                  {current.amount !== undefined && (
                    <div>
                      <dt>
                        {current.kind === "job"
                          ? "급여"
                          : current.kind === "home" &&
                              current.status === "closed"
                            ? "은퇴 매각"
                            : current.kind === "investment" &&
                                current.status === "closed"
                              ? "회수 금액"
                              : "확정 금액"}
                      </dt>
                      <dd>{currency(current.amount)}</dd>
                    </div>
                  )}
                  {current.choice && (
                    <div>
                      <dt>내가 고른 것</dt>
                      <dd>{current.choice}</dd>
                    </div>
                  )}
                </dl>
                <div className="journeyVaultActions">
                  {current.cell && (
                    <button
                      type="button"
                      onClick={() => nominate(current.cell)}
                    >
                      획득 장소 · {current.cell}
                    </button>
                  )}
                  {current.useKey && current.status === "stored" && (
                    <button
                      type="button"
                      disabled={locked || !legal.has(current.useKey)}
                      onClick={() => onUse(current.useKey!)}
                    >
                      카드 사용
                    </button>
                  )}
                </div>
              </article>
            </div>
          )}
        </>
      )}
      {mode === "passengers" && party && (
        <article>
          <h3>
            {names[party.seat] ?? "플레이어"} · {party.passengers.length}명
          </h3>
          {portrait && (
            <img
              className="journeyVaultPortrait"
              src={portrait}
              alt="현재 탑승객 모습"
            />
          )}
          {portraitLoading && (
            <small role="status">차 모형으로 사진을 만드는 중…</small>
          )}
          {passengers(party)}
          <ol className="journeyVaultLog">
            {party.passengers
              .filter((p) => p.eventId)
              .map((p) => (
                <li key={p.id}>{people[p.role]} 탑승</li>
              ))}
          </ol>
          <button type="button" onClick={() => nominate(party.position)}>
            지도에서 보기
          </button>
        </article>
      )}
      {mode === "settlement" &&
        (subject?.settlement ? (
          <>
            {allDone && (
              <div className="journeyFinalActions">
                {allDone && modalVisible && rankContent}
                {allDone && (
                  <button type="button" onClick={close}>
                    마지막 판 보기
                  </button>
                )}
                {onNext && allDone && (
                  <button
                    type="button"
                    disabled={nextDisabled}
                    onClick={onNext}
                  >
                    다시 하기
                  </button>
                )}
                {onBack && allDone && (
                  <button type="button" onClick={onBack}>
                    대기실로
                  </button>
                )}
              </div>
            )}
            {allDone && (
              <nav aria-label="최종 순위">
                {retired.map((p) => {
                  const place =
                    retired.findIndex(
                      (candidate) =>
                        candidate.settlement!.net === p.settlement!.net,
                    ) + 1;
                  const joint =
                    retired.filter(
                      (candidate) =>
                        candidate.settlement!.net === p.settlement!.net,
                    ).length > 1;
                  return (
                    <button
                      type="button"
                      key={p.seat}
                      aria-pressed={p.seat === subject.seat}
                      onClick={() => onRankSeat(p.seat)}
                    >
                      {joint ? "공동 " : ""}
                      {place}위 · {names[p.seat] ?? "플레이어"}
                    </button>
                  );
                })}
              </nav>
            )}
            <div className="journeyVaultLayout">
              <article className="journeyVaultFace">
                <h3>{names[subject.seat] ?? "플레이어"}의 순자산</h3>
                <dl>
                  {(
                    [
                      ["보유 현금", subject.settlement.cash],
                      ["주택 매각", subject.settlement.homeSale],
                      ["산책로 완주", subject.settlement.bonus],
                      [
                        `자녀 ${subject.settlement.childCount ?? 0}명 × ${JOURNEY_COSTS.childRetirement}만 원`,
                        subject.settlement.childBonus ?? 0,
                      ],
                      [
                        `완료 사건 ${subject.settlement.eventCount ?? 0}장 × ${JOURNEY_COSTS.eventRetirement}만 원`,
                        subject.settlement.eventBonus ?? 0,
                      ],
                      [
                        `${subject.settlement.arrivalOrder ?? ""}번째 은퇴 보너스`,
                        subject.settlement.arrivalBonus ?? 0,
                      ],
                      ["대출 상환", -Math.abs(subject.settlement.debt)],
                      ["최종 순자산", subject.settlement.net],
                    ] as const
                  ).map(([label, amount]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{currency(amount)}</dd>
                    </div>
                  ))}
                </dl>
                <p className="journeySettlementNote">
                  자녀·완료 사건·도착 순서 보상은 위 정산에서 한 번만 더해요.
                  운전자·배우자와 미사용 손패는 환전하지 않아요.
                </p>
                {subject.home && (
                  <details className="journeySettlementCard">
                    <summary>{subject.home.title} · 매각 카드</summary>
                    <div>
                      <small>
                        {currency(subject.home.sale[0])} 또는{" "}
                        {currency(subject.home.sale[1])}
                      </small>
                      <b>매각가 {currency(subject.settlement.homeSale)}</b>
                    </div>
                  </details>
                )}
                {investments.length > 0 && (
                  <details className="journeySettlementCard">
                    <summary>투자 증서 {investments.length}장</summary>
                    <div>
                      {investments.map((card) => (
                        <p key={card.id}>
                          {card.title} <b>{currency(card.amount ?? 0)} 회수</b>
                        </p>
                      ))}
                      <small>보유 현금에 이미 반영된 금액이에요.</small>
                    </div>
                  </details>
                )}
                {ownSettlement && subject.handCount > 0 && (
                  <p className="journeySettlementHand">
                    남은 손패 {subject.handCount}장 · 환전 0원
                  </p>
                )}
                {ownSettlement && onCards && (
                  <button type="button" onClick={onCards}>
                    내 카드 펼치기
                  </button>
                )}
              </article>
              <article>
                <h3>지나온 길</h3>
                <ol className="journeyVaultLog">
                  {subject.branchHistory.map((step, idx) => (
                    <li key={idx}>
                      {destinations[step.segment - 1]?.[
                        step.lane === "A" ? 0 : 1
                      ] ?? step.lane}
                    </li>
                  ))}
                </ol>
                <h3>여행의 순간</h3>
                {(subject.representative ?? [])
                  .slice(0, 3)
                  .map((event, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => nominate(event.cell)}
                    >
                      {event.title}
                    </button>
                  ))}
                <h3>마지막 탑승객</h3>
                {portrait && (
                  <img
                    className="journeyVaultPortrait"
                    src={portrait}
                    alt="은퇴할 때의 탑승객 모습"
                  />
                )}
                {portraitLoading && (
                  <small role="status">차 모형으로 사진을 만드는 중…</small>
                )}
                {passengers(subject)}
              </article>
            </div>
          </>
        ) : (
          <p className="journeyVaultEmpty">
            은퇴하면 여기에서 정산을 볼 수 있어요.
          </p>
        ))}
    </dialog>
  );
}
