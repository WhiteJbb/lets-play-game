# World Trip / Journey: map and travel ledger

## Design decisions

The map remains the largest surface. Cash, personal cards, public players and
arrival receipts share one continuous right-hand ledger. The action strip stays
below the map, rather than dividing the bottom into several competing boxes.
World Trip uses matte slate; Journey uses a muted forest palette. Player rows use
the existing safe avatar component, a numbered seat marker, a readable name,
explicit turn text, and a labeled cash amount. Public data and private-card
boundaries are unchanged.

On short PCs, secondary arrival details scroll inside the journal; the complete
wallet and all statements remain one click away. Miniature banknotes are a
wallet affordance, not the only way to read money: the large balance is always
visible, and the wallet dialog retains full-sized denomination artwork.

Decisions use one opaque surface and separated cost / consequence / remaining
cash information. Career backs remain hidden until selected. All 12 housing
options and the skip controls are retained. No renderer, game-engine, data,
settlement or network logic was changed.

## Primary design references

- [Board Game Arena UX/UI guidelines](https://doc.studio.boardgamearena.com/framework-documentation/guidelines/): prioritize the current action and board, make player state readable, keep secondary content out of the main play surface.
- [Ubisoft Monopoly accessibility spotlight](https://news.ubisoft.com/es-es/article/6KBIQNPgqtAQWeyvX7UTPI/monopoly-accessibility-spotlight): readable type, strong default contrast and non-color-only status. These principles informed the UI; no commercial artwork or layout was copied.

## Reproduction

Build with `npm run build`. `tests/campaign-ledger.spec.ts` creates real ephemeral
server rooms, registers a local test account, resumes server-issued seats through
the regular room URL, and uses browser controls. It runs 5 World Trip seats and 6
Journey seats at 1280×720, 1440×900 and 1920×1080, both normal and native fullscreen.
The checks cover horizontal overflow, visible player rows, board prominence,
control hit targets, a real purchase, wallet focus restoration and a real Journey
move/card dialog. Test output includes screenshots and geometry.

Default run is explicit WebGL-disabled fallback. `CAMPAIGN_WEBGL=1` enables a
serial SwiftShader run. That test-only init script relaxes the software-GPU
performance-caveat guard; the production guard is deliberately unchanged. This
is genuine Three.js software rendering, not evidence of hardware-GPU frame rate.

Additional regression suites: `journey-city-desktop.spec.ts` (PC spinner),
`journey-decision-cards.spec.ts`, `night-market-ui.spec.ts`, and the 33
`journey-city*.test.ts` / `night-market*.test.ts` engine/network tests. The compact
banknote regression now separately verifies thumbnails and enlarged wallet art.

No deployment or production account/database changes are part of this work.

## Verified in this pass

- Production TypeScript/build passed.
- 33 campaign engine/network tests passed.
- Existing two-client Journey spinner/keyboard/reload and hidden-career /
  all-housing-choice tests passed.
- Full 12-screen matrix passed in explicit 2D fallback and again in genuine
  Three.js via SwiftShader (5-seat World Trip, 6-seat Journey).
- World Trip opaque HUD typography audit measured a minimum contrast of 9.08:1.
- A final copy pass removes the repeated roll instruction from the lower strip;
  the main centered control is the only CTA. Observer/motion status remains.

The browser tests are local ephemeral accounts/rooms, not a deployed friend
server. Software-GPU responsiveness is not a claim about hardware performance.
