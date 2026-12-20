import { SeatContactDialog, type ContactTarget } from "./seat-contact.tsx";
import { SeatAvatar } from "./seat-avatar.tsx";
import { Crown, Grid2X2, Plus, X } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import {
  catalog,
  ids,
  type Id,
  type Request,
  type Reply,
  type Snapshot,
} from "../shared/games.ts";
import { Jacket } from "./jacket.tsx";
import { seats } from "./rules.tsx";
import "./waiting-table.css";
import {
  WaitingMatchMode,
  WaitingRankSeat,
  WaitingRankConsent,
  type WaitingRankProfile,
} from "./waiting-rank.tsx";

type SeatInvite = (anchor: HTMLButtonElement) => void;
const palette = [
  "#f4d398",
  "#b9d9c4",
  "#f2bea7",
  "#d1dcf6",
  "#dac8e9",
  "#e2dcab",
];
const positions: Record<number, readonly [number, number][]> = {
  2: [
    [50, 86],
    [50, 14],
  ],
  3: [
    [50, 86],
    [17, 31],
    [83, 31],
  ],
  4: [
    [50, 86],
    [14, 50],
    [50, 14],
    [86, 50],
  ],
  5: [
    [50, 86],
    [15, 69],
    [20, 25],
    [80, 25],
    [85, 69],
  ],
  6: [
    [50, 86],
    [14, 69],
    [20, 26],
    [50, 14],
    [80, 26],
    [86, 69],
  ],
};

