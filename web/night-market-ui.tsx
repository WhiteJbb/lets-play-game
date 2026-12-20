import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronUp,
  Landmark,
  MapPin,
  Ticket,
  Wallet,
  X,
} from "lucide-react";
import type { Move, Snapshot, Table } from "../shared/games.ts";
import type { LiveSnapshot } from "./session.ts";
import {
  nightSpaces,
  nightRoutes,
  type NightMarketView,
} from "../shared/night-market.ts";
import { CityArtwork, CityDeed, WorldMark } from "./night-city-deed.tsx";
import { airportCredit, currentCityDeal } from "./night-city-choices.ts";
import NightMarketScene from "./night-market-scene.tsx";
import type { WorldPresentation } from "./night-market-timing.ts";
import { marketSeatColors } from "./night-market-colors.ts";
import {
  NightNote,
  NightNoteStacks,
  walletOrder,
  won,
} from "./night-wallet-art.tsx";
import {
  airportTakeaway,
  lastWorldArrival,
  nightTurnPrompt,
  paymentDirection,
  paymentReason,
  purchaseRentPreview,
  worldLedger,
} from "./night-play-flow.ts";
import "./night-market-ui.css";
import "./night-play-flow.css";
import "./campaign-ledgers.css";
import { WorldBoardCard } from "./world-board-card.tsx";
import { WorldSpecialArt } from "./world-special-art.tsx";
import { TableSelect } from "./table-select.tsx";
import { rewardDebitPaid } from "./night-market-reward.ts";
import { SeatAvatar } from "./seat-avatar.tsx";

type Transfer = {
  id: string;
  kind: NightMarketView["history"][number]["kind"];
  city?: number;
  from?: number;
  to?: number;
  amount: number;
  notes: number[];
  text: string;
};
import { OutcomeDialog } from "./outcome-dialog.tsx";
export type NightMarketFinish = {
  host: boolean;
  solo: boolean;
  ready: boolean;
  ranked?: boolean;
  locked: boolean;
  start: () => void;
  cancel: () => void;
  rankContent?: ReactNode;
};
const keyOf = (move: Move) => move.key.split("@", 1)[0];
const unit = (n: number) => String(n + 1).padStart(2, "0");
const slotColor = (i: number) => marketSeatColors[i % marketSeatColors.length];
const isRealSeat = (seat: unknown): seat is number =>
  typeof seat === "number" && Number.isInteger(seat) && seat >= 0 && seat <= 4;
const party = (s: Snapshot, seat: unknown) =>
  isRealSeat(seat) ? (s.players[seat]?.name ?? "좌석 " + (seat + 1)) : "은행";

function DetailSheet({
  title,
  children,
  close,
  city = false,
  required = false,
  gallery = false,
}: {
  title: string;
  city?: boolean;
  required?: boolean;
  gallery?: boolean;
  children: ReactNode;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    node
      .querySelector<HTMLElement>("[data-night-autofocus]")
      ?.focus({ preventScroll: true });
    return () => {
      if (node.open) node.close();
    };
  }, []);
  return (
    <dialog
      className={
        "nightSheet shellSheet" +
        (city ? " nightCitySheet" : "") +
        (gallery ? " nightDeedAlbumSheet" : "")
      }
      aria-labelledby={id}
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!required) close();
      }}
      onClick={(e) => {
        if (!required && e.target === e.currentTarget) close();
      }}
    >
      <div className="nightSheetCard">
        <header>
          <h2
            id={id}
            tabIndex={city ? -1 : undefined}
            data-night-autofocus={city || undefined}
          >
            {title}
          </h2>
          {!required && (
            <button
              type="button"
              className="nightClose"
              onClick={close}
              aria-label="닫기"
              data-night-autofocus={city ? undefined : true}
            >
              <X size={21} />
            </button>
          )}
        </header>
        {children}
      </div>
    </dialog>
  );
}

function CashLog({ view, s }: { view: NightMarketView; s: Snapshot }) {
  const [table, setTable] = useState(false);
  const transfers = worldLedger(view.history, s.me, table);
  const names = s.players.map((p) => p.name);
  return (
    <section
      className="nightLog"
      aria-label={table ? "테이블 입출금 기록" : "내 입출금 기록"}
    >
      <header>
        <h3>최근 입출금</h3>
        <div className="nightLogScope" aria-label="입출금 범위">
          <button
            type="button"
            aria-pressed={!table}
            onClick={() => setTable(false)}
          >
            내 기록
          </button>
          <button
            type="button"
            aria-pressed={table}
            onClick={() => setTable(true)}
          >
            테이블 기록
          </button>
        </div>
      </header>
      {!transfers.length ? (
        <p>
          {table
            ? "아직 테이블 입출금 기록이 없어요."
            : "아직 내 지갑의 입출금이 없어요."}
        </p>
      ) : (
        <ol>
          {[...transfers]
            .slice(-12)
            .reverse()
            .map((e) => {
              const within = paymentDirection(e, s.me, names);
              return (
                <li
                  key={e.id}
                  data-cash-log-kind={e.kind}
                  data-cash-log-to={e.to ?? "bank"}
                  data-cash-log-from={e.from ?? "bank"}
                >
                  <span>
                    {within.sign === "+" ? (
                      <ArrowDownLeft size={14} aria-hidden color="#aee1cc" />
                    ) : within.sign === "−" ? (
                      <ArrowUpRight size={14} aria-hidden color="#e5ab91" />
                    ) : (
                      <ArrowRight size={13} aria-hidden color="#c4d6ec" />
                    )}
                    <span>
                      <strong>{paymentReason(e)}</strong>
                      <small>
                        {within.from} → {within.to}
                      </small>
                    </span>
                  </span>
                  <b>
                    {within.sign}
                    {won(e.amount)}
                  </b>
                </li>
              );
            })}
        </ol>
      )}
    </section>
  );
}

function LandingJournal({
  view,
  s,
  t,
  presenting,
  inspect,
}: {
  view: NightMarketView;
  s: Snapshot;
  t: Table;
  presenting: boolean;
  inspect: (tile: number) => void;
}) {
  const arrival = presenting ? undefined : lastWorldArrival(view);
  const names = s.players.map((p) => p.name);
  if (t.result)
    return (
      <section className="nightFlowNote" aria-label="최종 지도 도움말">
        <span className="nightFlowKicker">최종 지도</span>
        <h3 className="nightFlowHeading">마지막 도시 둘러보기</h3>
        <p>도시를 누르면 소유자, 통행료와 건설 상태를 볼 수 있어요.</p>
      </section>
    );
  if (!arrival) {
    const initial = !presenting && !view.movement && view.phase === "roll";
    return (
      <section className="nightFlowNote" aria-label="여행 안내">
        <span className="nightFlowKicker">
          {initial ? "첫 바퀴" : "이동 안내"}
        </span>
        <h3 className="nightFlowHeading">
          {initial
            ? "어디에 도착할까요?"
            : presenting
              ? "도착한 뒤 지폐가 이동해요"
              : "다음 목적지를 정해요"}
        </h3>
        <p>
          {initial
            ? "도시를 누르면 땅값과 통행료를 미리 볼 수 있어요."
            : presenting
              ? "말이 멈추면 이곳에 도착한 도시와 입출금 이유가 나와요."
              : "행동을 고르거나 주사위를 굴리면 다음 칸으로 이동해요."}
        </p>
      </section>
    );
  }
  const { move, tile, payments } = arrival;
  return (
    <section
      className="nightFlowNote"
      aria-label="최근 도착과 입출금"
      data-night-arrival={move.id}
    >
      <span className="nightFlowKicker">
        {move.actor === s.me
          ? "내 최근 도착"
          : party(s, move.actor) + " · 최근 도착"}
      </span>
      <h3 className="nightFlowHeading">{tile.name}</h3>
      <p>
        {move.kind === "flight"
          ? "전용기로 이동"
          : move.kind === "cruise"
            ? "일주선으로 이동"
            : move.path.length + "칸 이동"}
        {tile.kind === "city" && view.titles[tile.id]
          ? " · " + party(s, view.titles[tile.id]?.owner) + " 소유"
          : ""}
      </p>
      {!!payments.length && (
        <ol className="nightFlowReceipts" aria-label="이 이동의 입출금">
          {payments.slice(-3).map((row) => {
            const path = paymentDirection(row, s.me, names);
            return (
              <li
                key={row.id}
                data-receipt-kind={row.kind}
                data-personal={
                  path.sign === "+"
                    ? "income"
                    : path.sign === "−"
                      ? "payment"
                      : undefined
                }
              >
                <strong>{paymentReason(row)}</strong>
                <small>
                  {path.from} → {path.to}
                </small>
                <b>
                  {path.sign}
                  {won(row.amount)}
                </b>
              </li>
            );
          })}
        </ol>
      )}
      <button
        type="button"
        className="nightFlowInspect"
        onClick={() => inspect(tile.id)}
      >
        <MapPin size={13} aria-hidden />
        {tile.kind === "city" ? "도시 정보 보기" : "칸 효과 보기"}
      </button>
    </section>
  );
}

