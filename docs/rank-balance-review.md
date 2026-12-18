# Rank / profile review · 2026-12-18

> **Unit note:** all numerical RP in this earlier audit and `rank-balance-simulation.json` are the immutable internal ledger units, not today’s UI numbers. The current UI uses `floor(1.5 × ledgerRP)`; see [100-point scale](rank-score-scale.md). The rating formula, observed tiers and match counts below remain unchanged.

Source: `server/rank-rules.ts`, `rank-store.ts`, adapters, room/HTTP integration tests and the original rank brief. This is a simulation and local-room audit, **not live player retention research**. No production database was opened or rewritten.

## Decision

Keep the five-match placement, 1,100 starting RP, thresholds, quarterly season and game-specific K values. Fix an actual rounding exploit rather than making wins artificially generous. Progress that every friend can enjoy lives in XP and earned titles, not guaranteed rank inflation.

Old formula rounded each player's total separately. With five equally skilled friends rotating the One Card winner, 1,200 rematches created **1,185 RP** out of nothing; with six friends, **1,179 RP**. Everyone eventually looked better without any change in relative results.

Policy `table5-s1-conserved.2` rounds each confirmed pair transfer once and gives exactly the same amount to one side as it subtracts from the other. No seat is chosen to absorb a remainder. The same trials now have **zero total drift** at every player count 2–6. Swapping seats/units preserves scores. Teams use the mean of their two ratings and the same transfer for both members. Known ties, unknown loser order, all-draw, and team relations remain distinct.

This small integer correction changes some one-match values: equal four-player One Card is +21 / −7 / −7 / −7, rather than the old non-conserving +20 / −7 / −7 / −7. Six-player equal One Card stays +20 / −4 each. Four-player Hearts with ranks 1,2,2,4 becomes +21,0,0,−21. The original mixed-RP six-seat worked example remains +16,−5,−3,−1,−6,−1.

## Placement, promotion and demotion

- Five valid ranked finishes per game/division reveal the rating. Placement matches already change hidden RP; XP is not RP. General games never complete placement.
- Straight wins against the **same initially equal opponent**, using that opponent's actual declining rating:

| Game | RP after 5 wins | First Gold | First Platinum |
|---|---:|---:|---:|
| One Card | 1,181 (Silver I) | win 7 | win 76 |
| Chess | 1,195 (Silver I) | win 6 | win 57 |
| Yacht | 1,164 (Silver I) | win 10 | win 102 |

These are perfect-win scenarios, not promised or average match counts. Beating a weaker friend repeatedly gives less, and eventually integer changes reach zero. Stronger opponents give more: equal chess win +25, 1,100 beating 1,300 +38, reverse +12.

- Exact boundaries promote/demote immediately. No promotion series, bonus-win ladder, loss protection or lower RP floor. Peak tier never falls within a season. The UI now says this explicitly and displays placement stamps, the tier road and next-boundary distance.
- KST Jan/Apr/Jul/Oct starts a new ladder. If the immediately preceding quarter has completed placement: `1100 + round((priorRP - 1100)*0.75)`. Otherwise 1,100. Five placement matches again; historical ledgers, XP and titles stay intact.

## Fixed-seed distributions

Reproduce: `node scripts/rank-balance.ts`; raw output: `docs/rank-balance-simulation.json`. Seed 593765, 200 independent six-player closed groups, 200 One Card matches per group. A weighted draw chooses the sole winner each match; all other seats remain incomparable to each other. This deliberately measures the server's actual winner-only formula, not a made-up full ranking.

- Equal win chances: after 200 matches, 1,172/1,200 accounts Silver, 16 Bronze, 12 Gold. Across the six seat samples, median RP is 1,095–1,111. Five-match placement P10–P90 is about 1,080–1,128. About 11.5–18.5% of accounts touch Gold at least once by 200, but most do not stay there.
- Mixed strengths, winner weights 4:2:1:1:0.5:0.25: median final RP by role = **1,338 / 1,207 / 1,095 / 1,085 / 978 / 892**. Strongest reaches Gold in all 200 runs; first-Gold P10/median/P90 is **10/17/30 matches**. Second strongest reaches Gold in 96.5%; among those who do, **32/69/139 matches**. The two weakest never reach Gold in these runs.
- Interpretation: the ladder sorts a small friend group; it is not a battle pass everyone climbs. Very high tiers will be rare in a closed handful of accounts. Do not promise every friend Platinum after N games. That's why low-stakes, non-win-gated progression was added instead of changing the tier boundaries without real play data.

