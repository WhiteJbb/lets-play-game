# RP: clean 100-point divisions without changing promotion pacing

## Decision

Use a **presentation scale**, `table5-rp150.1`: `display RP = floor(3 × ledger RP / 2)`. The integer rating ledger, Elo expectation denominator (400), K factors, rounding, placement length, season reset and both settlement policies remain unchanged. This is not a gift of points, a faster ladder or a retroactive rerating.

An offset keeping Gold at 1,200 was considered (`floor(1.5 × raw − 600)`) but rejected: it would turn positive ratings below 400 into unexpected negative UI points. Pure ×1.5 keeps zero aligned, gives clean boundaries and preserves all positive ratings' sign.

| Tier | Old ledger start | New III / II / I UI boundaries |
| --- | ---: | --- |
| Bronze | 800 | 1,200 / 1,300 / 1,400 |
| Silver | 1,000 | 1,500 / 1,600 / 1,700 |
| Gold | 1,200 | 1,800 / 1,900 / 2,000 |
| Platinum | 1,400 | 2,100 / 2,200 / 2,300 |
| Diamond | 1,600 | 2,400 / 2,500 / 2,600 |
| Master | 1,800 | 2,700; no subdivisions |
| Grandmaster | 2,000 | 3,000; no subdivisions |

Initial internal 1,100 becomes **1,650 displayed RP**. Five placements still reveal the first badge. Bronze III extends below its nominal beginning as it did before; no new floor/clamping/point creation is introduced. Raw 0 stays 0; raw −1 displays −2. The system already allowed negative ratings, and the guide now explicitly says there is no lower floor.

### Rounded edges, deltas and conservation

The existing internal divisions are 67/67/66 points wide. The new boundaries are all 100 apart, with **exactly the same classification for every integer internal rating**:

- 1,266 → 1,899 (Gold III), 1,267 → 1,900 (Gold II).
- 1,333 → 1,999 (Gold II), 1,334 → 2,001 (Gold I).
- 2,000 is the nominal Gold I boundary, not an attainable value on this integer lattice. The player crosses it in the same match as before. `nextDisplayRp()` returns 2,000, never a projected 2,001 legacy boundary.
- Displayed change is `display(after) − display(before)`, **not** an independently rounded `1.5 × rawDelta`. An odd raw change can show adjacent integer magnitudes, e.g. raw +25 becomes +37 or +38. Repeated changes telescope exactly to the final displayed balance.
- The raw multiplayer zero-sum policy remains exactly zero-sum. Individually flooring each person's public score leaves a group rounding remainder in [−N/2, 0], never accumulating with rematches. In six-player simulations the displayed total differed from 1.5 times the conserved total by at most 3 RP. Do not claim every displayed match is zero-sum; it is the retained rating ledger that is.

Simply changing 1,267/1,334 to 1,270/1,340 would alter a few users' earned division and slightly delay promotions while still leaving unequal divisions. Recomputing the rating in a new integer unit would introduce different pair rounding. Neither is needed for cleaner numbers.

## Existing data and protocol

**No database migration, production write, backfill or SQL rewrite.** SQLite schema remains v7.

- `rank_ladders.rp/peak`, immutable lineups, `rank_results.before_rp/after_rp/personal`, hashes and queued canonical results remain in their original units.
- `table5-s1-proposal.1` and `table5-s1-conserved.2` keep their exact historical settlement behavior, including pending results recovered after restart. The presentation version is separate from these policy versions.
- Projection is performed only on outward reads: personal result/reloaded result, profile/current or old season/highest, recent history delta, friend profile, standings/difference, and the numeric rival story. That story derives endpoints from the immutable match-start lineup, not a rounded raw gap.
- Public numeric records carry `rpScale: "table5-rp150.1"`. `displayBadge()` and `displayPersonalResult()` are idempotent. Do not persist projected records or pass display values to `ratingDeltas`, `resetRp`, or the raw `nextRp`.
- Historic scores are presented in the **same current scale**, rather than mixing an old +20 receipt with a new +30 receipt. Underlying receipts/award dates/stats are preserved byte-for-byte. Old exported/raw logs remain old-unit evidence and are labeled as such in the previous audit.
- A placed previous quarter is reset in raw units with the unchanged formula, then projected. The UI explains convergence toward 1,650 by approximately 75%, with integer rounding. For example, raw 1,133 resets to 1,125: displayed 1,699 becomes 1,687. Recomputing solely from floored public endpoints would give a different 1,686, so it must not replace the original reset formula. Placements remain hidden; seat cards never expose exact RP; privacy gates are unchanged.
- Janggi's “higher-rated opponent” title still requires the same raw gap of 100, now described as 150 displayed RP. Existing proof IDs and awards are unchanged.

