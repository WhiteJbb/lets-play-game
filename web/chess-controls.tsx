import { useEffect, useState } from "react";
import type { Snapshot, Table } from "../shared/games.ts";
import { chessClocks, type ChessControl } from "../shared/chess-control.ts";
import { ConfirmAction } from "./confirm-action.tsx";
import "./chess-controls.css";

export function ChessTime({
  control,
  side,
  colorLabel = side ? "흑" : "백",
}: {
  control: ChessControl;
  side: number;
  colorLabel?: string;
}) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    setElapsed(0);
    if (control.running !== side) return;
    const start = performance.now();
    const id = window.setInterval(
      () => setElapsed(performance.now() - start),
      100,
    );
    return () => clearInterval(id);
  }, [control, side]);
  if (control.preset === "unlimited") return null;
  const ms = Math.max(
    0,
    control.remaining[side] - (control.running === side ? elapsed : 0),
  );
  const seconds = Math.ceil(ms / 1000);
  return (
    <div
      className="chessClockFace"
      data-running={control.running === side}
      data-low={ms < 30000}
      aria-label={`${colorLabel} 남은 시간 ${Math.floor(seconds / 60)}분 ${seconds % 60}초`}
    >
      <span>{colorLabel}</span>
      <time>
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      </time>
      <small>
        {chessClocks[control.preset].increment
          ? `+${chessClocks[control.preset].increment}초`
          : "남은 시간"}
      </small>
    </div>
  );
}

export function ChessMatchControls({
  s,
  t,
  locked,
  move,
}: {
  s: Snapshot;
  t: Table;
  locked: boolean;
  move: (key: string) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (t.result) setConfirm(false);
  }, [t.result]);
  if (t.result || !t.chessControl) return null;
  const control = t.chessControl;
  const can = (key: string) => !locked && t.moves.some((m) => m.key === key);
  return (
    <div className="chessMatchControls">
      {control.offer && (
        <div className="chessDrawOffer" role="status">
          <strong>
            {control.offer.seat === s.me
              ? "무승부를 제안했어요"
              : `${s.players[control.offer.seat].name} 님의 무승부 제안`}
          </strong>
          {control.offer.seat !== s.me ? (
            <div>
              <button
                disabled={!can(`chessAccept:${control.offer.key}`)}
                onClick={() => move(`chessAccept:${control.offer!.key}`)}
              >
                무승부 수락
              </button>
              <button
                disabled={!can(`chessDecline:${control.offer.key}`)}
                onClick={() => move(`chessDecline:${control.offer!.key}`)}
              >
                계속 두기
              </button>
            </div>
          ) : (
            <small>상대가 응답하거나 수를 두면 정리돼요</small>
          )}
        </div>
      )}
      <div className="chessMatchActions">
        <button
          disabled={!can("chessOffer")}
          onClick={() => move("chessOffer")}
          title="양쪽이 한 수씩 둔 뒤 제안할 수 있어요. 재제안은 4수 뒤 가능해요."
        >
          무승부 제안
        </button>
        <button disabled={!can("chessResign")} onClick={() => setConfirm(true)}>
          기권
        </button>
      </div>
      {confirm && (
        <ConfirmAction
          context="체스"
          heading="이번 판을 기권할까요?"
          detail="기권하면 판이 끝나고 결과가 전적에 반영돼요. 기권한 판은 경험치를 받지 않아요. 확인 중에도 시계는 계속 갑니다."
          action="기권하기"
          busy={!can("chessResign")}
          close={() => setConfirm(false)}
          accept={() => {
            setConfirm(false);
            move("chessResign");
          }}
        />
      )}
    </div>
  );
}
