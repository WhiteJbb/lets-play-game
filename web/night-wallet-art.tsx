import type { CSSProperties } from "react";
import { nightBills, won } from "../shared/night-market.ts";
import sailboat from "./media/world-wallet/voucher-sailboat.webp";
import airliner from "./media/world-wallet/voucher-airliner.webp";
import ferris from "./media/world-wallet/voucher-ferris.webp";
import skyline from "./media/world-wallet/voucher-skyline.webp";
import globe from "./media/world-wallet/voucher-globe.webp";
export { won };

const number = new Intl.NumberFormat("ko-KR");
export const walletOrder = nightBills.denominations;
const themes = [
  { name: "돛단배", art: sailboat, paper: "#e8dbbe", edge: "#527973" },
  { name: "비행기", art: airliner, paper: "#ecdbbf", edge: "#57758d" },
  { name: "관람차", art: ferris, paper: "#ecdac2", edge: "#7b5977" },
  { name: "빌딩", art: skyline, paper: "#eddac0", edge: "#985e51" },
  { name: "지구본", art: globe, paper: "#e9d4ab", edge: "#957747" },
] as const;

export function NightNote({
  index,
  mini = false,
  compact = false,
}: {
  index: number;
  mini?: boolean;
  compact?: boolean;
}) {
  const item = themes[index] ?? themes[0];
  const amount = walletOrder[index] ?? walletOrder[0];
  return (
    <span
      className="nightNote"
      aria-hidden="true"
      data-mini={mini || undefined}
      data-compact={compact || undefined}
      data-denomination={amount}
      style={
        {
          "--note-paper": item.paper,
          "--note-edge": item.edge,
        } as CSSProperties
      }
    >
      <span className="nightNoteFace">
        <img
          className="nightNoteArtwork"
          src={item.art}
          width={384}
          height={198}
          alt=""
          decoding="async"
          draggable={false}
        />
        <span className="nightNotePrint">
          <b>
            {compact
              ? number.format(amount / 10000) + "만"
              : number.format(amount)}
          </b>
          {!compact && !mini && <small>게임 머니</small>}
        </span>
      </span>
    </span>
  );
}
export function NightNoteStacks({
  counts,
  expanded = false,
}: {
  counts: readonly number[];
  expanded?: boolean;
}) {
  return (
    <span className="nightNoteStacks" data-expanded={expanded}>
      {walletOrder.map((value, index) => {
        const n = counts[index] ?? 0;
        const design = themes[index];
        return (
          <span
            className="nightNoteWell"
            key={value}
            data-denomination={value}
            data-count={n}
            data-empty={n === 0}
            style={
              {
                "--note-paper": design.paper,
                "--note-edge": design.edge,
                "--note-height": Math.min(5, n) * 1.08 + "px",
              } as CSSProperties
            }
          >
            <span className="nightNotePile">
              {n > 0 ? (
                <NightNote index={index} compact={!expanded} />
              ) : (
                <span className="nightNoteEmpty" aria-hidden="true">
                  {expanded
                    ? number.format(value)
                    : number.format(value / 10000) + "만"}
                </span>
              )}
            </span>
            <span className="nightNoteCount">
              {expanded && <span> {design.name} </span>}
              <span className="nightSr">{won(value)} </span>
              <b>{number.format(n)}장</b>
            </span>
            {expanded && (
              <span className="nightNoteSubtotal">
                <span>소계</span>
                <strong>{won(value * n)}</strong>
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}