function WalletSheet({
  s,
  view,
  close,
  openCity,
}: {
  s: Snapshot;
  view: NightMarketView;
  close: () => void;
  openCity: (id: number) => void;
}) {
  const [tab, setTab] = useState<"notes" | "assets">("notes");
  return (
    <DetailSheet title="내 지갑" close={close} gallery={tab === "assets"}>
      <div className="nightWalletHeadline">
        <p>
          보유 현금<strong>{won(view.wallets[s.me])}</strong>
        </p>
        <p>
          지금 매각하면<strong>{won(view.saleValue[s.me])}</strong>
        </p>
      </div>
      <div className="nightTabs" aria-label="지갑 구분">
        <button
          type="button"
          aria-pressed={tab === "notes"}
          onClick={() => setTab("notes")}
        >
          <Wallet size={15} />
          지폐와 입출금
        </button>
        <button
          type="button"
          aria-pressed={tab === "assets"}
          onClick={() => setTab("assets")}
        >
          <Landmark size={15} />
          보유 도시
        </button>
      </div>
      {tab === "notes" ? (
        <>
          <NightNoteStacks counts={view.bills} expanded />
          <p className="nightWalletFine">
            여행 테마 게임 머니 · 실제 화폐나 누적 자산이 아니에요.
          </p>
          <CashLog view={view} s={s} />
        </>
      ) : (
        <TitleList s={s} view={view} openCity={openCity} />
      )}
    </DetailSheet>
  );
}