function GameCollection({
  game,
  current,
  locked,
  close,
  choose,
}: {
  game: Id;
  current: number;
  locked: boolean;
  close: () => void;
  choose: (game: Id) => void;
}) {
  const label = useId(),
    info = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const dismiss = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dismiss.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = oldOverflow;
      if (node.open) node.close();
    };
  }, []);
  return (
    <dialog
      className="waitingCollection"
      ref={dialog}
      aria-labelledby={label}
      aria-describedby={info}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section className="waitingCollectionSheet">
        <header>
          <div>
            <h2 id={label}>게임 고르기</h2>
            <p id={info}>지금 {current}명 착석 · 그림을 눌러 게임을 바꿔요.</p>
          </div>
          <button
            type="button"
            ref={dismiss}
            onClick={close}
            aria-label="게임 선택 닫기"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="waitingCollectionScroll">
          <div className="waitingCollectionGrid" aria-label="게임 목록">
            {ids.map((id) => {
              const g = catalog[id],
                reason =
                  g.max < current
                    ? `${g.max}명까지만 플레이할 수 있어요`
                    : undefined;
              const active = game === id,
                disabled = !!reason || active || locked;
              const status = active ? "선택 중" : reason;
              return (
                <button
                  type="button"
                  className="waitingPickOption"
                  key={id}
                  data-game={id}
                  data-current={active || undefined}
                  disabled={disabled}
                  title={status}
                  aria-label={`${g.name} · ${seats(id)}${status ? " · " + status : ""}`}
                  onClick={() => {
                    if (!disabled) choose(id);
                  }}
                >
                  <Jacket game={id} allowPhoto />
                  <span className="waitingPickTitle">
                    <strong>{g.name}</strong>
                    <small>{seats(id)}</small>
                  </span>
                  {status && (
                    <small className="waitingPickStatus">{status}</small>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </dialog>
  );
}

export function WaitingTable({
  s,
  solo,
  locked,
  send,
  invite,
  tools,
  start,
  headingRef,
  onRankProfile,
}: {
  s: Snapshot;
  solo: boolean;
  locked: boolean;
  send: (m: Request, cb?: (reply: Reply) => void) => void;
  invite?: SeatInvite;
  tools: ReactNode;
  start: ReactNode;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  onRankProfile?: WaitingRankProfile;
}) {
  const [contact, setContact] = useState<ContactTarget>();
  function closeContact() {
    const anchor = contact?.anchor;
    setContact(undefined);
    requestAnimationFrame(() => {
      if (!document.querySelector("dialog[open]"))
        anchor?.focus({ preventScroll: true });
    });
  }
  const [picker, setPicker] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { game, players, me } = s,
    g = catalog[game];
  const currentHost = s.host === me;
  const rank = !solo ? s.rank : undefined;
  const showPicker = picker && currentHost && !solo;
  useEffect(() => {
    if (!currentHost || solo) setPicker(false);
  }, [currentHost, solo]);
  const max = g.max;
  const seatsOnTable = positions[max] ?? positions[6];
  function closePicker() {
    setPicker(false);
    requestAnimationFrame(() =>
      trigger.current?.focus({ preventScroll: true }),
    );
  }
  // The local seat is at the near edge. Server indices, names and seat events
  // stay canonical even though each viewer sees the table from their seat.
  const ordered = Array.from(
    { length: max },
    (_, index) => (index + me + max) % max,
  );
  const label = useId();
  return (
    <section
      className="waitingTableScene"
      data-waiting-rank={rank?.mode}
      aria-labelledby={label}
    >
      <div className="roomTitle waitingTableHeading">
        <div className="waitingTitleName">
          <h1 ref={headingRef} id={label} tabIndex={-1}>
            {g.name}
          </h1>
          {rank && (
            <WaitingMatchMode
              rank={rank}
              host={currentHost}
              locked={locked}
              send={send}
            />
          )}
        </div>
        <span>
          <strong>{players.length}</strong> / {g.max}명 착석
        </span>
      </div>
      <div className="waitingRoundTable" data-waiting-table={max}>
        <div className="waitingFelt" aria-hidden="true">
          <div className="waitingFeltInside" />
        </div>
        <div className="waitingPackage">
          {currentHost && !solo ? (
            <button
              ref={trigger}
              type="button"
              className="waitingPackageTrigger"
              aria-label="게임 변경"
              aria-haspopup="dialog"
              aria-expanded={showPicker}
              disabled={locked}
              onClick={() => setPicker(true)}
            >
              <Jacket key={game} game={game} allowPhoto />
              <span>
                <Grid2X2 size={13} aria-hidden="true" /> 게임 고르기
              </span>
            </button>
          ) : (
            <div className="waitingPackageStatic">
              <Jacket key={game} game={game} allowPhoto={!solo} />
              <span>{seats(game)} 게임</span>
            </div>
          )}
        </div>
        <ul className="waitingSeating" aria-label="테이블 자리">
          {ordered.map((seat, index) => {
            const p = players[seat],
              spot = seatsOnTable[index] ?? [50, 86],
              isMine = seat === me,
              host = seat === s.host;
            const team =
              game === "yut" && (!rank || rank.division === "team")
                ? seat % 2 === 0
                  ? "청팀"
                  : "홍팀"
                : undefined;
            const className = "waitingSeat" + (p ? "" : " waitingSeatEmpty");
            const style = {
              "--seat-x": spot[0] + "%",
              "--seat-y": spot[1] + "%",
              "--seat-color": palette[seat % palette.length],
            } as CSSProperties;
            return (
              <li
                key={seat}
                className={className}
                style={style}
                data-waiting-seat={seat}
                data-own={(!!p && isMine) || undefined}
                data-away={(!!p && !p.online) || undefined}
              >
                {p ? (
                  <>
                    {rank ? (
                      <WaitingRankSeat
                        name={p.name}
                        avatar={p.avatar}
                        badge={rank.seats[seat] ?? null}
                        host={host}
                        own={isMine}
                        online={p.online}
                        team={team}
                        ready={rank.mode === "ranked" && !!rank.ready[seat]}
                        onOpen={onRankProfile}
                        onQuickOpen={
                          !solo
                            ? (anchor) =>
                                setContact({ seat, revision: s.rev, anchor })
                            : undefined
                        }
                      />
                    ) : (
                      <>
                        <SeatAvatar
                          avatar={p.avatar}
                          className="waitingSeatCoin"
                        />
                        <div className="waitingSeatCard">
                          <strong title={p.name}>{p.name}</strong>
                          <span className="waitingSeatNote">
                            {host && (
                              <>
                                <Crown size={12} aria-hidden="true" /> 방장
                              </>
                            )}
                            {isMine && <span>나</span>}
                            {!p.online ? (
                              <span>복귀 대기</span>
                            ) : team ? (
                              <span>{team}</span>
                            ) : !host && !isMine ? (
                              <span>참여자</span>
                            ) : null}
                          </span>
                        </div>
                      </>
                    )}
                    {!p.online && currentHost && (
                      <button
                        className="waitingRemove"
                        type="button"
                        title="이 자리 비우기"
                        disabled={locked}
                        onClick={() => send({ kind: "remove", seat })}
                      >
                        비우기
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {invite ? (
                      <button
                        type="button"
                        className="seatInvite waitingSeatCoin"
                        aria-haspopup="dialog"
                        aria-label={`빈 자리 ${seat + 1} · 친구 초대`}
                        disabled={locked}
                        onClick={(event) => invite(event.currentTarget)}
                      >
                        <Plus size={19} aria-hidden="true" />
                      </button>
                    ) : (
                      <span className="waitingSeatCoin" aria-hidden="true">
                        {String(seat + 1).padStart(2, "0")}
                      </span>
                    )}
                    <div className="waitingSeatCard">
                      <span className="waitingSeatNote">빈 자리</span>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="waitingControls">
        <div
          className="waitingControlsTools"
          aria-label="대기실 도구"
          role="group"
        >
          {tools}
        </div>
        {rank && rank.mode === "ranked" && (
          <WaitingRankConsent rank={rank} s={s} locked={locked} send={send} />
        )}
        <div className="waitingControlsStart">{start}</div>
      </div>
      {contact && (
        <SeatContactDialog
          s={s}
          target={contact}
          locked={locked}
          send={send}
          close={closeContact}
          profile={onRankProfile}
        />
      )}
      {showPicker && (
        <GameCollection
          game={game}
          current={players.length}
          locked={locked}
          close={closePicker}
          choose={(next) => {
            closePicker();
            send({ kind: "choose", game: next });
          }}
        />
      )}
    </section>
  );
}
