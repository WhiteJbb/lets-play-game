import { SeatAvatar } from "./seat-avatar.tsx";
import type { Snapshot, Table } from "../shared/games.ts";

/** Public identity only: the game engine still owns every displayed resource. */
export function PlayerIdentity({
  s,
  t,
  seat,
  self = false,
}: {
  s: Snapshot;
  t: Table;
  seat: number;
  self?: boolean;
}) {
  const player = s.players[seat];
  const status = player.departed
    ? "플레이 완료 · 나감"
    : !player.online
      ? "연결 끊김"
      : undefined;
  return (
    <>
      <SeatAvatar
        avatar={player.avatar}
        className="seatNumber"
        playSeat={seat}
      />
      <div className="playerSignature">
        <strong title={player.name}>
          <span>{player.name}</span>
          {self && <small>나</small>}
        </strong>
        <span className="playerResource">{t.stats[seat].value}</span>
        {status && <span className="playerConnection">{status}</span>}
      </div>
    </>
  );
}
