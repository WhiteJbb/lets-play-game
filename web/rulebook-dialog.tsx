import { lazy, Suspense } from "react";
import { catalog } from "../shared/games.ts";
import type { Id } from "../shared/games.ts";
import { books, legacyJourneyBook } from "./rulebook-content.ts";
import { quickRulebook } from "./rulebook-quick.ts";
import {
  RulebookReader,
  RuleReference,
  standardRuleSections,
} from "./rulebook-reader.tsx";
import { seats } from "./rules.tsx";
import "./rulebook.css";

const NightGuide = lazy(() => import("./night-market-guide.tsx"));
const worldTripSections = [
  ["turn", "차례"],
  ["build", "매입·건설"],
  ["routes", "전용기·노선"],
  ["actions", "특수 칸"],
  ["scoring", "최종 정산"],
] as const;

export default function Reader({
  game,
  close,
  inPlay,
  legacyJourney = false,
  legacyMarket = false,
}: {
  game: Id;
  close: () => void;
  inPlay: boolean;
  legacyJourney?: boolean;
  legacyMarket?: boolean;
}) {
  const g = catalog[game];
  const isLegacyJourney = game === "journey" && legacyJourney;
  const isWorldTrip = game === "world-trip" && !legacyMarket;
  const memo = quickRulebook(game, { legacyJourney, legacyMarket });
  const entry = isLegacyJourney ? legacyJourneyBook : books[game];
  const name = legacyMarket ? "골목 상권 · 이전 규칙" : g.name;
  const players = isLegacyJourney ? "2–5인" : seats(game);
  return (
    <RulebookReader
      title={name}
      meta={g.kind + " · " + players}
      close={close}
      inPlay={inPlay}
      memo={memo}
      sections={isWorldTrip ? worldTripSections : standardRuleSections}
    >
      {isWorldTrip ? (
        <Suspense fallback={<p role="status">게임 방법 여는 중…</p>}>
          <NightGuide />
        </Suspense>
      ) : (
        <RuleReference entry={entry} emphasis={memo.emphasis} />
      )}
    </RulebookReader>
  );
}