function TitleList({
  s,
  view,
  openCity,
}: {
  s: Snapshot;
  view: NightMarketView;
  openCity: (id: number) => void;
}) {
  const owned = nightSpaces.filter(
    (tile) => tile.kind === "city" && view.titles[tile.id]?.owner === s.me,
  );
  return (
    <div className="nightOwnedList">
      <div className="nightValueStrip">
        <p>
          보유 도시 <b>{owned.length}곳</b>
        </p>
        <p>
          최종 평가액 <b>{won(view.propertyValue[s.me])}</b>
        </p>
      </div>
      {!owned.length ? (
        <p className="nightQuiet">아직 소유한 도시가 없어요.</p>
      ) : (
        <ol className="nightDeedGallery">
          {owned.map((tile) => {
            const title = view.titles[tile.id]!;
            const build =
              tile.kind === "city" ? tile.modelsByLevel[title.level] : null;
            const route = view.routes.find(
              (r) =>
                r.owner === s.me &&
                tile.kind === "city" &&
                r.id === tile.routeId,
            );
            return (
              <li key={tile.id}>
                <button
                  type="button"
                  className="nightDeedCollectible"
                  aria-label={tile.name + " 증서 열기"}
                  style={
                    {
                      "--deed-owner": marketSeatColors[title.owner],
                    } as CSSProperties
                  }
                  onClick={() => openCity(tile.id)}
                >
                  <span className="nightDeedCollectibleSerial">
                    도시 소유 증서 <b>No. {String(tile.id).padStart(2, "0")}</b>
                  </span>
                  <CityArtwork tile={tile.id} thumbnail />
                  <span className="nightDeedCollectibleTitle">
                    <strong>{tile.name}</strong>
                    <span>{build ?? "토지 보유 · 빈 부지"}</span>
                  </span>
                  <span className="nightDeedCollectibleFacts">
                    <span>
                      현재 통행료<b>{won(view.rent[tile.id])}</b>
                    </span>
                    <span>
                      연결 노선<b>{route ? "개통" : "미개통"}</b>
                    </span>
                  </span>
                  <span className="nightDeedCollectibleFoot">
                    <span className="nightDeedOwnerSeal">
                      {String(title.owner + 1).padStart(2, "0")}
                      <small>내 도시</small>
                    </span>
                    <span>
                      개발 {title.level} / 3 단계
                      <br />
                      <b>증서 자세히 보기 ↗</b>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function Inspection({
  tileId,
  s,
  view,
  close,
  openCity,
}: {
  tileId: number;
  s: Snapshot;
  view: NightMarketView;
  close: () => void;
  openCity: () => void;
}) {
  const tile = nightSpaces[tileId];
  if (!tile) return null;
  const title = view.titles[tileId],
    level = title?.level ?? 0;
  const route =
    tile.kind === "city"
      ? nightRoutes.find((r) => r.id === tile.routeId)
      : undefined;
  const routeOwner = route
    ? view.routes.find((r) => r.id === route.id)?.owner
    : undefined;
  const network =
    tile.kind === "city" ? purchaseRentPreview(view, tile.id, s.me) : undefined;
  return (
    <aside className="nightInspection" aria-label={tile.name + " 증서"}>
      <div className="nightInspectHead">
        <div>
          <small>{tile.kind === "city" ? "도시 증서" : "특별 칸"}</small>
          <strong>{tile.name}</strong>
        </div>
        <button type="button" aria-label="도시 정보 닫기" onClick={close}>
          <X size={15} />
        </button>
      </div>
      {tile.kind === "city" ? (
        <>
          <dl>
            <div>
              <dt>소유</dt>
              <dd>
                {title
                  ? unit(title.owner) + " · " + party(s, title.owner)
                  : "미매입"}
              </dd>
            </div>
            <div>
              <dt>{title ? "현재 통행료" : "토지 가격"}</dt>
              <dd>{won(title ? view.rent[tileId] : tile.price)}</dd>
            </div>
            <div>
              <dt>건물</dt>
              <dd>{tile.modelsByLevel[level] ?? "빈 부지"}</dd>
            </div>
            {route && (
              <div>
                <dt>연결 노선</dt>
                <dd>
                  {route.name}
                  {isRealSeat(routeOwner) ? " · 개통" : ""}
                </dd>
              </div>
            )}
          </dl>
          {network?.partner && (
            <p className="nightRouteCue">
              두 도시를 함께 소유하면 각각 통행료가 {won(network.bonus)} 올라요.
              연결 도시: {network.partner.name}.
            </p>
          )}
          <button className="nightInspectDeed" type="button" onClick={openCity}>
            <WorldMark kind="deed" />
            증서 크게 보기
          </button>
          {title?.owner === s.me && (
            <small>공사는 내 말이 다시 도착했을 때만 할 수 있어요.</small>
          )}
        </>
      ) : (
        <p>
          {tile.kind === "airport"
            ? airportTakeaway()
            : tile.kind === "transfer"
              ? "다음 일반 턴에 주사위 합계를 한 칸 조정할 수 있어요."
              : tile.kind === "auction"
                ? "도착한 사람이 미매입 도시를 골라 비공개 경매에 올려요."
                : tile.kind === "cruise"
                  ? "3칸 또는 6칸 앞으로 이동해요."
                  : tile.kind === "expo"
                    ? "박람회 지원금을 받아요."
                    : "여행 카드 한 장을 뽑아요."}
        </p>
      )}
    </aside>
  );
}

function MarketChoiceSelect({
  moves,
  action,
  onMove,
  locked,
}: {
  moves: Move[];
  action: string;
  onMove: (key: string) => void;
  locked: boolean;
}) {
  const [pick, setPick] = useState(moves[0]?.key ?? "");
  const chosen = moves.find((m) => m.key === pick) ?? moves[0];
  if (!chosen) return null;
  const auction = action === "marketAuction",
    auctionBid = action === "marketBid";
  const info = auction
    ? "경매에 올릴 도시"
    : auctionBid
      ? "비공개 입찰가"
      : action === "marketFlight"
        ? "도착할 내 도시"
        : "매각할 도시";
  const send = auction
    ? "경매 열기"
    : auctionBid
      ? "입찰 확정"
      : action === "marketFlight"
        ? "전용기 출발"
        : "은행에 매각";
  return (
    <div className="nightChoiceSelect" data-action={action}>
      <label>
        <span>{info}</span>
        <TableSelect
          label={info}
          value={chosen.key}
          onValueChange={setPick}
          disabled={locked}
        >
          {moves.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </TableSelect>
      </label>
      <button
        type="button"
        className="nightPrimary"
        disabled={locked}
        onClick={() => onMove(chosen.key)}
        data-market-choice={keyOf(chosen)}
      >
        {send}
        <ArrowRight size={15} />
      </button>
    </div>
  );
}
function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 300);
    return () => window.clearInterval(id);
  }, [until]);
  return (
    <span className="nightDeadline" aria-label="입찰 남은 시간">
      {Math.max(0, Math.ceil((until - now) / 1000))}초
    </span>
  );
}

function CommandDock({
  s,
  t,
  view,
  locked,
  onMove,
  presentation,
  presenting,
  confirmedDelta,
  rollCentered,
  deedCentered,
  travelCentered,
}: {
  s: Snapshot;
  t: Table;
  view: NightMarketView;
  locked: boolean;
  onMove: (key: string) => void;
  presentation: WorldPresentation;
  presenting: boolean;
  confirmedDelta?: number;
  rollCentered: boolean;
  deedCentered: boolean;
  travelCentered: boolean;
}) {
  const mine = t.turn === s.me;
  const actions = t.moves ?? [];
  const selector = [
    "marketAuction",
    "marketBid",
    "marketFlight",
    "marketSell",
  ] as const;
  const command = selector.find(
    (id) =>
      !(travelCentered && id === "marketFlight") &&
      !(view.phase === "liquidate" && id === "marketSell") &&
      actions.some((m) => keyOf(m).startsWith(id + ":")),
  );
  const extra = actions.filter((m) => {
    const key = keyOf(m);
    return (
      !selector.some((prefix) => key.startsWith(prefix + ":")) &&
      !(rollCentered && key === "roll") &&
      !key.startsWith("marketAdjust:") &&
      !(travelCentered && key.startsWith("marketCruise:")) &&
      !(
        view.phase === "takeover" && /^(marketTakeover|marketSkip)$/.test(key)
      ) &&
      !(deedCentered && /^(marketBuy|marketBuild|marketSkip)$/.test(key))
    );
  });
  const auction = view.auction;
  const showControls = !presenting || !!auction;
  const building = view.construction;
  const tile = nightSpaces[view.landed ?? view.positions[t.turn]],
    isPurchase = view.phase === "purchase" && tile?.kind === "city";
  const acting =
    presentation.actor ??
    (view.phase === "transfer" ? t.turn : view.movement?.actor) ??
    t.turn;
  const faces =
    presentation.phase === "dice" && presenting
      ? undefined
      : (presentation.dice ??
        (!presenting &&
        (view.phase === "transfer" || view.movement?.kind === "dice")
          ? view.dice
          : undefined));
  const who = t.result
    ? "게임 종료"
    : auction
      ? "동시 비공개 경매"
      : presentation.reward
        ? party(s, presentation.reward.actor) + " 도착"
        : presenting
          ? acting === s.me
            ? "내 이동"
            : party(s, acting) + " 이동"
          : mine
            ? "내 차례"
            : party(s, t.turn) + " 차례";
  const place =
    presentation.phase === "landing" && typeof presentation.tile === "number"
      ? nightSpaces[presentation.tile]?.name
      : undefined;
  const prompt = nightTurnPrompt(
    view,
    t.turn,
    mine,
    actions.length,
    Boolean(t.result),
    view.bankrupt[s.me],
  );
  // The center already carries the primary roll instruction. Use the rail
  // for destination context, while observers and motion keep their status.
  const centeredReady = rollCentered && !presenting && !auction && !t.result;
  let heading = centeredReady
    ? (nightSpaces[view.positions[s.me]]?.name ?? "현재 도시") +
      "에서 다음 도시로"
    : prompt.title;
  if (presenting && !auction)
    heading = presentation.reward
      ? presentation.reward.card
        ? "여행 카드를 확인해요"
        : "환승권을 받았어요"
      : presentation.phase === "dice"
        ? "주사위 굴리는 중"
        : presentation.phase === "windup"
          ? faces
            ? "주사위 결과"
            : "출발 준비"
          : presentation.phase === "travel"
            ? "말이 이동 중이에요"
            : presentation.phase === "landing" && place
              ? place + " 도착"
              : "이동을 준비하고 있어요";

  return (
    <section
      className="nightCommandDock"
      aria-label={centeredReady ? "다음 이동 안내" : "지금 할 행동"}
      data-acting={presenting ? "motion" : actions.length ? "self" : "other"}
      data-presentation={
        !presenting
          ? "ready"
          : presentation.phase === "ready"
            ? "pending"
            : presentation.phase
      }
    >
      <div className="nightCommandInfo">
        <div className="nightCommandTop">
          <div className="nightTurnStamp">
            {!centeredReady && <span>{who}</span>}
            <span>
              {view.round}/{view.rounds} 라운드
            </span>
          </div>
          {auction && <Countdown until={auction.expiresAt} />}
          {faces && !t.result && (
            <output
              className="nightDiceReceipt"
              data-dice-total={faces[0] + faces[1]}
              aria-label={`주사위 ${faces[0]} 더하기 ${faces[1]}, 합계 ${faces[0] + faces[1]}`}
            >
              <span aria-hidden>주사위</span>
              <b aria-hidden>{faces[0]}</b>
              <span aria-hidden>+</span>
              <b aria-hidden>{faces[1]}</b>
              <span aria-hidden>=</span>
              <strong aria-hidden>{faces[0] + faces[1]}</strong>
            </output>
          )}
        </div>
        <strong className="nightCommandTitle" role="status">
          {heading}
        </strong>
        {showControls &&
          !t.result &&
          (auction ? (
            <p className="nightCommandDetail">
              {nightSpaces[auction.city]?.name} · 응답{" "}
              {auction.replied.filter((r, i) => r && !view.bankrupt[i]).length}{" "}
              / {view.bankrupt.filter((x) => !x).length}명
              {auction.ownBid !== undefined
                ? " · 내 입찰 " + won(auction.ownBid)
                : ""}
            </p>
          ) : building ? (
            <dl className="nightCommandFacts" aria-label="건설 견적">
              <div>
                <dt>{building.name} 비용</dt>
                <dd>{won(building.cost)}</dd>
              </div>
              <div>
                <dt>변경 후 통행료</dt>
                <dd>{won(building.rent)}</dd>
              </div>
              <div>
                <dt>결제 후 현금</dt>
                <dd>
                  {building.balance >= 0 ? won(building.balance) : "현금 부족"}
                </dd>
              </div>
            </dl>
          ) : isPurchase ? (
            <dl className="nightCommandFacts" aria-label="토지 매입 정보">
              <div>
                <dt>땅값</dt>
                <dd>{won(tile.price)}</dd>
              </div>
              <div>
                <dt>기본 통행료</dt>
                <dd>{won(tile.baseRent)}</dd>
              </div>
            </dl>
          ) : view.debt ? (
            <p className="nightCommandDetail">
              {party(s, view.debt.payer)} → {party(s, view.debt.payee)} · 지급액{" "}
              {won(view.debt.amount)}
            </p>
          ) : null)}
        {!presenting &&
          !t.result &&
          prompt.hint &&
          !isPurchase &&
          !building && <p className="nightPhaseHint">{prompt.hint}</p>}
      </div>
      {presenting && !auction && (
        <p className="nightArrivalNote">
          {presentation.reward
            ? "카드를 확인하면 다음 행동으로 이어져요."
            : confirmedDelta
              ? `입출금 확정 ${confirmedDelta > 0 ? "+" : "−"}${won(Math.abs(confirmedDelta))} · 도착 후 지폐가 이동해요.`
              : "도착한 뒤 다음 행동을 고를 수 있어요."}
        </p>
      )}
      {showControls && (command || extra.length > 0) && (
        <div className="nightCommands">
          {command && (
            <MarketChoiceSelect
              moves={actions.filter((m) => keyOf(m).startsWith(command + ":"))}
              action={command}
              locked={locked}
              onMove={onMove}
            />
          )}
          {extra.map((move) => {
            const base = keyOf(move);
            const quiet = /Skip|PassBid|Forfeit/.test(base);
            return (
              <button
                type="button"
                key={move.key}
                data-market-choice={base}
                disabled={locked}
                className={quiet ? "nightSecondary" : "nightPrimary"}
                onClick={() => onMove(move.key)}
              >
                {base.startsWith("marketAdjust:") ? (
                  <Ticket size={15} aria-hidden />
                ) : null}
                {move.label}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function PlayerRail({
  view,
  s,
  t,
  owner,
  setOwner,
}: {
  view: NightMarketView;
  s: Snapshot;
  t: Table;
  owner: number | null;
  setOwner: (seat: number | null) => void;
}) {
  return (
    <aside className="nightPlayerRail" aria-label="참가자와 현금">
      <header>
        <span>
          <strong>함께 여행 중</strong>
        </span>
        <small>
          {view.round} / {view.rounds} 라운드
        </small>
      </header>
      <ol>
        {s.players.map((p, i) => {
          const current = !t.result && t.turn === i,
            city = nightSpaces[view.positions[i]];
          return (
            <li
              key={i}
              data-market-seat={i}
              data-is-turn={current}
              data-you={s.me === i}
              data-bankrupt={!!view.bankrupt[i]}
              style={{ "--seat-color": slotColor(i) } as CSSProperties}
            >
              <button
                type="button"
                aria-pressed={owner === i}
                onClick={() => setOwner(owner === i ? null : i)}
                aria-label={p.name + " 노선 보기"}
                aria-description={
                  (s.me === i ? "내 자리 · " : "") +
                  (current ? "현재 차례 · " : "") +
                  "현금 " +
                  won(view.wallets[i])
                }
              >
                <span className="campaignSeatPortrait">
                  <SeatAvatar avatar={p.avatar} playSeat={i} />
                  <small>{unit(i)}</small>
                </span>
                <span className="nightSeatInfo">
                  <span className="nightSeatName">
                    <strong title={p.name}>{p.name}</strong>
                    {s.me === i && <b>나</b>}
                  </span>
                  <small>
                    {view.bankrupt[i]
                      ? p.departed
                        ? "파산 · 나감"
                        : "파산 · 관전"
                      : !p.online
                        ? "재접속 대기"
                        : current
                          ? "현재 차례"
                          : city?.name}
                  </small>
                </span>
                <span className="campaignSeatMoney">
                  <small>현금</small>
                  <b className="nightSeatCash">{won(view.wallets[i])}</b>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <small className="nightRailHint">
        좌석을 누르면 보유 노선을 모아 봐요.
      </small>
    </aside>
  );
}

function Settlement({
  view,
  s,
  t,
  finish,
  accounting,
  showMap,
}: {
  view: NightMarketView;
  s: Snapshot;
  t: Table;
  finish?: NightMarketFinish;
  accounting: () => void;
  showMap: () => void;
}) {
  const rank = s.players
    .map((p, seat) => ({
      p,
      seat,
      score: view.worth[seat],
      out: !!view.bankrupt[seat],
    }))
    .sort(
      (a, b) =>
        Number(a.out) - Number(b.out) || b.score - a.score || a.seat - b.seat,
    );
  return (
    <section
      className="nightSettlement"
      aria-label="세계일주 최종 정산"
      tabIndex={-1}
    >
      <div>
        <p>세계일주 · 최종 정산</p>
        <h2>{t.result?.replace(/!$/, "") ?? "항공편 종료"}</h2>
      </div>
      <ol>
        {rank.map(({ p, seat, score }) => (
          <li
            key={seat}
            data-won={
              !view.bankrupt[seat] &&
              (t.finalOutcomes
                ? t.finalOutcomes[seat] !== "loss"
                : score === rank[0]?.score)
            }
          >
            <span>
              <i style={{ background: slotColor(seat) }} />
              {p.name}
            </span>
            <small>
              현금 {won(view.wallets[seat])} + 도시 평가액{" "}
              {won(view.propertyValue[seat])}
            </small>
            <strong>{won(score)}</strong>
          </li>
        ))}
      </ol>
      {finish?.rankContent}
      <div className="nightResultActions">
        <button className="nightSecondary" onClick={showMap}>
          최종 지도
        </button>
        <button className="nightSecondary" onClick={accounting}>
          내 지갑과 증서
        </button>
        {finish?.host ? (
          <>
            <button
              className="nightPrimary finishPrimary"
              disabled={!finish.ready}
              onClick={finish.start}
            >
              다시 하기
              <ArrowRight size={15} />
            </button>
            {!finish.solo && (
              <button
                className="nightSecondary"
                disabled={finish.locked}
                onClick={finish.cancel}
              >
                대기실로
              </button>
            )}
          </>
        ) : finish?.ranked ? null : (
          <small>다음 판은 방장이 시작해요.</small>
        )}
      </div>
    </section>
  );
}

type Flight = Transfer & {
  dx: number;
  dy: number;
  x: number;
  y: number;
  delay: number;
  deed?: { x: number; y: number; dx: number; dy: number; city: string };
};
const billsInFlight = (counts: readonly number[]) => {
  const visible: number[] = [];
  for (let i = walletOrder.length - 1; i >= 0 && visible.length < 3; i--) {
    for (let k = 0; k < (counts[i] ?? 0) && visible.length < 3; k++)
      visible.push(i);
  }
  return visible.length ? visible : [0];
};
function NightCashMotion({
  view,
  s,
  stage,
  presenting,
}: {
  view: NightMarketView;
  s: LiveSnapshot;
  stage: RefObject<HTMLDivElement | null>;
  presenting: boolean;
}) {
  const pending = useRef<NightMarketView["history"]>([]);
  const seen = useRef<Set<string>>(new Set());
  const initialized = useRef(false);
  const lifetime = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(lifetime.current), []);
  const [flights, launch] = useState<Flight[]>([]);
  const [last, announce] = useState<Transfer>();
  const [airport, showAirport] = useState<Transfer>();
  const airportLifetime = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(airportLifetime.current), []);
  useLayoutEffect(() => {
    const rows = view.history;
    const ids = seen.current;
    const fresh = rows.filter((e) => !ids.has(String(e.id)));
    rows.forEach((e) => ids.add(String(e.id)));
    if (!initialized.current || s.silent) {
      initialized.current = true;
      pending.current = [];
      window.clearTimeout(lifetime.current);
      launch([]);
      announce(undefined);
      window.clearTimeout(airportLifetime.current);
      showAirport(undefined);
      return;
    }
    const element = stage.current;
    if (!element) return;
    const changes = fresh.filter(
      (e) =>
        e.amount !== undefined &&
        e.amount > 0 &&
        (e.notes?.some((n) => n > 0) ?? false),
    );
    // The authority already reflected the amounts. Only the readable local
    // receipt waits for the token to arrive; a silent snapshot never queues.
    if (presenting) {
      if (changes.length)
        pending.current = [...pending.current, ...changes].slice(-3);
      return;
    }
    const batch = [...pending.current, ...changes].slice(-3);
    pending.current = [];
    if (!batch.length) return;
    const frame = element.getBoundingClientRect();
    const rect = (selector: string) =>
      element.querySelector<HTMLElement>(selector)?.getBoundingClientRect();
    const point = (box: DOMRect | undefined) =>
      box
        ? {
            x: box.left - frame.left + box.width / 2,
            y: box.top - frame.top + box.height / 2,
          }
        : undefined;
    const bank = point(rect("[data-market-bank]")) ?? {
      x: frame.width * 0.41,
      y: frame.height * 0.44,
    };
    const wallet = point(rect("[data-market-wallet]")) ?? {
      x: frame.width * 0.22,
      y: frame.height * 0.86,
    };
    const dest = (seat: unknown) => {
      if (!isRealSeat(seat)) return bank;
      if (seat === s.me) return wallet;
      return (
        point(rect('[data-market-seat="' + seat + '"]')) ?? {
          x: frame.width * 0.9,
          y: frame.height * 0.29,
        }
      );
    };
    const reduced =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.visibilityState === "hidden";
    const next = batch.map((e, i): Flight => {
      const a = dest(e.from),
        b = dest(e.to);
      const city = e.city !== undefined ? nightSpaces[e.city] : undefined;
      const owns =
        (e.kind === "purchase" ||
          e.kind === "auction" ||
          e.kind === "takeover") &&
        city &&
        isRealSeat(e.actor);
      const edge = owns
        ? (point(
            rect(
              '[data-market-world-tile="' +
                e.city +
                '"],[data-market-tile="' +
                e.city +
                '"]',
            ),
          ) ?? bank)
        : bank;
      const receiver =
        owns && e.actor === s.me
          ? (point(rect("[data-market-deeds]")) ?? wallet)
          : dest(e.actor);
      return {
        id: String(e.id),
        kind: e.kind,
        city: e.city,
        from: e.from,
        to: e.to,
        amount: e.amount!,
        notes: e.notes ?? [],
        text: e.text,
        x: a.x,
        y: a.y,
        dx: b.x - a.x,
        dy: b.y - a.y,
        delay: i * 200,
        deed: owns
          ? {
              x: edge.x,
              y: edge.y,
              dx: receiver.x - edge.x,
              dy: receiver.y - edge.y,
              city: city.name,
            }
          : undefined,
      };
    });
    const airportFlight = next.find((e) => e.kind === "airport");
    announce(next.at(-1));
    if (airportFlight) {
      showAirport(airportFlight);
      window.clearTimeout(airportLifetime.current);
      airportLifetime.current = window.setTimeout(
        () => showAirport(undefined),
        4400,
      );
    }
    if (reduced) return;
    launch(next);
    window.clearTimeout(lifetime.current);
    lifetime.current = window.setTimeout(() => launch([]), 1450);
  }, [view.history, s.me, s.silent, stage, presenting]);
  return (
    <>
      <div className="nightMoneyFlightLayer" aria-hidden="true">
        {flights.map((f) => (
          <div
            key={f.id}
            data-money-id={f.id}
            data-money-kind={f.kind}
            data-money-from={isRealSeat(f.from) ? f.from : "bank"}
            data-money-to={isRealSeat(f.to) ? f.to : "bank"}
            data-money-amount={f.amount}
            className="nightMoneyGroup"
            style={
              {
                "--mx": f.x + "px",
                "--my": f.y + "px",
                "--tx": f.dx + "px",
                "--ty": f.dy + "px",
                "--flight-delay": f.delay + "ms",
              } as CSSProperties
            }
          >
            {billsInFlight(f.notes).map((note, i) => (
              <span
                className="nightMoneyNote"
                key={i}
                style={{ "--note-index": i } as CSSProperties}
              >
                <NightNote index={note} mini />
              </span>
            ))}
            <b className="nightMoneyTicket nightCashVisualReason">
              <span>
                {paymentReason(f)} · {won(f.amount)}
              </span>
              <small>
                {party(s, f.from)} → {party(s, f.to)}
              </small>
            </b>
            {f.deed && (
              <span
                className="nightDeedFlight"
                style={
                  {
                    "--deed-x": f.deed.x + "px",
                    "--deed-y": f.deed.y + "px",
                    "--deed-tx": f.deed.dx + "px",
                    "--deed-ty": f.deed.dy + "px",
                  } as CSSProperties
                }
              >
                <Landmark size={15} /> {f.deed.city} 증서
              </span>
            )}
          </div>
        ))}
      </div>
      {airport && (
        <div
          className="nightAirportReceipt"
          role="status"
          aria-atomic="true"
          data-airport-receipt={airport.id}
        >
          <WorldSpecialArt kind="airport" compact />
          <span>
            <small>{party(s, airport.to)} · 출발 공항 보너스</small>
            <b>+{won(airport.amount)}</b>
          </span>
        </div>
      )}
      <span
        className="nightSr"
        role="status"
        aria-atomic="true"
        data-confirmed-cash-event={last?.id}
        data-confirmed-cash-from={last ? (last.from ?? "bank") : undefined}
        data-confirmed-cash-to={last ? (last.to ?? "bank") : undefined}
        data-confirmed-cash-amount={last?.amount}
      >
        {last && last.kind !== "airport"
          ? party(s, last.from) +
            "에서 " +
            party(s, last.to) +
            ", " +
            won(last.amount) +
            ". " +
            last.text
          : ""}
      </span>
    </>
  );
}

export default function NightMarketSession({
  s,
  t,
  view,
  board,
  locked,
  move,
  finish,
}: {
  s: LiveSnapshot;
  t: Table;
  view: NightMarketView;
  board: string;
  locked: boolean;
  move: (key: string) => void;
  finish?: NightMarketFinish;
}) {
  const stage = useRef<HTMLDivElement>(null),
    opener = useRef<HTMLElement | null>(null),
    deeds = useRef<HTMLButtonElement>(null);
  const [inspect, setInspect] = useState<number | null>(null);
  const inspectSource = useRef<"map" | "journal">("map");
  const [routeOwner, setRouteOwner] = useState<number | null>(null);
  const [sheet, setSheet] = useState<"wallet" | "deeds">();
  const [requestedDeal, requestDeal] = useState<string>();
  const [dismissedDeal, dismissDeal] = useState<string>();
  const [readCity, setReadCity] = useState<number>();
  const [pauseDeal, setPauseDeal] = useState<string>();
  const nextAction = useRef<HTMLButtonElement>(null);
  const [stageMotion, setStageMotion] = useState<WorldPresentation>({
    phase: "ready",
  });
  const activeCue =
    view.phase === "transfer" && view.dice
      ? `transfer:${view.round}:${t.turn}`
      : view.movement?.id;
  const validCue = activeCue !== undefined && !s.silent;
  const motionReady = stageMotion.id === activeCue;
  const presenting =
    validCue && (!motionReady || stageMotion.phase !== "ready");
  const presentation: WorldPresentation = stageMotion;
  // Auctions are timed on the server. Never make an eligible bidder wait
  // for another player's local animation before seeing the deadline/actions.
  const reward = stageMotion.reward;
  const [receiptDismissed, setReceiptDismissed] = useState<number>();
  const dismissReward = () => setReceiptDismissed(reward?.id);
  const waitingReceipt = !!reward;
  const delayActions =
    (presenting || waitingReceipt) && view.phase !== "auction";
  const deal = !t.result
    ? currentCityDeal(view, t.turn, s.me, t.moves)
    : undefined;
  const roll =
    !t.result && !delayActions && t.turn === s.me
      ? t.moves.find((m) => keyOf(m) === "roll")
      : undefined;
  const flightMoves = roll
    ? t.moves.filter((m) => keyOf(m).startsWith("marketFlight:"))
    : [];
  const cruiseMoves =
    !delayActions && !t.result && t.turn === s.me && view.phase === "cruise"
      ? t.moves.filter((m) => keyOf(m).startsWith("marketCruise:"))
      : [];
  const takeover =
    !delayActions && !t.result && t.turn === s.me && view.phase === "takeover"
      ? view.takeover
      : undefined;
  const liquidation =
    !delayActions && !t.result && t.turn === s.me && view.phase === "liquidate"
      ? view.debt
      : undefined;
  const dealId = deal?.id;
  const airport = airportCredit(view);
  const pauseForArrival = Boolean(dealId && airport && !s.silent);
  useEffect(() => {
    if (!dealId || delayActions || !pauseForArrival) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPauseDeal(dealId);
      return;
    }
    // Let the money enter the wallet before a native dialog dims the board.
    const handle = window.setTimeout(() => setPauseDeal(dealId), 770);
    return () => window.clearTimeout(handle);
  }, [dealId, delayActions, pauseForArrival]);
  useLayoutEffect(() => {
    setSheet(undefined);
    setReadCity(undefined);
  }, [activeCue]);
  const actionableDeal = Boolean(dealId && !delayActions);
  const showDeal = Boolean(
    actionableDeal &&
    !sheet &&
    readCity === undefined &&
    (requestedDeal === dealId ||
      (dismissedDeal !== dealId && (!pauseForArrival || pauseDeal === dealId))),
  );
  const detail = readCity === undefined ? undefined : nightSpaces[readCity];
  const liveBalance = view.wallets[s.me];
  const seenBalance = useRef(liveBalance);
  const [settling, setSettling] = useState<{
    id: number | string | undefined;
    delta: number;
  }>();
  useLayoutEffect(() => {
    const change = liveBalance - seenBalance.current;
    seenBalance.current = liveBalance;
    if (!presenting || s.silent) {
      setSettling(undefined);
    } else if (change) {
      setSettling((earlier) => ({
        id: activeCue,
        delta: change + (earlier?.id === activeCue ? (earlier?.delta ?? 0) : 0),
      }));
    }
  }, [activeCue, liveBalance, presenting, s.silent]);
  useLayoutEffect(() => {
    const panel = stage.current;
    if (!panel) return;
    const query = window.matchMedia("(min-width: 900px)");
    const room = panel.closest(".roomStage"),
      wrapper = panel.closest(".frame");
    let handle = 0;
    const measure = () => {
      cancelAnimationFrame(handle);
      handle = requestAnimationFrame(() => {
        if (!query.matches) {
          panel.style.removeProperty("--night-height");
          return;
        }
        const top =
          panel.getBoundingClientRect().top +
          (room?.classList.contains("immersive") ? 0 : window.scrollY);
        const available =
          (window.visualViewport?.height ?? window.innerHeight) -
          Math.max(0, top) -
          12;
        panel.style.setProperty(
          "--night-height",
          Math.max(374, Math.floor(available)) + "px",
        );
      });
    };
    const watcher = new ResizeObserver(measure);
    const roomTitle = room?.querySelector(".roomTitle"),
      account = wrapper?.querySelector(":scope > header");
    if (roomTitle) watcher.observe(roomTitle);
    if (account) watcher.observe(account);
    query.addEventListener("change", measure);
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    measure();
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(handle);
      query.removeEventListener("change", measure);
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, []);
  function close() {
    setReadCity(undefined);
    setSheet(undefined);
    window.requestAnimationFrame(() =>
      opener.current?.focus({ preventScroll: true }),
    );
  }
  function reveal(which: "wallet" | "deeds", start?: HTMLElement) {
    if (delayActions) return;
    opener.current = start ?? deeds.current;
    setSheet(which);
  }
  function openCity(id: number, from?: HTMLElement) {
    if (delayActions) return;
    if (from) opener.current = from;
    setSheet(undefined);
    setReadCity(id);
  }
  function hideDeed() {
    dismissDeal(dealId);
    requestDeal(undefined);
    window.requestAnimationFrame(() =>
      nextAction.current?.focus({ preventScroll: true }),
    );
  }
  function openInspection(tile: number, source: "map" | "journal") {
    inspectSource.current = source;
    setInspect(tile);
    if (source === "journal")
      window.requestAnimationFrame(() =>
        stage.current
          ?.querySelector<HTMLElement>(".nightInspectHead button")
          ?.focus({ preventScroll: true }),
      );
  }
  function closeInspection() {
    const tile = inspect;
    const selector =
      inspectSource.current === "journal"
        ? ".nightFlowInspect"
        : '[data-market-world-tile="' + tile + '"]';
    setInspect(null);
    window.requestAnimationFrame(() => {
      const area = stage.current;
      const focus =
        area?.querySelector<HTMLElement>(selector) ??
        document.getElementById(board);
      focus?.focus({ preventScroll: true });
    });
  }
  const submitted = useRef(false);
  useEffect(() => {
    if (!locked) submitted.current = false;
  }, [locked, s.rev]);
  function send(key: string) {
    if (
      submitted.current ||
      locked ||
      delayActions ||
      !t.moves.some((m) => m.key === key)
    )
      return;
    submitted.current = true;
    move(key);
  }
  const owned = view.titles.filter((tile) => tile?.owner === s.me).length;
  return (
    <section
      className="nightMarketTable"
      ref={stage}
      data-night-phase={view.phase}
      data-turn={t.turn}
      aria-label="세계 도시 보드"
    >
      <div className="nightMarketHall">
        <div className="nightMarketMap" id={board} tabIndex={-1}>
          <NightMarketScene
            market={view}
            players={s.players}
            active={t.turn}
            own={s.me}
            selectedTile={
              inspect ?? (presenting ? null : (view.landed ?? null))
            }
            routeOwner={routeOwner}
            onInspect={(tile) => openInspection(tile, "map")}
            onMove={send}
            onPresentation={setStageMotion}
            receiptDismissed={receiptDismissed}
            silent={!!s.silent}
          />
          {!presenting && view.phase === "transfer" && t.turn !== s.me && (
            <div className="nightTransferWaiting" role="status">
              <Ticket size={22} /> {party(s, t.turn)} 님이 환승권을 선택하고
              있어요.
            </div>
          )}
          {!showDeal && (roll || actionableDeal) && (
            <div className="nightCenterControls" aria-label="내 차례 행동">
              {roll ? (
                <button
                  type="button"
                  ref={nextAction}
                  className="nightCenterRoll"
                  data-market-choice="roll"
                  aria-label="주사위 굴리기"
                  disabled={locked}
                  onClick={() => send(roll.key)}
                >
                  <span className="nightCenterRollDice" aria-hidden="true">
                    <i />
                    <i />
                  </span>
                  <span aria-hidden="true">
                    <small>내 차례</small>
                    <strong>주사위 굴리기</strong>
                  </span>
                  <ArrowRight size={19} aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  ref={nextAction}
                  className="nightCenterRoll nightCenterDeed"
                  aria-label={deal?.city.name + " 증서 열기"}
                  aria-haspopup="dialog"
                  disabled={locked}
                  onClick={() => requestDeal(dealId)}
                >
                  <WorldMark kind="deed" />
                  <span aria-hidden="true">
                    <small>내 차례</small>
                    <strong>{deal?.city.name} 증서 열기</strong>
                  </span>
                  <ArrowRight size={19} aria-hidden="true" />
                </button>
              )}
              {!!flightMoves.length && (
                <div className="nightCenterFlight">
                  <div>
                    <WorldSpecialArt kind="airport" compact />
                    <span>
                      <strong>전용기로 내 도시 방문</strong>
                      <small>주사위 대신 바로 이동해요</small>
                    </span>
                  </div>
                  <MarketChoiceSelect
                    moves={flightMoves}
                    action="marketFlight"
                    onMove={send}
                    locked={locked}
                  />
                </div>
              )}
            </div>
          )}
          {!!cruiseMoves.length && (
            <div className="nightCenterCruise" aria-label="일주선 항로 선택">
              <WorldSpecialArt kind="cruise" />
              <h3>다음 항로를 골라요</h3>
              <p>공항 보너스 없이 앞으로 이동해요.</p>
              <div>
                {cruiseMoves.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    disabled={locked}
                    data-market-choice={keyOf(m)}
                    onClick={() => send(m.key)}
                  >
                    {m.label}
                    <ArrowRight size={16} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="nightMarketSidebar">
          <header className="campaignLedgerTitle">
            <span>세계일주</span>
            <strong>여행 장부</strong>
          </header>
          <section
            className="nightWallet"
            aria-label="내 지갑"
            data-market-wallet
          >
            <div className="nightWalletBalance">
              <small>
                <Wallet size={15} aria-hidden /> 내 현금
              </small>
              <strong data-night-cash={view.wallets[s.me]}>
                {won(view.wallets[s.me])}
              </strong>
              <button
                type="button"
                ref={deeds}
                data-market-deeds
                disabled={delayActions}
                aria-haspopup="dialog"
                onClick={(e) => reveal("deeds", e.currentTarget)}
              >
                <Landmark size={15} aria-hidden /> 내 도시 증서 {owned}장
              </button>
            </div>
            <button
              className="nightWalletOpen"
              disabled={delayActions}
              type="button"
              aria-label="지갑 펼치기"
              aria-haspopup="dialog"
              aria-expanded={sheet === "wallet"}
              onClick={(e) => reveal("wallet", e.currentTarget)}
            >
              <span className="nightWalletTopline" aria-hidden>
                <span>보유 지폐</span>
                <span>
                  지갑 펼치기 <ChevronUp size={13} />
                </span>
              </span>
              <NightNoteStacks counts={view.bills} />
            </button>
          </section>
          <PlayerRail
            view={view}
            s={s}
            t={t}
            owner={routeOwner}
            setOwner={setRouteOwner}
          />
          <div className="campaignLedgerJournal">
            {inspect !== null ? (
              <Inspection
                tileId={inspect}
                view={view}
                s={s}
                close={closeInspection}
                openCity={() =>
                  openCity(
                    inspect,
                    document.activeElement instanceof HTMLElement
                      ? document.activeElement
                      : undefined,
                  )
                }
              />
            ) : (
              <LandingJournal
                view={view}
                s={s}
                t={t}
                presenting={presenting}
                inspect={(tile) => openInspection(tile, "journal")}
              />
            )}
          </div>
        </div>
      </div>
      <div className="nightSeatDock">
        {t.result ? (
          <div className="nightCommandDock">
            <OutcomeDialog
              key={s.boardVersion}
              snapshot={s}
              board={board}
              solo={!!finish?.solo}
              ready={!presenting && !waitingReceipt}
              label="세계일주 최종 정산"
              reopen="정산 다시 보기"
            >
              {(close) => (
                <Settlement
                  accounting={() => {
                    close();
                    requestAnimationFrame(() => reveal("wallet"));
                  }}
                  view={view}
                  s={s}
                  t={t}
                  finish={finish}
                  showMap={() => close(true)}
                />
              )}
            </OutcomeDialog>
          </div>
        ) : (
          <CommandDock
            s={s}
            t={t}
            view={view}
            locked={locked}
            onMove={send}
            presentation={presentation}
            presenting={delayActions}
            rollCentered={!!roll}
            deedCentered={Boolean(deal)}
            travelCentered={!!flightMoves.length || !!cruiseMoves.length}
            confirmedDelta={
              settling?.id === activeCue ? settling?.delta : undefined
            }
          />
        )}
      </div>
      <NightCashMotion
        view={view}
        s={s}
        stage={stage}
        presenting={presenting}
      />
      {!delayActions && sheet === "wallet" && (
        <WalletSheet s={s} view={view} close={close} openCity={openCity} />
      )}
      {!delayActions && sheet === "deeds" && (
        <DetailSheet title="내 도시 증서" close={close} gallery>
          <TitleList s={s} view={view} openCity={openCity} />
        </DetailSheet>
      )}
      {!delayActions &&
        !t.result &&
        view.phase === "transfer" &&
        t.turn === s.me &&
        view.dice && (
          <WorldBoardCard
            title="환승권을 사용할까요?"
            close={() => {}}
            required
            anchor={stage}
            kind="ticket"
          >
            <div className="nightTransferChoice" data-world-transfer-dialog>
              <div className="nightTransferSummary">
                <span className="nightTicketSerial">
                  WORLD TRIP · TRANSFER PASS
                </span>
                <WorldSpecialArt kind="transfer" />
                <div>
                  <strong>환승권</strong>
                  <small>
                    주사위 {view.dice[0]} + {view.dice[1]} · 기본{" "}
                    {view.dice[0] + view.dice[1]}칸
                  </small>
                  <span>한 칸 앞뒤로, 목적지를 바꿔요</span>
                </div>
              </div>
              <p>
                환승권 한 장으로 이동을 한 칸 줄이거나 늘릴 수 있어요.
                <br />
                아래에서 선택하면 표시된 말이 출발해요.
              </p>
              <div className="nightTransferOptions">
                {[0, -1, 1].map((delta) => {
                  const action = t.moves.find(
                    (m) => keyOf(m) === `marketAdjust:${delta}`,
                  );
                  if (!action) return null;
                  const steps = view.dice![0] + view.dice![1] + delta;
                  let target = view.positions[t.turn];
                  for (let n = 0; n < steps; n++)
                    target = nightSpaces[target].next;
                  return (
                    <button
                      key={delta}
                      type="button"
                      data-market-choice={`marketAdjust:${delta}`}
                      disabled={locked}
                      onClick={() => send(action.key)}
                    >
                      <small>
                        {delta === 0 ? "환승권 보관" : "환승권 1장 사용"}
                      </small>
                      <strong>
                        {delta === 0
                          ? "그대로 이동"
                          : delta < 0
                            ? "−1칸 이동"
                            : "+1칸 이동"}
                      </strong>
                      <span className="nightTransferDestination">
                        <b>{nightSpaces[target].name}</b>
                        <span>{steps}칸 이동</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </WorldBoardCard>
        )}
      {waitingReceipt && reward && (
        <WorldBoardCard
          key={reward.id}
          title={reward.card ? "여행 카드" : "환승권 도착"}
          close={dismissReward}
          anchor={stage}
          kind="reward"
          nonModal={view.phase === "auction"}
        >
          <div
            className="nightArrivalReward"
            data-world-reward={reward.effect}
            data-world-reward-id={reward.id}
          >
            <span
              className="nightRewardActor"
              style={{ "--seat": slotColor(reward.actor) } as CSSProperties}
            >
              {unit(reward.actor)} · {party(s, reward.actor)} 님의 여행
            </span>
            <div className="nightRewardPrint">
              <WorldSpecialArt
                kind={reward.card ? "travel_card" : "transfer"}
              />
              <span>WORLD TRIP</span>
              <strong>
                {reward.card ??
                  (reward.effect === "transfer-overflow"
                    ? "환승권 보유 보너스"
                    : "환승권 한 장")}
              </strong>
              <small>{nightSpaces[reward.city]?.name} 도착</small>
            </div>
            <div className="nightRewardEffect">
              {reward.effect === "debit" && <small>카드 청구액</small>}
              <strong>
                {reward.effect === "transfer"
                  ? "환승권 +1장"
                  : `${reward.effect === "debit" ? "" : "+"}${won(reward.amount)}`}
              </strong>
              <p>
                {reward.effect === "transfer"
                  ? "다음 일반 턴부터 주사위 합계를 한 칸 줄이거나 늘릴 수 있어요."
                  : reward.effect === "transfer-overflow"
                    ? "이미 환승권이 있어 보너스를 받았어요. 보유 환승권은 그대로예요."
                    : reward.effect === "credit"
                      ? "여행 보너스가 지갑에 들어왔어요."
                      : reward.pending &&
                          view.debt?.payer === reward.actor &&
                          view.movement?.id === reward.id
                        ? "카드 비용을 낼 현금이 부족해요. 이어서 도시 매각을 선택해 정산해요."
                        : reward.bankrupt
                          ? "카드 비용을 정산했지만 자산이 부족해 여행을 마쳤어요."
                          : "카드 비용을 지갑에서 지불했어요."}
              </p>
              {reward.effect === "debit" && (
                <small className="nightRewardPaid">
                  실제 지불 {won(rewardDebitPaid(reward, view.history))}
                </small>
              )}
            </div>
            <button
              type="button"
              className="nightPrimary"
              data-world-reward-close
              onClick={dismissReward}
            >
              확인
            </button>
            <small className="nightRewardAuto">잠시 후 자동으로 닫혀요</small>
          </div>
        </WorldBoardCard>
      )}
      {liquidation && (
        <DetailSheet title="비용 정산" close={() => {}} required city>
          <div className="nightLiquidation" data-world-liquidation-dialog>
            <WorldSpecialArt kind="bank" />
            <h3>매각할 도시를 골라요</h3>
            <p>
              내야 할 비용 <b>{won(liquidation.amount)}</b> · 현재 현금{" "}
              <b>{won(view.wallets[s.me])}</b>
            </p>
            <p>도시를 매각하면 비용을 정산해요. 자동 대출은 없어요.</p>
            <MarketChoiceSelect
              moves={t.moves.filter((m) => keyOf(m).startsWith("marketSell:"))}
              action="marketSell"
              locked={locked}
              onMove={send}
            />
          </div>
        </DetailSheet>
      )}
      {takeover && (
        <DetailSheet
          title={nightSpaces[takeover.city].name + " 인수 제안"}
          close={() => {}}
          required
          city
        >
          <div className="nightTakeover" data-world-takeover-dialog>
            <div className="nightTakeoverArt">
              <CityArtwork tile={takeover.city} />
              <strong>{nightSpaces[takeover.city].name}</strong>
              <span>
                {party(s, takeover.seller)} 소유 ·{" "}
                {["토지", "저층 건물", "호텔", "랜드마크"][takeover.level]}
              </span>
            </div>
            <div className="nightTakeoverQuote">
              <p className="nightTakeoverToll">
                통행료 {won(takeover.toll)} 지불 완료
              </p>
              <h3>이 도시를 내 것으로</h3>
              <p>
                건물은 그대로 유지해요.
                <br />
                인수금 전액이 {party(s, takeover.seller)} 님에게 지급돼요.
              </p>
              <dl>
                <div>
                  <dt>땅 매입비 + 누적 건설비</dt>
                  <dd>{won(takeover.investment)}</dd>
                </div>
                <div>
                  <dt>인수가 · 누적 비용의 150%</dt>
                  <dd>{won(takeover.cost)}</dd>
                </div>
                <div>
                  <dt>현재 현금</dt>
                  <dd>{won(view.wallets[s.me])}</dd>
                </div>
                <div>
                  <dt>인수 후 현금</dt>
                  <dd>
                    {takeover.balance >= 0
                      ? won(takeover.balance)
                      : "현금 부족"}
                  </dd>
                </div>
              </dl>
              {takeover.balance < 0 && (
                <p className="nightTakeoverShort" role="note">
                  {won(-takeover.balance)}이 부족해요. 인수를 위한 자동 대출이나
                  도시 매각은 하지 않아요.
                </p>
              )}
            </div>
            <div className="nightTakeoverActions">
              {t.moves
                .filter((m) => keyOf(m) === "marketSkip")
                .map((m) => (
                  <button
                    key={m.key}
                    className="nightSecondary"
                    type="button"
                    data-market-choice="marketSkip"
                    disabled={locked}
                    onClick={() => send(m.key)}
                  >
                    인수하지 않고 지나가기
                  </button>
                ))}
              <button
                className="nightPrimary"
                type="button"
                data-market-choice="marketTakeover"
                disabled={
                  locked || !t.moves.some((m) => keyOf(m) === "marketTakeover")
                }
                onClick={() => {
                  const action = t.moves.find(
                    (m) => keyOf(m) === "marketTakeover",
                  );
                  if (action) send(action.key);
                }}
              >
                인수 · {won(takeover.cost)}
              </button>
            </div>
          </div>
        </DetailSheet>
      )}
      {showDeal && deal && (
        <DetailSheet
          key={deal.id}
          city
          title={
            deal.city.name + (deal.mode === "build" ? " 건설" : " 토지 매입")
          }
          close={hideDeed}
        >
          <CityDeed
            city={deal.city}
            view={view}
            names={s.players.map((p) => p.name)}
            own={s.me}
            deal={deal}
            locked={locked}
            send={send}
            preview={hideDeed}
          />
        </DetailSheet>
      )}
      {!delayActions && detail?.kind === "city" && (
        <DetailSheet
          key={detail.id}
          city
          title={detail.name + " 도시 증서"}
          close={close}
        >
          <CityDeed
            city={detail}
            view={view}
            names={s.players.map((p) => p.name)}
            own={s.me}
          />
        </DetailSheet>
      )}
    </section>
  );
}
