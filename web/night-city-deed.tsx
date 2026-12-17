import { useEffect, useRef, useState, type CSSProperties } from "react";
import { nightRoutes, won, type NightMarketView } from "../shared/night-market.ts";
import { cityArtwork, nightMarkIndex, worldMarksAtlas } from "./night-city-art.ts";

import { cityKeyOf, type CityDeal, type NightCity } from "./night-city-choices.ts";
import { purchaseRentPreview } from "./night-play-flow.ts";
const cached = new Map<number, Promise<string>>();

export function WorldMark({ kind }: { kind: keyof typeof nightMarkIndex }) {
  const n = nightMarkIndex[kind];
  return (
    <span
      aria-hidden="true"
      className="nightPrintedMark"
      data-printed={Boolean(worldMarksAtlas)}
      style={{
        "--mark-image": worldMarksAtlas ? `url("${worldMarksAtlas}")` : undefined,
        "--mark-x": (n % 4) * (100 / 3) + "%",
        "--mark-y": (n >= 4 ? 100 : 0) + "%",
      } as CSSProperties}
    >
      {worldMarksAtlas ? "" : ["↗", "◇", "⇄", "✳", "◆", "≈", "●", "▤"][n]}
    </span>
  );
}

export function CityArtwork({ tile, thumbnail = false }: { tile: number; thumbnail?: boolean }) {
  const area = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    const load = cityArtwork(tile);
    setSrc(undefined);
    if (!load) return;
    let live = true;
    const request = () => {
      let promise = cached.get(tile);
      if (!promise) {
        promise = load();
        cached.set(tile, promise);
        void promise.catch(() => cached.delete(tile));
      }
      void promise.then((url) => { if (live) setSrc(url); }, () => {});
    };
    if (!thumbnail || !area.current || typeof IntersectionObserver === "undefined") {
      request();
      return () => { live = false; };
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        request();
      }
    }, { rootMargin: "64px" });
    observer.observe(area.current);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [tile, thumbnail]);
  return (
    <span className="nightCityArtwork" data-thumbnail={thumbnail || undefined} ref={area} aria-hidden="true">
      {src ? <img src={src} width={512} height={288} alt="" decoding="async" /> : <WorldMark kind="deed" />}
    </span>
  );
}

export function CityDeed({
  city,
  view,
  names,
  own,
  deal,
  locked,
  send,
  preview,
}: {
  city: NightCity;
  view: NightMarketView;
  names: readonly string[];
  own: number;
  deal?: CityDeal;
  locked?: boolean;
  send?: (key: string) => void;
  preview?: () => void;
}) {
  const title = view.titles[city.id];
  const upgrade = deal?.mode === "build" ? view.construction : undefined;
  const amount = upgrade?.cost ?? city.price;
  const built = title?.level ?? 0;
  const currentRent = title ? view.rent[city.id] : city.baseRent;
  const upgradeModel = upgrade ? city.modelsByLevel[upgrade.level] : undefined;
  const stageNames = ["토지", "저층 건물", "호텔", "랜드마크"];
  const network = purchaseRentPreview(view, city.id, own);
  const after = upgrade?.balance ?? view.wallets[own] - amount;
  const route = nightRoutes.find((x) => x.id === city.routeId);
  return (
    <div className="nightCityDeed" data-city-deed={city.id}>
      <div className="nightCityHero">
        <CityArtwork tile={city.id} />
        <div className="nightCityHeroCaption">
          <span className="nightCitySerial">도시 증서 · {String(city.id).padStart(2, "0")}</span>
          <strong>{city.name}</strong>
          <span>{route?.name ?? "세계일주"}</span>
        </div>
      </div>
      {deal && (
        <p className="nightDeedExplanation">
          {upgrade
            ? <>다음 단계는 <strong>{upgradeModel ?? stageNames[upgrade.level]}</strong>예요. 통행료가 한 번에 {won(upgrade.rent - currentRent)} 올라요.</>
            : <>이번에는 <strong>토지만</strong> 사요. 내 말이 다시 도착하면 건물을 지을 수 있어요.
              {network?.completes && network.partner && <span className="nightRouteCue"> 이번 매입으로 {route?.name ?? "연결 노선"} 개통. 두 도시 통행료가 각각 {won(network.bonus)} 올라요.</span>}</>}
        </p>
      )}
      <dl className="nightDeedFacts">
        {deal ? (
          <>
            <div><dt>{upgrade ? "건설비" : "땅값"}</dt><dd>{won(amount)}</dd></div>
            <div><dt>{upgrade ? "건설 후 통행료" : network?.completes ? "노선 개통 후 통행료" : "기본 통행료"}</dt>
              <dd>{upgrade && <s>현재 {won(currentRent)} → </s>}{won(upgrade?.rent ?? network?.rent ?? city.baseRent)}</dd>
            </div>
            <div><dt>결제 후 현금</dt><dd>{after >= 0 ? won(after) : "현금 부족"}</dd></div>
          </>
        ) : (
          <>
            <div><dt>소유</dt><dd>{title ? names[title.owner] ?? "플레이어" : "미매입"}</dd></div>
            <div><dt>현황</dt><dd>{title ? city.modelsByLevel[title.level] ?? "빈 부지" : "매입 가능"}</dd></div>
            <div><dt>{title ? "현재 통행료" : "땅값"}</dt><dd>{won(title ? view.rent[city.id] : city.price)}</dd></div>
          </>
        )}
      </dl>
      {(title || deal) && <ol className="nightTierSteps" aria-label="도시 개발 단계">
        {stageNames.map((stage, n) => <li key={stage} aria-current={title && n === built ? "step" : undefined}
          data-next={(upgrade?.level === n || (!title && !!deal && n === 0)) || undefined}>
          {stage}{title && n === built ? " · 현재" : upgrade?.level === n || (!title && !!deal && n === 0) ? " · 이번" : ""}
        </li>)}
      </ol>}
      {deal && !deal.accept && after < 0 && <p className="nightDealWithoutCash" role="note">
        {won(-after)}이 부족해 {upgrade ? "이번에는 지을 수 없어요." : "이번에는 살 수 없어요."}
      </p>}
      {deal && (
        <div className="nightDeedActions">
          {upgrade && preview && <button type="button" className="nightSecondary nightLookAtPreview" onClick={preview}>지도에서 견본 보기</button>}
          {deal.skip && (
            <button type="button" className="nightSecondary" data-market-choice="marketSkip" disabled={locked} onClick={() => send?.(deal.skip!.key)}>
              {upgrade ? "다음에 짓기" : "사지 않기"}
            </button>
          )}
          {deal.accept && (
            <button type="button" className="nightPrimary" data-market-choice={cityKeyOf(deal.accept)} disabled={locked} onClick={() => send?.(deal.accept!.key)}>
              {upgrade ? "건설" : "토지 매입"} · {won(amount)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
