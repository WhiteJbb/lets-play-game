import { useEffect, useRef, useState } from "react";
import { ReceiptText, X } from "lucide-react";
import type { JourneyReceipt } from "../shared/journey-city.ts";
import "./journey-notices.css";

export function useJourneyNotices(
  receipts: readonly JourneyReceipt[],
  busy: boolean,
) {
  const seen = useRef(receipts.at(-1)?.id ?? -1);
  const [queue, setQueue] = useState<JourneyReceipt[]>([]);
  useEffect(() => {
    const fresh = receipts.filter((r) => r.id > seen.current);
    if (!fresh.length) return;
    seen.current = fresh.at(-1)!.id;
    setQueue((old) => [...old, ...fresh].slice(-24));
  }, [receipts]);
  const current = busy ? undefined : queue[0];
  const dismiss = () => setQueue((old) => old.slice(1));
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setQueue((old) => old.slice(1)), 6500);
    return () => clearTimeout(timer);
  }, [current?.id]);
  return { current, dismiss };
}
export function JourneyNotice({
  receipt,
  names,
  dismiss,
  inline = false,
}: {
  receipt?: JourneyReceipt;
  names: string[];
  dismiss: () => void;
  inline?: boolean;
}) {
  if (!receipt) return null;
  const number = (n: number) => (n > 0 ? "+" : "") + n.toLocaleString("ko-KR");
  return (
    <section
      className="journeyNotice"
      data-inline={inline}
      data-receipt-id={receipt.id}
      role="status"
      aria-live="polite"
      aria-label={`${names[receipt.actor]} 님의 여정 소식`}
    >
      <header>
        <ReceiptText size={18} aria-hidden="true" />
        <span>{names[receipt.actor]} 님의 여정 소식</span>
        <button type="button" aria-label="소식 닫기" onClick={dismiss}>
          <X size={18} />
        </button>
      </header>
      <h3>{receipt.title}</h3>
      <ul>
        {receipt.lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
      <footer>
        {!!receipt.cash && (
          <strong data-loss={receipt.cash < 0}>
            {receipt.cash > 0 ? "수입" : "지출"} {number(receipt.cash)}만 원
          </strong>
        )}
        {!!receipt.skill && <span>역량 {number(receipt.skill)}</span>}
        {!!receipt.memory && <span>추억 {number(receipt.memory)}</span>}
        <small>반영 완료</small>
      </footer>
    </section>
  );
}
