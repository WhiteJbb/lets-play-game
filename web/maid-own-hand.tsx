import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { cardName, type Table } from "../shared/games.ts";
import type { ActiveCue } from "./cues.ts";
import { MotionCard } from "./table-motion.tsx";
import "./maid-hand.css";

export function MaidOwnHand({
  hand,
  maid,
  arrangeKey,
  offered,
  player,
  locked,
  move,
  cue,
}: {
  hand: readonly number[];
  maid?: Table["maid"];
  arrangeKey?: string;
  offered: boolean;
  player?: string;
  locked: boolean;
  move: (key: string) => void;
  cue?: ActiveCue;
}) {
  const [staged, stage] = useState<number[]>([]);
  const preparing = maid?.phase === "prepare";
  const stagedCards = staged.filter((c) => hand.includes(c));
  const pairMove = maid?.pairs.find((p) =>
    p.slots.every((i) => stagedCards.includes(hand[i])),
  );
  const [selected, select] = useState<number>();
  const [over, setOver] = useState<number>();
  const [announcement, announce] = useState("");
  const drag = useRef<{ slot: number; key: string } | undefined>(undefined);
  const pending = useRef<
    { card: number; key: string; ordinal: number } | undefined
  >(undefined);
  const discarded = useRef<number[] | undefined>(undefined);
  const focus = useRef(new Map<number, HTMLButtonElement>());
  const ready = Boolean(arrangeKey) && hand.length > 1 && !offered;
  const selectedAt = selected === undefined ? -1 : hand.indexOf(selected);
  const clearDrag = () => {
    drag.current = undefined;
    setOver(undefined);
  };

  function discard(cards: number[]) {
    const match = maid?.pairs.find((p) =>
      p.slots.every((i) => cards.includes(hand[i])),
    );
    if (!match || locked) {
      announce("같은 숫자나 글자 두 장을 골라 주세요. 조커는 짝이 없어요.");
      return;
    }
    discarded.current = cards;
    move(match.key);
    stage([]);
  }
  function stageCard(card: number, dropped = false) {
    if (locked) return;
    const next = stagedCards.includes(card)
      ? stagedCards.filter((c) => c !== card)
      : [...stagedCards.slice(-1), card];
    if (
      dropped &&
      next.length === 2 &&
      maid?.pairs.some((p) => p.slots.every((i) => next.includes(hand[i])))
    )
      discard(next);
    else stage(next);
  }
  function place(from: number, to: number) {
    if (
      !ready ||
      locked ||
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
    if (
      discarded.current &&
      discarded.current.every((c) => !hand.includes(c))
    ) {
      discarded.current = undefined;
      const next = maid?.pairs[0]?.slots[0] ?? 0;
      focus.current.get(hand[next])?.focus({ preventScroll: true });
      announce(
        "한 쌍을 버렸어요." +
          (!maid?.pairs.length
            ? " 내 패 정리 완료."
            : " 다음 짝을 골라 주세요."),
      );
    }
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
  }, [arrangeKey, hand, locked]);

  return (
    <section
      className="hand maidOwnHand"
      data-hand-size={hand.length}
      data-preparing={preparing}
      aria-label="내 패"
    >
      <div className="maidOwnCaption">
        <strong>
          내 패 <small>{hand.length}장</small>
        </strong>
        <button
          type="button"
          className="maidShuffle"
          disabled={!maid?.shuffleKey || locked}
          onClick={() => {
            if (maid?.shuffleKey) {
              move(maid.shuffleKey);
              stage([]);
              select(undefined);
            }
          }}
        >
          내 패 섞기
        </button>
        {preparing ? (
          <p>같은 숫자·글자 두 장을 버려요. 짝이 없으면 자동으로 준비 완료!</p>
        ) : ready ? (
          <p>카드를 끌거나 ←·→ 키로 순서를 바꿔요.</p>
        ) : offered && hand.length > 1 ? (
          <p data-maid-arrange-locked="true">
            {player ? player + "님이" : "상대가"} 내 카드에서 뽑는 중이라 지금은
            순서 변경과 섞기가 잠겨요.
          </p>
        ) : null}
      </div>
      {preparing && (
        <div
          className="maidPairTray"
          data-pair-tray="true"
          onDragOver={(event) => {
            if (drag.current?.key === arrangeKey && !locked) {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
            }
          }}
          onDrop={(event) => {
            const source = drag.current;
            if (!source || source.key !== arrangeKey || locked) return;
            event.preventDefault();
            clearDrag();
            stageCard(hand[source.slot], true);
          }}
        >
          <span>
            {!maid?.pairs.length
              ? "✓ 내 패 정리 끝 · 다른 사람을 기다려요"
              : stagedCards.length
                ? stagedCards.map(cardName).join(" + ")
                : "같은 카드 두 장을 여기로 끌어 놓아요"}
          </span>
          <button
            type="button"
            disabled={!pairMove || locked}
            onClick={() => discard(stagedCards)}
          >
            한 쌍 버리기
          </button>
          {stagedCards.length > 0 && (
            <button type="button" onClick={() => stage([])}>
              선택 취소
            </button>
          )}
          <small>클릭 / Enter로 두 장 선택 후 ‘한 쌍 버리기’도 가능해요.</small>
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
              disabled={!ready || locked}
              draggable={ready && !locked}
              data-own-slot={i + 1}
              data-drop-over={over === i || undefined}
              aria-label={i + 1 + "번째 내 카드 · " + cardName(card)}
              aria-pressed={
                ready
                  ? preparing
                    ? stagedCards.includes(card)
                    : selected === card
                  : undefined
              }
              aria-keyshortcuts={
                ready ? "ArrowLeft ArrowRight Home End" : undefined
              }
              style={{ "--hand-order": i + 1 } as CSSProperties}
              onClick={() =>
                preparing
                  ? stageCard(card)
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
                if (!arrangeKey || !ready || locked) {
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
                if (!source || source.key !== arrangeKey || !ready || locked)
                  return;
                event.preventDefault();
                clearDrag();
                if (
                  preparing &&
                  maid?.pairs.some(
                    (p) =>
                      p.slots.includes(source.slot) &&
                      p.slots.includes(i) &&
                      source.slot !== i,
                  )
                )
                  discard([hand[source.slot], card]);
                else place(source.slot, i);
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
      {ready && !preparing && selectedAt >= 0 && (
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
