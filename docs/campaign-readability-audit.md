# Campaign readability audit · 2026-12-21

Scope: World Trip and Life Journey presentation only. Base source `cc82019ddab7f887fcd8ebefd7e9ebff7bc682f9`.

## Findings and changes

The existing map/ledger split, focused turn actions, physical cards and illustrated deeds already fit the desktop matrix. This pass does not replace the miniature-city art, 3D renderer, route playback, economy or server-authoritative choices.

- **Journey housing:** the 12-house gallery gave identical visual weight to affordable and unaffordable properties. At 720p the overflow continuation was easy to miss and price/remaining-cash text was small. Added flat `전체` / `살 수 있는 집` browse filters, visible continuation cue, stronger price hierarchy and distinct shortfall/disabled styling. The default remains the full catalogue; filtering is local display state and cannot purchase or change the turn. Cards scroll independently of the skip/map controls.
- **World transfer pass:** landing city and final movement distance were a single small secondary line. They now form a separate destination row. The short-PC layout reduces illustration spacing before the board-fit transform, instead of shrinking all action text. Required choices remain above the visible map, not in the corner or behind a blurred veil.
- **World arrival receipt:** actor and automatic-close information are raised from 10–11px to 12px with stronger ink contrast. The printed card illustration and physical presentation are preserved.

For the changed text pairs, computed sRGB contrast is 7.79:1 (inactive housing filter), 4.58:1 (disabled housing action), 6.14:1 (cash shortfall), 6.44:1 (ticket distance), 5.83:1 (ticket usage) and 5.24:1 (receipt close note). This is a scoped text contrast check, not an app-wide accessibility certification.

## Reproduction

Use the repository Playwright installation and Chromium. The relevant specs start their own in-memory local server, register a test account, and use a second real browser/socket client. No external account, deployed room or stored database is changed.

```sh
npm run build
CHROMIUM_PATH=/path/to/chromium JOURNEY_CARD_STILLS=1 \
  npx playwright test tests/campaign-ledger.spec.ts tests/journey-decision-cards.spec.ts \
  tests/world-city-experience.spec.ts \
  --grep 'ledger PC|blind fan|ticket-overflow|takeover$|gallery-flight'
```

`campaign-ledger.spec.ts` covers five-seat World Trip and six-seat Journey at 1152×768, 1280×720, 1440×900, 1744×1350, 1920×1080 and 2560×1080, both normal and native fullscreen. Assertions include the primary action's hit target, roster/footer bounds, horizontal overflow, and real purchase/state delivery. Journey card tests cover blind career choice/privacy, all twelve houses, affordable filtering without server mutation, keyboard access, cash deduction and the other client's view. World tests cover transfer destinations, purchase/takeover and owned-deed/flight UI.

## Verification result

- Production build/type check passed. Focused Journey/World unit regression: **31/31**.
- Six distinct actual-room browser scenarios passed: the two max-seat ledgers, blind career/housing selection, takeover, deed gallery/flight, and transfer pass/reward. The main batch passed five; the transfer test initially tried to resize a native-fullscreen Chromium window, which Chromium forbids. After correcting that test-only step, the transfer scenario passed its isolated rerun in 28.4 seconds. No product workaround was applied for this runner restriction.
- Native fullscreen housing choices were separately checked at 1280×720 and 1920×1080; transfer choices at native 1280×720 plus the six-size normal-window matrix. Final rendered destination text remains at least 12px at both key desktop sizes. Changed cards were visually inspected, not only measured.
- Default housing view retains all twelve homes, the optional affordable filter makes no server move, and the subsequent real purchase still deducts 700 from 900 and appears to the other client with 200 remaining.

## Environment limitation

Browser evidence is CPU Chromium with WebGL deliberately disabled. It validates the actual DOM HUD, native fullscreen, overlays, controls and the production fallback route presentation, but **does not verify native GPU rendering or Safari**. No Three.js geometry, materials or animation timeline changed in this pass. Keep a native-PC WebGL visual check in release validation.
