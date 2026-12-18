import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from "react";
import { cardName, type Table } from "../shared/games.ts";
import type { ActiveCue } from "./cues.ts";
import { Card } from "./cards-art.tsx";
import { maidPairPlacement } from "./maid-pair-input.ts";
import { MotionCard } from "./table-motion.tsx";
import "./maid-hand.css";

export function MaidOwnHand({
  hand,
  maid,
  hints,
  hintSwitch,
  ownReady,
  arrangeKey,
  offered,
  player,
  locked,
  move,
  cue,
}: {
  hand: readonly number[];
  maid?: Table["maid"];
  hints: boolean;
  hintSwitch?: ReactNode;
  ownReady: boolean;
  arrangeKey?: string;
  offered: boolean;
  player?: string;
  locked: boolean;
  move: (key: string) => void;
  cue?: ActiveCue;
}) {
  const [staged, setStaged] = useState<number[]>([]);
  const staging = useRef<number[]>([]);
  const stage = (cards: number[]) => {
    staging.current = cards;
    setStaged(cards);
  };
  const [feedback, setFeedback] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const preparing = maid?.phase === "prepare";
  const pairing = preparing || (maid?.phase === "discard" && !!maid.pairKey);
  const [trayOver, setTrayOver] = useState(false);
  const stagedCards = staged.filter((c) => hand.includes(c));
  const [selected, select] = useState<number>();
  const [over, setOver] = useState<number>();
  const [announcement, announce] = useState("");
  const drag = useRef<{ slot: number; key: string } | undefined>(undefined);
  const pending = useRef<
    { card: number; key: string; ordinal: number } | undefined
  >(undefined);
  const discarded = useRef<
    { cards: number[]; key: string; sawLock: boolean } | undefined
  >(undefined);
  const focus = useRef(new Map<number, HTMLButtonElement>());
  const ready = Boolean(arrangeKey) && hand.length > 1 && !offered;
  const selectedAt = selected === undefined ? -1 : hand.indexOf(selected);
  const clearDrag = () => {
    setTrayOver(false);
    drag.current = undefined;
    setOver(undefined);
  };

  function discard(cards: number[]) {
    if (!maid?.pairKey || cards.length !== 2 || locked || discarded.current)
      return;
    const slots = cards.map((c) => hand.indexOf(c)).sort((a, b) => a - b);
    if (slots[0] < 0 || slots[0] === slots[1]) return;
    // Set the synchronous guard before emitting. Two click/drop events in the
    // same render cannot submit the same pair twice while the ack is pending.
    discarded.current = { cards, key: maid.pairKey, sawLock: false };
    setSubmitting(true);
    stage(cards);
    setFeedback("");
    move(maid.pairKey + ":" + slots.join(","));
  }
  function stageCard(card: number, toggle = false) {
    if (locked || discarded.current || !pairing) return;
    const placement = maidPairPlacement(hand, staging.current[0], card, toggle);
    if (placement.kind === "ignore") return;
    if (placement.kind === "reject") {
      setFeedback("같은 숫자·글자만 올려 주세요.");
      announce("다른 카드는 넣을 수 없어요. 먼저 올린 카드는 그대로 있어요.");
      return;
    }
    setFeedback("");
    if (placement.kind === "pair") discard(placement.cards);
    else stage(placement.cards);
  }
  function clearStaging() {
    if (locked || discarded.current) return;
    stage([]);
    setFeedback("");
  }
  function place(from: number, to: number) {
    if (
      !ready ||
      locked ||
      discarded.current ||
      !arrangeKey ||
      from === to ||
      from < 0 ||
      to < 0 ||
      from >= hand.length ||
      to >= hand.length
    )
      return;
    const slots = hand.map((_, i) => i);
    slots.splice(to, 0, slots.splice(from, 1)[0]);
    pending.current = { card: hand[from], key: arrangeKey, ordinal: to };
    select(hand[from]);
    move(arrangeKey + ":" + slots.join(","));
  }

  // Keying each face by our own card keeps it stable as the snapshot reorders.
  // On ack, recover focus on that same card and only announce a confirmed move.
  useLayoutEffect(() => {
    const submission = discarded.current;
    if (submission) {
      if (locked) submission.sawLock = true;
      if (submission.cards.every((c) => !hand.includes(c))) {
        discarded.current = undefined;
        setSubmitting(false);
        stage([]);
        const next = maid?.pairs[0]?.slots[0] ?? 0;
        focus.current.get(hand[next])?.focus({ preventScroll: true });
        announce(
          "한 쌍을 버렸어요." +
            (ownReady || maid?.phase === "draw"
              ? " 내 패 정리 완료."
              : " 다음 짝을 골라 주세요."),
        );
      } else if (
        submission.key !== maid?.pairKey ||
        (submission.sawLock && !locked)
      ) {
        // A changed hand offer or a rejected/reconnected request must not
        // strand the tray. Retain the first surviving face for another attempt.
        discarded.current = undefined;
        setSubmitting(false);
        stage(submission.cards.filter((c) => hand.includes(c)).slice(0, 1));
        setFeedback("패를 확인하고 짝을 다시 올려 주세요.");
      }
    }
    if (!pairing && staged.length) stage([]);
    const change = pending.current;
    if (change && change.key !== arrangeKey && !locked) {
      pending.current = undefined;
      if (hand[change.ordinal] === change.card) {
        focus.current.get(change.card)?.focus({ preventScroll: true });
        announce(
          cardName(change.card) +
            " · " +
            (change.ordinal + 1) +
            "번째로 옮겼어요.",
        );
      }
    }
    if (drag.current && drag.current.key !== arrangeKey) clearDrag();
  }, [arrangeKey, hand, locked, pairing, ownReady, maid?.pairKey]);

  return (
    <section
      className="hand maidOwnHand"
      data-hand-size={hand.length}
      data-preparing={pairing}
      aria-label="내 패"
    >
      <div className="maidOwnCaption">
        <strong>
          내 패 <small>{hand.length}장</small>
        </strong>
        <button
          type="button"
          className="maidShuffle"
          disabled={!maid?.shuffleKey || locked || submitting}
          onClick={() => {
            if (maid?.shuffleKey && !discarded.current) {
              move(maid.shuffleKey);
              stage([]);
              setFeedback("");
              select(undefined);
            }
          }}
        >
          내 패 섞기
        </button>
        {hintSwitch}
        {pairing ? (
          <p>
            {preparing
              ? "같은 숫자·글자 두 장을 트레이에 올려 버려요."
              : "뽑은 카드와 같은 숫자·글자의 짝을 직접 버려 주세요."}
          </p>
        ) : ready ? (
          <p>카드를 끌거나 ←·→ 키로 순서를 바꿔요.</p>
        ) : offered && hand.length > 1 ? (
          <p data-maid-arrange-locked="true">
            {player ? player + "님이" : "상대가"} 내 카드에서 뽑는 중이라 지금은
            순서 변경과 섞기가 잠겨요.
          </p>
        ) : null}
      </div>
      {pairing && (
        <div
          className="maidPairTray"
          data-pair-tray="true"
          data-pair-submitting={submitting || undefined}
          aria-busy={submitting}
          data-tray-over={trayOver || undefined}
          aria-label="짝 버리기 트레이"
          onDragOver={(event) => {
            if (
              drag.current?.key === arrangeKey &&
              !locked &&
              !discarded.current
            ) {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setTrayOver(true);
            }
          }}
          onDragLeave={(event) => {
            if (
              !event.currentTarget.contains(event.relatedTarget as Node | null)
            )
              setTrayOver(false);
          }}
          onDrop={(event) => {
            const source = drag.current;
            if (
              !source ||
              source.key !== arrangeKey ||
              locked ||
              discarded.current
            )
              return;
            event.preventDefault();
            clearDrag();
            setTrayOver(false);
            stageCard(hand[source.slot]);
          }}
        >
          <div className="maidTrayIntro">
            <strong>
              {preparing && ownReady ? "내 패 정리 완료" : "짝을 맞춰 버리기"}
            </strong>
            <small>
              {preparing && ownReady
                ? "다른 사람을 기다려요"
                : "짝을 올리면 바로 함께 버려져요"}
            </small>
          </div>
          <div
            className="maidStagingSlots"
            role="group"
            aria-label="올려둔 카드"
          >
            {[0, 1].map((i) => (
              <button
                type="button"
                key={i}
                className="maidStagedCard"
                disabled={stagedCards[i] === undefined || locked || submitting}
                aria-label={
                  stagedCards[i] === undefined
                    ? `${i + 1}번째 빈 자리`
                    : `${cardName(stagedCards[i])} 빼기`
                }
                onClick={clearStaging}
              >
                {stagedCards[i] === undefined ? (
                  <span aria-hidden="true">+</span>
                ) : (
                  <>
                    <Card c={stagedCards[i]} />
                    <i aria-hidden="true">×</i>
                  </>
                )}
              </button>
            ))}
          </div>
          <div className="maidTrayActions">
            <span
              className="maidTrayStatus"
              role="status"
              aria-live="polite"
              data-pair-feedback={!!feedback}
            >
              {feedback ||
                (submitting
                  ? "짝을 버리는 중…"
                  : stagedCards.length
                    ? "같은 숫자·글자 한 장을 더 올려요"
                    : "짝이 맞으면 바로 버려져요")}
            </span>
            <small>{stagedCards.length}/2장 · 올려둔 카드를 누르면 빼기</small>
            {stagedCards.length > 0 && (
              <button
                className="maidClearTray"
                type="button"
                disabled={locked || submitting}
                onClick={clearStaging}
              >
                선택 취소
              </button>
            )}
          </div>
        </div>
      )}
      {!hand.length ? (
        <p className="maidEmptyHand">모든 짝을 버렸어요.</p>
      ) : (
        <div
          className="cards maidOwnCards"
          role="group"
          aria-label="내 카드 순서"
          data-motion-anchor="hand"
        >
          {hand.map((card, i) => (
            <button
              type="button"
              key={card}
              ref={(node) => {
                if (node) focus.current.set(card, node);
                else focus.current.delete(card);
              }}
              className="paper maidOwnSlot"
              disabled={!ready || locked || submitting}
              draggable={ready && !locked && !submitting}
              data-own-slot={i + 1}
              data-drop-over={over === i || undefined}
              data-staged={(pairing && stagedCards.includes(card)) || undefined}
              data-maid-match-hint={
                (hints &&
                  pairing &&
                  !stagedCards.includes(card) &&
                  maid?.pairs.some(
                    (p) =>
                      p.slots.includes(i) &&
                      (!stagedCards.length ||
                        p.slots.some((j) => stagedCards.includes(hand[j]))),
                  )) ||
                undefined
              }
              aria-label={i + 1 + "번째 내 카드 · " + cardName(card)}
              aria-pressed={
                ready
                  ? pairing
                    ? stagedCards.includes(card)
                    : selected === card
                  : undefined
              }
              aria-keyshortcuts={
                ready ? "ArrowLeft ArrowRight Home End" : undefined
              }
              style={{ "--hand-order": i + 1 } as CSSProperties}
              onClick={() =>
                pairing
                  ? stageCard(card, true)
                  : select((current) => (current === card ? undefined : card))
              }
              onKeyDown={(event) => {
                if (
                  event.altKey ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey
                )
                  return;
                const to =
                  event.key === "ArrowLeft"
                    ? i - 1
                    : event.key === "ArrowRight"
                      ? i + 1
                      : event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? hand.length - 1
                          : undefined;
                if (to === undefined) return;
                event.preventDefault();
                place(i, to);
              }}
              onDragStart={(event) => {
                if (!arrangeKey || !ready || locked || discarded.current) {
                  event.preventDefault();
                  return;
                }
                drag.current = { slot: i, key: arrangeKey };
                event.dataTransfer.effectAllowed = "move";
                // Drag data stays generic; never serialize a card face or identity.
                event.dataTransfer.setData("text/plain", "card");
                select(card);
              }}
              onDragOver={(event) => {
                if (
                  !drag.current ||
                  drag.current.key !== arrangeKey ||
                  locked ||
                  discarded.current ||
                  !ready
                )
                  return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                if (drag.current.slot !== i) setOver(i);
                else setOver(undefined);
              }}
              onDrop={(event) => {
                const source = drag.current;
                if (
                  !source ||
                  source.key !== arrangeKey ||
                  !ready ||
                  locked ||
                  discarded.current
                )
                  return;
                event.preventDefault();
                clearDrag();
                if (pairing && source.slot !== i) {
                  const alreadyStaged = staging.current.length > 0;
                  stageCard(hand[source.slot]);
                  if (!alreadyStaged) stageCard(card);
                } else place(source.slot, i);
              }}
              onDragEnd={clearDrag}
            >
              <MotionCard
                value={card}
                ordinal={i}
                kind={
                  cue?.kind === "deal"
                    ? "deal"
                    : cue?.kind === "draw" &&
                        i === hand.length - 1 &&
                        i >= (cue.heldBefore ?? hand.length)
                      ? "draw"
                      : undefined
                }
              />
              <small className="maidOwnOrdinal" aria-hidden="true">
                {String(i + 1).padStart(2, "0")}
              </small>
            </button>
          ))}
        </div>
      )}
      {ready && !pairing && selectedAt >= 0 && (
        <div
          className="maidSortControls"
          role="group"
          aria-label="선택한 카드 옮기기"
        >
          <button
            type="button"
            disabled={locked || selectedAt === 0}
            onClick={() => place(selectedAt, selectedAt - 1)}
          >
            ← 왼쪽으로
          </button>
          <button
            type="button"
            disabled={locked || selectedAt + 1 === hand.length}
            onClick={() => place(selectedAt, selectedAt + 1)}
          >
            오른쪽으로 →
          </button>
        </div>
      )}
      <span className="maidAnnounce" role="status" aria-atomic="true">
        {announcement}
      </span>
    </section>
  );
}
