import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { cardName } from "../shared/games.ts";
import type { ActiveCue } from "./cues.ts";
import { MotionCard } from "./table-motion.tsx";
import "./maid-hand.css";

export function MaidOwnHand({
  hand,
  arrangeKey,
  offered,
  player,
  locked,
  move,
  cue,
}: {
  hand: readonly number[];
  arrangeKey?: string;
  offered: boolean;
  player?: string;
  locked: boolean;
  move: (key: string) => void;
  cue?: ActiveCue;
}) {
  const [selected, select] = useState<number>();
  const [over, setOver] = useState<number>();
  const [announcement, announce] = useState("");
  const drag = useRef<{ slot: number; key: string } | undefined>(undefined);
  const pending = useRef<{ card: number; key: string; ordinal: number } | undefined>(undefined);
  const focus = useRef(new Map<number, HTMLButtonElement>());
  const ready = Boolean(arrangeKey) && hand.length > 1 && !offered;
  const selectedAt = selected === undefined ? -1 : hand.indexOf(selected);
  const clearDrag = () => { drag.current = undefined; setOver(undefined); };

  function place(from: number, to: number) {
    if (!ready || locked || !arrangeKey || from === to || from < 0 ||
        to < 0 || from >= hand.length || to >= hand.length) return;
    const slots = hand.map((_, i) => i);
    slots.splice(to, 0, slots.splice(from, 1)[0]);
    pending.current = { card: hand[from], key: arrangeKey, ordinal: to };
    select(hand[from]);
    move(arrangeKey + ":" + slots.join(","));
  }

  // Keying each face by our own card keeps it stable as the snapshot reorders.
  // On ack, recover focus on that same card and only announce a confirmed move.
  useLayoutEffect(() => {
    const change = pending.current;
    if (change && change.key !== arrangeKey && !locked) {
      pending.current = undefined;
      if (hand[change.ordinal] === change.card) {
        focus.current.get(change.card)?.focus({ preventScroll: true });
        announce(cardName(change.card) + " · " + (change.ordinal + 1) + "번째로 옮겼어요.");
      }
    }
    if (drag.current && drag.current.key !== arrangeKey) clearDrag();
  }, [arrangeKey, hand, locked]);

  return (
    <section className="hand maidOwnHand" data-hand-size={hand.length} aria-label="내 패">
      <div className="maidOwnCaption">
        <strong>내 패 <small>{hand.length}장</small></strong>
        {ready ? (
          <p>카드를 끌거나 ←·→ 키로 순서를 바꿔요.</p>
        ) : offered && hand.length > 1 ? (
          <p data-maid-arrange-locked="true">{player ? player + "님이" : "상대가"} 내 카드에서 뽑는 중이라 지금은 순서를 바꿀 수 없어요.</p>
        ) : null}
      </div>
      {!hand.length ? <p className="maidEmptyHand">모든 짝을 버렸어요.</p> : (
        <div className="cards maidOwnCards" role="group" aria-label="내 카드 순서" data-motion-anchor="hand">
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
              aria-pressed={ready ? selected === card : undefined}
              aria-keyshortcuts={ready ? "ArrowLeft ArrowRight Home End" : undefined}
              style={{ "--hand-order": i + 1 } as CSSProperties}
              onClick={() => select((current) => current === card ? undefined : card)}
              onKeyDown={(event) => {
                if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
                const to = event.key === "ArrowLeft" ? i - 1 : event.key === "ArrowRight" ? i + 1 :
                  event.key === "Home" ? 0 : event.key === "End" ? hand.length - 1 : undefined;
                if (to === undefined) return;
                event.preventDefault();
                place(i, to);
              }}
              onDragStart={(event) => {
                if (!arrangeKey || !ready || locked) { event.preventDefault(); return; }
                drag.current = { slot: i, key: arrangeKey };
                event.dataTransfer.effectAllowed = "move";
                // Drag data stays generic; never serialize a card face or identity.
                event.dataTransfer.setData("text/plain", "card");
                select(card);
              }}
              onDragOver={(event) => {
                if (!drag.current || drag.current.key !== arrangeKey || locked || !ready) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                if (drag.current.slot !== i) setOver(i);
                else setOver(undefined);
              }}
              onDrop={(event) => {
                const source = drag.current;
                if (!source || source.key !== arrangeKey || !ready || locked) return;
                event.preventDefault();
                clearDrag();
                place(source.slot, i);
              }}
              onDragEnd={clearDrag}
            >
              <MotionCard value={card} ordinal={i} kind={cue?.kind === "deal" ? "deal" :
                cue?.kind === "draw" && i === hand.length - 1 && i >= (cue.heldBefore ?? hand.length) ? "draw" : undefined} />
              <small className="maidOwnOrdinal" aria-hidden="true">{String(i + 1).padStart(2, "0")}</small>
            </button>
          ))}
        </div>
      )}
      {ready && selectedAt >= 0 && (
        <div className="maidSortControls" role="group" aria-label="선택한 카드 옮기기">
          <button type="button" disabled={locked || selectedAt === 0} onClick={() => place(selectedAt, selectedAt - 1)}>← 왼쪽으로</button>
          <button type="button" disabled={locked || selectedAt + 1 === hand.length} onClick={() => place(selectedAt, selectedAt + 1)}>오른쪽으로 →</button>
        </div>
      )}
      <span className="maidAnnounce" role="status" aria-atomic="true">{announcement}</span>
    </section>
  );
}
