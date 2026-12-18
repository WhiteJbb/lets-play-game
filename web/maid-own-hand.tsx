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
  const [staged, stage] = useState<number[]>([]);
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
  const discarded = useRef<number[] | undefined>(undefined);
  const focus = useRef(new Map<number, HTMLButtonElement>());
  const ready = Boolean(arrangeKey) && hand.length > 1 && !offered;
  const selectedAt = selected === undefined ? -1 : hand.indexOf(selected);
  const clearDrag = () => {
    setTrayOver(false);
    drag.current = undefined;
    setOver(undefined);
  };

  function discard(cards: number[]) {
    if (!maid?.pairKey || cards.length !== 2 || locked) return;
    const slots = cards.map((c) => hand.indexOf(c)).sort((a, b) => a - b);
    if (slots[0] < 0 || slots[0] === slots[1]) return;
    discarded.current = cards;
    move(maid.pairKey + ":" + slots.join(","));
  }
  function stageCard(card: number) {
    if (locked) return;
    stage(
      stagedCards.includes(card)
        ? stagedCards.filter((c) => c !== card)
        : [...stagedCards.slice(-1), card],
    );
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
      stage([]);
      const next = maid?.pairs[0]?.slots[0] ?? 0;
      focus.current.get(hand[next])?.focus({ preventScroll: true });
      announce(
        "한 쌍을 버렸어요." +
          (ownReady || maid?.phase === "draw"
            ? " 내 패 정리 완료."
            : " 다음 짝을 골라 주세요."),
      );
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
  }, [arrangeKey, hand, locked, pairing, ownReady]);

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
          data-tray-over={trayOver || undefined}
          aria-label="짝 버리기 트레이"
          onDragOver={(event) => {
            if (drag.current?.key === arrangeKey && !locked) {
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
            if (!source || source.key !== arrangeKey || locked) return;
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
                : "끌어 놓거나 클릭해 두 장을 골라요"}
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
                disabled={stagedCards[i] === undefined || locked}
                aria-label={
                  stagedCards[i] === undefined
                    ? `${i + 1}번째 빈 자리`
                    : `${cardName(stagedCards[i])} 빼기`
                }
                onClick={() => stage(stagedCards.filter((_, j) => j !== i))}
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
            <button
              type="button"
              disabled={stagedCards.length !== 2 || !maid?.pairKey || locked}
              onClick={() => discard(stagedCards)}
            >
              한 쌍 버리기
            </button>
            <small>{stagedCards.length}/2장 선택 · 누르면 빼기</small>
            {stagedCards.length > 0 && (
              <button
                className="maidClearTray"
                type="button"
                onClick={() => stage([])}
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
              disabled={!ready || locked}
              draggable={ready && !locked}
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
                if (pairing && source.slot !== i)
                  stage([hand[source.slot], card]);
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
