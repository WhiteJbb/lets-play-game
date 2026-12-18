# World Trip: physical dice, city ownership and arrivals

## Rules

After fully paying another player's city toll, the visitor can **pass or acquire** that city with remaining cash. No automatic loan or sale is taken for an acquisition. A bankrupt visitor does not receive an acquisition option; special spaces and one's own cities are excluded.

Acquisition price is **150% × (land investment + cumulative construction costs)**, rounded up to the next ₩10,000. Land investment is at least the city's printed price, including an original auction premium if there was one. Every completed building tier is included, not merely the last upgrade. Later acquisition premiums do not compound. The old owner receives the entire acquisition price in addition to the already-paid toll. The building tier is preserved; routes, rents and property values immediately use the new owner. Acquiring a landmark does not count as building one for rank achievements.

Example: Seoul land ₩1,200,000 + villa construction ₩500,000 = ₩1,700,000 invested. Acquisition is ₩2,550,000, paid separately after the normal ₩440,000 villa toll (without a connected-route bonus).

## Presentation

- The ready WebGL board uses its **actual physical dice**, enlarged at center. The exact two server values face upward and remain readable for 1.5 seconds. A small actor/sum caption is projected below the cubes, not a duplicate illustrated card. A DOM dice result is only used while GL is unavailable/loading/fallen back.
- Shared presentation timing still retains the origin, follows every tile, waits for arrival and then opens a decision. Reduced motion retains a readable result. There is no fixed four-second cutoff for long rolls.
- Owned cities have seat-colored physical edges and numbered ownership labels. The fallback board uses the same color and number, with a short purchase/transfer accent. Bankruptcy/sale clears ownership.
- My deeds are a responsive physical certificate gallery, with existing city illustrations, current building/toll/route and click-through details.
- Private flight selection is next to and below the central roll action, not in the lower corner. The legal options and their revision-bound keys are unchanged; selecting a destination alone never moves a pawn. Cruise options also occupy the central action area.
- Travel card and earned transfer-ticket receipts are authoritative, appear after arrival and identify the actor for both seats. Card claims distinguish nominal debit cost from actual settled cash. Receiving a voucher is distinct from the subsequent use/keep decision. Confirm or auto-close continues, while reconnect baselines and newer movements suppress stale receipts.

## Verification

Reproduce CPU-safe live tests after `npm run build`:

```sh
CHROMIUM_PATH=/path/to/chromium npx playwright test --config=playwright.world.config.ts
node --test --test-concurrency=1 tests/night-market.test.ts tests/night-market-room.test.ts tests/world-takeover.test.ts tests/world-arrival-reward.test.ts tests/world-presentation.test.ts tests/world-pacing.test.ts tests/world-playback.test.ts
```

The live fixtures use an isolated in-memory database and actual authenticated/guest Socket.IO seats through the built application. They do not modify production data.

Verified on the integrated source: production build/type check, **45/45** related node tests and **17/17 distinct CPU live scenarios** across the serial run and focused repeats. The live scenarios include both seats, normal/fullscreen layouts, voucher keep/±1, reconnect, reduced motion, cash-short acquisition, exact payout, owned-city edges, four-card gallery, flight/cruise, card/voucher/overflow receipts, liquidation, and partial-payment bankruptcy followed by final results. Screenshots of the gallery, central flight, takeover and earned voucher were visually reviewed.

The opt-in `WORLD_GL=1` native-renderer case additionally asserts GL readiness, no duplicate DOM dice and the two settled face values. **The full revised native-WebGL flow has not been verified in this cloud environment**: earlier full-board software rendering stalled the machine. All 36 dice value pairs and both camera projections are mathematically tested without a renderer; this is not a substitute for native-GPU visual review. CPU fallback, rule and lifecycle coverage is recorded separately from that limitation.
