# World Trip / Life Journey desktop viewport audit

## Scope and fixes

Integrated on `b32afb21c7137f6c09b18c80e971faa38fcfabe8`, preserving the preceding classic, card, dice and multiplayer-load changes. Gameplay, movement, card content and the existing visual design are unchanged.

- **Life Journey, six players:** at 1280×720 the last roster row previously ended at y=752.5, outside the window. The short-desktop roster now uses 44px hit targets and ends at y=667.5; its footer remains visible. The roster, rather than the whole ledger, owns overflow on shorter windows.
- **Life Journey, retirement:** reduced excess spacing in the short-desktop settlement dialog so the album action is fully visible and center-hit-testable at 720p. Text sizes and the scrollable keepsake collection are preserved.
- **World Trip, arrival receipts:** the old board-fit transform reduced some 720p confirmation controls to about 28px and body copy to about 9.5px. Compact illustration/spacing before fitting, retain the original illustration, and enlarge confirmation controls. Final tested receipts have controls at least 40px and body copy at least 11px after transforms. The 1280×720 transfer-ticket receipt measures 48px / 13px respectively.

## Verification

CPU-renderer fallback in Chromium, one browser worker, no concurrent build/load stress:

| Coverage | Result |
| --- | --- |
| TypeScript + production Vite build | Passed |
| Entire Node suite, serial | 283 passed, 0 failed |
| Unique campaign browser scenarios | 24 passed across final runs |
| Maximum-seat debug / real-room layout states | 48 passed |

Viewport matrix: **1152×768, 1280×720, 1440×900, 1744×1350, 1920×1080, 2560×1080**. Each game's actual `/debug` entry and a live room with two real browser clients were checked at every size in normal and native fullscreen, with five World Trip / six Life Journey seats. Additional seats used Socket.IO clients. Assertions cover horizontal overflow, action/footer visibility, player-row bounds and hit targets, content width, and bounded HUD type sizes. Screenshots are produced for the matrix.

Scenario coverage includes World Trip purchase/deeds, takeover with and without sufficient cash, wallet/gallery and flight selection, cruise/rapid movement, travel cards, transfer tickets/overflow, debt and bankruptcy receipts; Life Journey blind career selection/reveal, twelve house choices, wallet/private album state, paydays, events, wedding/family, mandatory stop and retirement. Existing movement/route visibility checks remain in place. The added receipt matrix verifies displayed controls by `elementFromPoint`, post-transform physical size, and retained artwork; it does not scroll hidden actions into view.

The first final browser run passed 21/24; three receipt tests hit a **test-clock pause race**, not a product assertion. The harness now pauses 100ms ahead and advances actual resize frames while preserving the receipt lifetime. All five receipt scenarios passed on the final rerun; the other 19 scenarios had passed unchanged. This is not a claim of one uninterrupted 24/24 run.

### Reproduce

```sh
npm run build
node --test --test-concurrency=1 tests/*.test.ts
CHROMIUM_PATH=/path/to/chromium JOURNEY_CARD_STILLS=1 \
  npx playwright test -c playwright.campaign-layout.config.ts \
  --output=.cache/proof/campaign-layout
```

The Playwright config launches the dev-only `/debug` preview. Real-room specs launch isolated local production servers and databases. `CAMPAIGN_PRODUCTION_ONLY=1` skips the debug preview for targeted production-only runs. Final audit logs/screenshots were retained locally under `.cache/proof/final-browser`, `.cache/proof/final-receipts-framed`, `final-build.log` and `commit-node.log`.

## Limits

- **Actual WebGL rendering was not verified.** Previous software-GPU attempts repeatedly destabilized this cloud environment; one CPU-only run also lost its executor and was rerun after recovery. No GPU visual or performance claim is made.
- Static camera review found aspect-ratio bounds rather than viewport-proportional glyph sizes: Journey overview height `max(38.6, 87/aspect)` and starting district `max(17.2, 33.9/aspect)`; World Trip orthographic height `max(11.35, 22.5/aspect)` (side view `max(15.7, 25.6/aspect)`). This is code/math evidence only, not a substitute for hardware-rendered screenshots.
- PC-first audit; no claim of a complete mobile, every-language, every browser or every possible game-state audit.
- No deployment, production restart, production database changes or branch deletion.
