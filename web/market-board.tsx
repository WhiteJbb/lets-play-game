import { useId, useState, type CSSProperties } from "react";
import { ArrowRight, Dices, MapPin, Store } from "lucide-react";
import type { Snapshot, Table } from "../shared/games.ts";
import {
  marketTiles,
  marketDistricts,
  marketTiers,
  marketMultipliers,
  marketUpgrade,
} from "../shared/market.ts";
import "./market-board.css";
import marketScene from "./media/editions/cover-market.webp";
const positions: readonly [number, number][] = [
  [5, 5],
  [5, 4],
  [5, 3],
  [5, 2],
  [5, 1],
  [4, 1],
  [3, 1],
  [2, 1],
  [1, 1],
  [1, 2],
  [1, 3],
  [1, 4],
  [1, 5],
  [2, 5],
  [3, 5],
  [4, 5],
];
const hues = ["#ffdda1", "#96dbcb", "#f7a49a", "#aabfff", "#d6a6ef"];
export default function MarketBoard({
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
  const v = t.market!;
  const [browse, setBrowse] = useState<{ index: number; revision: number }>();
  const selected =
    browse?.revision === s.rev
      ? browse.index
      : (v.landed ?? v.positions[t.turn]);
  const tile = marketTiles[selected],
    title = v.titles[selected];
  const district =
    tile.kind === "plot" ? marketDistricts[tile.district] : "동네 시설";
  const statusId = useId();
  return (
    <section className="marketGame" aria-label="골목 상권 게임판">
      <div className="marketMap" role="group" aria-label="골목 경로 · 16칸">
        <div className="marketCenter">
          <img
            className="marketSceneArt"
            src={marketScene}
            alt=""
            width={480}
            height={480}
            decoding="async"
          />
          <small>TABLE NO. 5</small>
          <strong>골목 상권</strong>
          <span>BLOCK MARKET</span>
        </div>
        {marketTiles.map((land, i) => {
          const [row, col] = positions[i],
            owner = v.titles[i],
            pawns = v.positions.flatMap((p, j) => (p === i ? [j] : []));
          return (
            <button
              type="button"
              key={land.name}
              className="marketTile"
              data-market-tile={i}
              data-kind={land.kind}
              data-district={land.kind === "plot" ? land.district : undefined}
              data-owner={owner?.owner}
              data-active={selected === i}
              data-landed={v.landed === i}
              aria-label={
                land.name +
                (owner ? ", " + s.players[owner.owner].name + " 소유" : "") +
                (pawns.length
                  ? ", 방문 " + pawns.map((j) => s.players[j].name).join(", ")
                  : "")
              }
              aria-pressed={selected === i}
              onClick={() => setBrowse({ index: i, revision: s.rev })}
              style={
                {
                  gridArea: `${row} / ${col}`,
                  "--market-owner": owner ? hues[owner.owner] : undefined,
                } as CSSProperties
              }
            >
              <span className="marketTileIndex">
                {String(i + 1).padStart(2, "0")}
              </span>
              <strong>{land.name}</strong>
              {owner?.tier ? (
                <span aria-hidden="true" className="marketBuild">
                  {Array.from({ length: owner.tier }, (_, k) => (
                    <i key={k} />
                  ))}
                </span>
              ) : (
                <small>
                  {land.kind === "plot"
                    ? land.price
                    : land.kind === "park"
                      ? "쉼터"
                      : (land.kind === "fee" ? "–" : "+") + land.amount}
                </small>
              )}
              <span className="marketPawns" aria-hidden="true">
                {pawns.map((j) => (
                  <b key={j} style={{ "--pawn": hues[j] } as CSSProperties}>
                    {j + 1}
                  </b>
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="marketDesk">
        <header className="marketDeskHeader">
          <span>
            {v.round} / {v.rounds} 라운드
          </span>
          {v.face !== undefined && (
            <span className="marketFace" aria-label={"주사위 " + v.face}>
              <Dices size={15} />
              {v.face}
            </span>
          )}
        </header>
        <article className="marketDeed" aria-labelledby={statusId}>
          <div className="marketDeedTitle">
            <MapPin size={16} aria-hidden="true" />
            <small>{district}</small>
          </div>
          <h3 id={statusId}>{tile.name}</h3>
          {tile.kind === "plot" ? (
            <>
              <p>
                {title
                  ? s.players[title.owner].name +
                    " · " +
                    marketTiers[title.tier]
                  : "아직 주인이 없어요"}
              </p>
              <dl>
                <div>
                  <dt>{title ? "평가액" : "매입가"}</dt>
                  <dd>
                    {tile.price +
                      (title
                        ? marketUpgrade
                            .slice(0, title.tier)
                            .reduce((a, b) => a + b, 0)
                        : 0)}
                    칩
                  </dd>
                </div>
                <div>
                  <dt>임대료</dt>
                  <dd>{tile.rent * marketMultipliers[title?.tier ?? 0]}칩</dd>
                </div>
              </dl>
            </>
          ) : (
            <p>
              {tile.kind === "park"
                ? "여기서는 비용이 없어요."
                : tile.kind === "start"
                  ? "한 바퀴 돌아오면 " + tile.amount + "칩을 받아요."
                  : tile.amount +
                    "칩 " +
                    (tile.kind === "fee" ? "정산" : "지원금")}
            </p>
          )}
        </article>
        {v.landed !== undefined &&
          v.landed !== selected &&
          !!t.moves.length && (
            <small className="marketActionTarget">
              현재 도착: {marketTiles[v.landed].name}
            </small>
          )}
        <div className="marketActions" aria-label="골목 행동">
          {t.moves.map((m) => (
            <button
              type="button"
              key={m.key}
              disabled={locked}
              className={
                m.key === "marketNext" ? "marketSecondary" : "marketPrimary"
              }
              onClick={() => move(m.key)}
            >
              {m.key === "roll" ? (
                <Dices size={16} />
              ) : m.key === "marketNext" ? (
                <ArrowRight size={16} />
              ) : (
                <Store size={16} />
              )}
              {m.label}
            </button>
          ))}
          {!t.moves.length && !t.result && (
            <small>다음 차례를 기다리는 중</small>
          )}
        </div>
        <ul className="marketLedger" aria-label="플레이어 골목 자산">
          {s.players.map((p, i) => (
            <li
              key={i}
              data-acting={t.turn === i && !t.result}
              style={{ "--pawn": hues[i] } as CSSProperties}
            >
              <span>{i + 1}</span>
              <strong>
                {p.name}
                {i === s.me ? " · 나" : ""}
              </strong>
              <b>{(t.result ? v.worth : v.wallets)[i]}칩</b>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