## Progression and presentation

Existing 16 gameplay-evidence titles now show their real requirements even before unlocking. Five new server-earned titles bring the cabinet to 21:

- 첫 자리: first non-forfeit completed game.
- 테이블 단골: 25 non-forfeit completions, either normal or ranked.
- 컬렉션 탐험가: complete five distinct games.
- 믿음직한 짝꿍: complete ten team Yut games, win or lose.
- 나의 첫 엠블럼: complete a game's placement and finish a game without forfeiting.

The player's pass, rank emblem, placement stamps, locked/earned filters, milestone progress and direct equip/unequip all use existing art and a restrained felt/metal palette. Only earned titles may be equipped. No pay-to-win, win-streak RP bonus or punishment title was added. Descriptions are catalogue data; all counts/unlocks come from server-confirmed records. Old legacy XP remains separate. Existing verified new-ledger matches count toward milestones, but no bulk historical awarding occurs: a next qualifying completion evaluates new awards. Guests and debug/practice games do not count.

## Persistence, privacy and abuse boundary

- Old `table5-s1-proposal.1` pending settlements retain the old formula and awards, even after a restart. Both versions are explicitly recognized; unknown versions remain rejected. Existing completed receipts are immutable. No rating backfill or table rewrite/migration is necessary for this rank change.
- Durable intake, atomic Elo/XP/title/history writes, duplicate receipt protection, ranked account locks and replay recovery are preserved. Tests include old-policy recovery and repeated settlement, genuine SIGTERM/SIGKILL and intake failure.
- XP remains 20 normal / 30 ranked, maximum 300 per KST day, 0 for forfeits. Seven ranked or ten normal finishes advance a level from zero; the 300 daily cap limits daily growth to 1.5 levels of XP, not a guarantee of two level-ups.
- No private progress field was added to friend/public endpoints. Existing mutual-friend visibility and hidden-history behavior are unchanged.
- **Not solved:** friends can intentionally throw games, and someone with registration access can make fresh accounts. Symmetric rounding removes the no-skill group inflation bug, not collusion/Sybil attacks. Repeated friend matches remain allowed by design. These are invite-gated social rankings, not a cheat-resistant public competitive ladder. No arbitrary rematch ban or silent RP cap was introduced.

## Validation boundary

Unit/integration: actual rating functions at 2–6 seats, ties, team sides, placement and boundaries, durable old/new policy replay, title unlock/equip/replay/forfeit, XP cap, previous database migration, and authenticated privacy. Adapter tests cover all 16 games and older World/Journey editions. PC browser evidence exercises actual local accounts, six-seat room, promotion receipt, nested profile, cabinet filters/equip and guide. Test gameplay starts from a legal near-finish fixture so this is **not** a 16-game full-length manual playthrough. GPU/SwiftShader use intentionally disabled due to shared cloud instability; production deployment and real player experience remain unverified.

## Saved nickname follow-up

Authenticated players now edit a persistent nickname in their own profile and no longer type a name when creating/joining a room. Server ignores a member-supplied room name and reads the account value; guests still choose a room nickname and cannot host. Existing users default to their login username without rewriting it. Nicknames affect new room joins only: current seats and historic match lineups stay unchanged. The additive v7 nickname table is separate from rating history. Friend lookup still uses the stable username.

Full-suite fixture maintenance: authenticated network duplicate-name test now saves its intended nickname through the real API. Existing Old Maid completion test used slot zero forever; unchanged hand-order-preserving engine can legally circulate that card without reaching other pairs. Only the fixture pick policy now uses a fixed-seed varied legal index; existing legality assertions and 1,500-move completion cap remain unchanged (five independent shuffled-deal reruns passed).
