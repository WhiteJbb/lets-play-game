# Shared dialog pass

Scope: result score slips, rulebook, account surface, and leave/cancel confirmation. No game engine, record format, public profile contract, card privacy, or rank-motion timing changed.

## Design decisions

- Cool paper score slips distinguish a finished hand from its green felt table. The result and player scores precede the next action; quieter text links handle review/return. No repeated outline frames.
- The rulebook is a green cloth folio with a left chapter index on PC and a horizontal index on narrow screens. The full rules and examples remain; readable 16px body text, left alignment, and meaningful chapter focus take priority over density.
- Confirmations are opaque, in the native top layer (including fullscreen), state the consequence, and initially focus the safe action. Escape dismisses without sending an action.
- Account close restores the exact title-award button inside the still-open result modal, instead of refusing all focus restoration merely because a dialog remains open. Shared sheets explicitly contain Tab/Shift+Tab.

## References used, not copied

- W3C [Modal Dialog APG](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/): modal inertness, focus containment, Escape, least-destructive initial focus, returning focus to the invoker/logical workflow.
- Ubisoft [Monopoly Accessibility Spotlight](https://news.ubisoft.com/en-us/article/6KBIQNPgqtAQWeyvX7UTPI/monopoly-accessibility-spotlight): readable defaults, contrast, left-aligned text, categorized manuals, optional physical interactions. No branded art, text, or layout copied.

## Reproduce

`CHROMIUM_PATH=<working Chromium> npm run smoke -- tests/modal-redesign.spec.ts tests/rank-profile.spec.ts tests/rulebook-quick.spec.ts`

`tests/postgame-popup.spec.ts` additionally verifies real normal/ranked two-browser outcomes, private seat-specific receipts, result replay suppression, and native-fullscreen results. Its all-16 solo loop is currently blocked at the pre-existing Old Maid auto-solver stopping before a terminal state; the loop is not weakened or the engine altered here.

`RANK_STILLS=1` emits synthetic-fixture private-result and nested-account screenshots. `MODAL_CAPTURE=before|after` labels PC and fullscreen capture files. Captures contain only local test identities, no real account data.
