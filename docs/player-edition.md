# Player edition · local design verification

## Scope

One Card and Yacht deliberately keep their established player UI. World Trip,
Journey, rules and generic dialogs are not changed. No game state, engine,
socket payload, turn legality, account storage or deployment changes.

- Public identity is one avatar, readable name and the engine's existing stat.
  Reconnecting/departed status does not replace the still-relevant game stat.
- A single turn sentence stays in the table header. Active avatars are outlined;
  there is no second textual turn badge on every seat.
- Local identity belongs to the owned objects in Liar's Dice and Domino, rather
  than a duplicate footer. Cups/dice/tiles retain their actual rendering and
  actions, without a second rectangular dashboard around them.
- Chess/Janggi on normal desktop use a board-side rail; captured pieces are open
  trays rather than cards. The board remains large without stacking identities,
  notices and captured-piece boxes above/below it. Board-relative typography
  retains an explicit inline-size container after the frame becomes contents.
- Mobile six-seat names stack over stats instead of shrinking PC typography.

## Design reference

[Board Game Arena UX/UI](https://doc.studio.boardgamearena.com/framework-documentation/guidelines/)
was consulted for grouping related player resources, limiting redundant panel
information, retaining actions on the physical game components, and communicating
turn/status beyond color. This is an independently styled felt-table design;
no artwork, code, icons, wording or layout from a commercial game was copied.

## Verification

`npm run build` succeeds. `tests/player-edition.spec.ts` exercises twelve changed
games through the real solo preview, taking an actual turn, with identity counts
and error checks. It checks 1280×720, 1440×900, 1920×1080, 390×844 and 320×720 in
normal/native-fullscreen views, including six-seat Stud and Liar, Chess and Domino.
One Card/Yacht opt-out and normal-board containment have explicit regressions.

Screenshots were visually reviewed, not merely generated. Review caught and
fixed six-seat Stud's legacy small font, Janggi's container-relative lettering,
and a normal-board intrinsic-height problem. Preview names and deals are
synthetic. Evidence is not a deployed server or real-user session.

The full pre-existing unit suite reports 201 pass plus an Old Maid simulation
termination failure and two 15-second account timeouts under concurrent load.
The unchanged 70f004e baseline also reproduces the Old Maid failure. The isolated
account suite passes 6/6. No server or shared rules files were altered to hide it.

Browser tests require local Chromium; the verification machine uses its cached
binary and a temporary Playwright config with longer cold-start waits. No
production port, DB or secret is used. Real-device Safari/touch/audio and a
production deployment are not verified by this pass.
