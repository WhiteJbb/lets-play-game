import { useState } from "react";
import { LockKeyhole, ChevronDown, Dices } from "lucide-react";
import type { Table, Snapshot, Move } from "../shared/games.ts";
import { cardName, ranks, suits } from "../shared/games.ts";
import { Bone, Card, Pips } from "./art.tsx";

type Play = (key: string) => void;
function Bid({ moves, move }: { moves: Move[]; move: Play }) {
  const [choice, set] = useState(moves[0].key);
  const q = choice.split(":")[1],
    qs = [...new Set(moves.map((m) => m.key.split(":")[1]))];
  const faces = moves.filter((m) => m.key.split(":")[1] === q);
  return (
    <div className="bid">
      <label>
        개수
        <select
          value={q}
          onChange={(e) =>
            set(moves.find((m) => m.key.split(":")[1] === e.target.value)!.key)
          }
        >
          {qs.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label>
        눈
        <select value={choice} onChange={(e) => set(e.target.value)}>
          {faces.map((m) => (
            <option value={m.key} key={m.key}>
              {m.key.split(":")[2]}
            </option>
          ))}
        </select>
      </label>
      <button className="gold" onClick={() => move(choice)}>
        선언
      </button>
    </div>
  );
}
function Sheet({
  t,
  s,
  move,
  locked,
}: {
  t: Table;
  s: Snapshot;
  move: Play;
  locked: boolean;
}) {
  const sheet = t.sheet!;
  const [open, show] = useState(true);
  const active = t.moves.some((m) => m.key.startsWith("score:"));
  return (
    <section className={"sheet " + (!open ? "collapsed" : "")}>
      <button
        className="sheetHead"
        aria-expanded={open}
        onClick={() => show(!open)}
      >
        점수판 <span>{active ? "점수를 눌러 확정" : "12칸 합산"}</span>
        <ChevronDown size={17} />
      </button>
      {open && (
        <div className="sheetBody">
          <table>
            <thead>
              <tr>
                <th>조합</th>
                {s.players.map((p, i) => (
                  <th
                    className={i === t.turn ? "mark" : ""}
                    title={p.name}
                    key={i}
                  >
                    {i === s.me ? "나" : p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.labels.map((label, j) => {
                const m = t.moves.find((m) => m.key === "score:" + j);
                return (
                  <tr key={label}>
                    <th>{label}</th>
                    {sheet.rows.map((row, i) => (
                      <td key={i} className={i === t.turn ? "mark" : ""}>
                        {i === s.me && m ? (
                          <button
                            disabled={locked}
                            aria-label={label + " " + m.label + "점"}
                            className={m.label === "0" ? "zero" : ""}
                            onClick={() => {
                              if (
                                m.label !== "0" ||
                                window.confirm(label + "에 0점을 기록할까요?")
                              )
                                move(m.key);
                            }}
                          >
                            {m.label}
                          </button>
                        ) : (
                          (row[j] ?? "·")
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th>합계</th>
                {t.stats.map((p, i) => (
                  <td key={i}>{p.value}</td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
function Cards({
  hand,
  moves,
  move,
  locked,
}: {
  hand: number[];
  moves: Move[];
  move: Play;
  locked: boolean;
}) {
  const playable = moves.some((m) => m.key.startsWith("card:"));
  return (
    <div className="hand">
      <p>
        {playable ? "낼 카드를 선택하세요" : "내 카드"} · {hand.length}장
      </p>
      <div className="cards">
        {hand.map((c, i) => {
          const key = "card:" + c;
          const ok = moves.some((m) => m.key === key);
          return (
            <button
              key={c + ":" + i}
              className={"paper " + (playable && !ok ? "dim" : "")}
              disabled={!ok || locked}
              onClick={() => move(key)}
              aria-label={cardName(c)}
            >
              <Card c={c} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
function Tiles({ t, move, locked }: { t: Table; move: Play; locked: boolean }) {
  const [selected, select] = useState<number>();
  const possible = t.moves.filter((m) => m.key.startsWith("tile:"));
  const choices = (i?: number) =>
    possible.filter((m) => m.key.startsWith("tile:" + i + ":"));
  return (
    <>
      <div className="chain">
        {!t.chain?.length
          ? "첫 패를 골라 주세요"
          : t.chain.map((tile, i) => <Bone tile={tile} key={i} />)}
      </div>
      <p>
        남은 더미 {t.count}개 · 내 패 {t.tiles?.length}개
      </p>
      <div className="bones">
        {t.tiles?.map((tile, i) => {
          const m = choices(i);
          return (
            <button
              key={i}
              disabled={locked || !m.length}
              className={selected === i ? "picked" : ""}
              onClick={() => (m.length === 1 ? move(m[0].key) : select(i))}
            >
              <Bone tile={tile} />
            </button>
          );
        })}
      </div>
      <div className="buttons">
        {choices(selected).map((m) => (
          <button
            key={m.key}
            disabled={locked}
            className="light"
            onClick={() => move(m.key)}
          >
            {m.label}
          </button>
        ))}
      </div>
    </>
  );
}
export function Playfield({
  s,
  t,
  locked,
  move,
}: {
  s: Snapshot;
  t: Table;
  locked: boolean;
  move: Play;
}) {
  const mine = s.me === t.turn && !t.result;
  const name = s.players[t.turn].name;
  const bids = t.moves.filter((m) => m.key.startsWith("bid:"));
  const simple = t.moves.filter(
    (m) => !/^(bid|card|put|keep|score|tile):/.test(m.key),
  );
  const roll = t.moves.find((m) => m.key === "roll");
  const dice = t.sheet && !t.dice?.length ? [0, 0, 0, 0, 0] : t.dice;
  const hint = t.result ? "게임 종료" : mine ? "내 차례" : name + " 차례";
  const inactive = !!t.result;
  return (
    <section className={"play " + (t.sheet ? "yacht" : "")}>
      <div className="felt">
        <div className="fieldTop">
          <span className={"turn " + (mine ? "your" : "")}>{hint}</span>
          <strong aria-live="polite">{t.headline}</strong>
        </div>
        {t.note && <div className="note">{t.note}</div>}
        <div className="tableBody">
          {t.grid && (
            <div className="grid">
              {t.grid.map((n, i) => (
                <button
                  aria-label={
                    (i % 15) + 1 + "열 " + (Math.floor(i / 15) + 1) + "행"
                  }
                  key={i}
                  disabled={locked || !mine || n !== 0}
                  onClick={() => move("put:" + i)}
                >
                  {n > 0 && (
                    <i
                      className={
                        (n === 1 ? "dark" : "white") +
                        (t.last === i ? " recent" : "")
                      }
                    />
                  )}
                </button>
              ))}
            </div>
          )}
          {t.chain && <Tiles key={s.rev} t={t} move={move} locked={locked} />}
          {dice && (
            <>
              {s.game === "liar" && <p>내 주사위 · 테이블에 총 {t.count}개</p>}
              <div className="dice">
                {dice.map((n, i) => {
                  const kept = t.kept?.includes(i);
                  return (
                    <button
                      key={i}
                      aria-label={
                        i +
                        1 +
                        "번 주사위 " +
                        n +
                        " · " +
                        (kept ? "킵 해제" : "킵")
                      }
                      aria-pressed={!!kept}
                      disabled={
                        locked || !t.moves.some((m) => m.key === "keep:" + i)
                      }
                      onClick={() => move("keep:" + i)}
                    >
                      <span
                        className={
                          (kept ? "saved " : "") + (n ? "die" : "die empty")
                        }
                        key={n + ":" + t.headline}
                      >
                        {n ? <Pips num={n} /> : "?"}
                      </span>
                      {t.sheet && (
                        <small>
                          {kept ? (
                            <>
                              <LockKeyhole size={12} />킵
                            </>
                          ) : n ? (
                            ""
                          ) : (
                            " "
                          )}
                        </small>
                      )}
                    </button>
                  );
                })}
              </div>
              {t.sheet && mine && !inactive && (
                <p>
                  {!t.dice?.length
                    ? "먼저 주사위를 굴려 보세요."
                    : roll
                      ? "남길 눈을 누르고 다시 굴리거나, 점수판에서 칸을 고르세요."
                      : "점수판에서 기록할 칸을 고르세요."}
                </p>
              )}
              {s.game === "liar" && t.stats.some((p) => p.dice) && (
                <div className="reveals">
                  {t.stats.map((p, i) => (
                    <div key={i}>
                      <strong>{p.name}</strong>
                      <span>
                        {p.dice?.map((n, j) => (
                          <Pips num={n} key={j} />
                        ))}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {t.center && (
            <div className="center">
              {t.count !== undefined && (
                <div className="deck">
                  <Card c={-1} />
                  <small>더미 {t.count}</small>
                </div>
              )}
              {t.center.map((c, i) => (
                <Card c={c} key={i} />
              ))}
              {t.center.length === 0 && <span>첫 카드를 기다리는 중</span>}
            </div>
          )}
          {t.lanes && (
            <div className="lanes">
              {t.lanes.map((lane, i) => (
                <div key={i}>
                  <b>{suits[i]}</b>
                  {ranks.map((r, j) => (
                    <span
                      key={j}
                      className={lane.includes(i * 13 + j) ? "laid" : ""}
                    >
                      {r}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          )}
          {s.game === "stud" && (
            <>
              <div className="stud">
                {t.stats.map(
                  (p, i) =>
                    i !== s.me && (
                      <div key={p.name}>
                        <strong>
                          {p.name} <small>{p.value}</small>
                        </strong>
                        <div>
                          {p.cards?.map((c, j) => (
                            <Card c={c} key={j} />
                          ))}
                        </div>
                      </div>
                    ),
                )}
              </div>
              <p>
                {t.result
                  ? "폴드한 사람의 숨은 패는 공개하지 않아요."
                  : "내 첫 2장과 7번째 카드는 쇼다운 전까지 비공개예요."}
              </p>
            </>
          )}
          {t.hand && (
            <Cards hand={t.hand} moves={t.moves} move={move} locked={locked} />
          )}
        </div>
        {!inactive && (
          <div className="dock">
            <span className={"turn " + (mine ? "your" : "")}>{hint}</span>
            <fieldset className="buttons" disabled={locked}>
              {!!bids.length && <Bid key={s.rev} moves={bids} move={move} />}
              {simple.map((m) => (
                <button
                  key={m.key}
                  className={
                    ["fold", "stand", "doubt", "draw"].includes(m.key)
                      ? "light"
                      : "gold"
                  }
                  onClick={() => move(m.key)}
                >
                  {m.key === "roll" && <Dices size={20} />}
                  {m.label}
                </button>
              ))}
              {mine && !simple.length && !bids.length && (
                <span>
                  {t.sheet
                    ? "점수를 선택하세요"
                    : t.grid
                      ? "돌을 놓으세요"
                      : t.chain
                        ? "패를 선택하세요"
                        : "카드를 선택하세요"}
                </span>
              )}
              {!mine && (
                <span>
                  {s.players[t.turn].online
                    ? "잠시만 기다려 주세요"
                    : "다시 연결하는 중"}
                </span>
              )}
            </fieldset>
          </div>
        )}
      </div>
      {t.sheet && <Sheet t={t} s={s} move={move} locked={locked} />}
    </section>
  );
}