## Deterministic comparison

Run `node scripts/rank-scale-audit.ts > docs/rank-scale-simulation.json`. This imports the actual unchanged `ratingDeltas` and actual projection helpers; no accounts/network/production data. Seed 593765.

- 200 independent groups × 200 games each for equal 2, 3, 4, 5 and 6 players, plus mixed-weight six-player groups (4:2:1:1:0.5:0.25).
- **1,040,000 player states checked, zero tier/division/promotion mismatch.** The exhaustive unit test independently compares every integer rating from −2,000 through 6,000.
- Equal six-player ending distribution remains **1,172 Silver / 16 Bronze / 12 Gold** among 1,200 seats. Median displayed values by seat are 1,642–1,666 (previous internal medians 1,095–1,111).
- Mixed six-player medians become **2,007 / 1,810 / 1,642 / 1,627 / 1,467 / 1,338**, exactly the projected previous medians. Strongest first-Gold P10/median/P90 remains **10/17/30 games**. Second-strongest conditional values remain **32/69/139**, with 96.5% attainment; not a promise to an individual player.

| Perfect wins against the same initially equal opponent | First Gold before → after | First Platinum before → after | Initial winner change before → displayed |
| --- | --- | --- | --- |
| One Card | 7 → 7 | 76 → 76 | +20 → +30 |
| Chess | 6 → 6 | 57 → 57 | +25 → +37 |
| Yacht | 10 → 10 | 102 → 102 | +15 → +22 |

These are deterministic perfect-win examples, not expected/average match counts. Real fun, retention and intentional collusion are not established by a scale change.

## Verification

`tests/rank-scale.test.ts` covers exhaustive division preservation/order/negative scores, nominal clean boundaries, odd deltas, idempotence, hidden placements, 2–6-player rematches, both legacy/current queued policies across restart, immutable receipts/lineups/hashes, all public projections, friend privacy and season reset.

`tests/rank-profile.spec.ts` uses a real local six-seat One Card room and private temporary DB: the same 1,392→1,408 internal promotion is now **2,088→2,112, +24 RP**, with **88 RP** to the next clean 2,200 boundary. It checks profile, guide, history/result and replay privacy as well as the existing earned-title flow. CPU Chromium only; no production deployment or GPU rendering claim.

Verified candidate commands:

- `npm run build`: typecheck and production bundle passed (only existing lucide `use client` bundler warnings).
- `node --test --test-concurrency=1 tests/rank-*.test.ts`: **40/40 passed**, including crash/restart settlement tests.
- `CHROMIUM_PATH=/tmp/chromium RANK_STILLS=1 RANK_PC_ONLY=1 node_modules/.bin/playwright test tests/rank-profile.spec.ts --config proof/playwright.rank.config.ts`: **1/1 passed**, 28.1 s case time, at 1440×900. The normal proof still includes 1280/390 secondary screenshots unless PC-only is requested.
- An earlier screenshot-rich attempt was interrupted by the cloud environment becoming unavailable, with no test completion result. After reattach, the complete fixed-PC functional case passed. Do not count the interrupted attempt as a pass or claim a newly completed mobile regression.

Inspected captures: `result-host-1440.png` (2,088→2,112, +24, promotion and 88 to next), `rank-guide-1440.png` (current badge, clean tier road, 100-point guide), and the profile/cabinet in the same isolated live test. The pre-existing sticky account-header strip is owned by the separate controls-design change; no unrelated layout changes are included here.
