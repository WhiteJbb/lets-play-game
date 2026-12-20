# Common surface readability pass

Scope: collection, account/profile, waiting table, friends, shared result and confirmation sheets, rules, and the local operations page. PC-first at 1280×720 and 1920×1080. Existing game-specific art and gameplay files are deliberately outside this pass.

## Observed problems and changes

- **Records opened like a settings form.** The photo editor and nickname explanation pushed the game rank to the bottom of a 720px screen. The profile now starts with the player's photo/name and a keyboard-operable `프로필 편집` disclosure. The same upload/remove and nickname forms remain inside it. Level, game filters, placement and records are visible sooner.
- **The waiting clock looked like a full-width form.** The shared select's `width: 100%` consumed an entire rail and wrapped sound/leave controls onto another row. Its waiting-only width is now 210px; invite/rules/clock sit on one rail, with the start action separate. Low-priority utilities no longer look like primary actions.
- **Seat names were compressed by metadata.** Host/own badges competed with the nickname on one line. PC seats now give the nickname its own full line and put rank/host/own state below it. The nameplate box is removed on PC, while avatar, tier pin, focus ring, hover details and quick friend actions remain.
- **Long promotion receipts lost the close control.** The shared result header now stays visible while the player scrolls through six-player scores, RP, awards and history. Its opaque backing does not expand the horizontal scroll area.
- **A stale generic footer contradicted persistent Stud chips.** Removed `칩과 점수는 판마다 초기화돼요.` rather than replacing it with another irrelevant slogan.
- The profile's old sticky backing extended 12px past the narrower phone padding. Its horizontal inset now follows the actual sheet padding. A legacy `summary svg:last-child` rule also affected the new profile person icon; the icon is explicitly centered and never rotates as a disclosure arrow.

## Intentionally retained

The green felt title composition and collection artwork, scan-first chaptered rulebooks, friend rows and operations warning hierarchy already serve their purpose. No cosmetic palette replacement, repeated dashboard containers, generated decoration, engine rule changes, account-data migration or production deployment is included.

## Reproduction and regression coverage

- `tests/common-design.spec.ts`: home/auth/profile/empty friends; native profile disclosure by keyboard; avatar centering; compact clock and complete fallback nickname at both PC sizes; all 16 rulebook entry points, text-width checks and focus return.
- `tests/rank-waiting.spec.ts`: six authenticated seats, long nickname, tier pins, game-specific consent, guest restrictions and game switching. Names must fit; the tiny fractional-pixel pin intersection uses a 0.999 tolerance rather than an unreliable exact 1.
- `tests/rank-profile.spec.ts`: six-player real settlement and promotion, result close control after scrolling at 720p/1080p, title cabinet and secondary 390px overflow check.
- Existing avatar, friend-avatar, nickname, lobby-popups and admin-status browser scenarios cover real save/delete/replacement, invitations, quick friend actions, win/loss/draw, safe confirmation, admin bootstrap and live room isolation.

The avatar fixture saves the intended profile nickname before joining, matching the current authenticated-room behavior rather than relying on the obsolete name field in the join payload.

## Verification boundary

Browser checks use local CPU Chromium, two real browser clients plus synthetic Socket.IO participants, ephemeral test accounts/databases, and normal/reduced-motion variants from the existing scenarios. These verify the changed common surfaces, not GPU rendering quality, a public Internet deployment, Safari, or a physical mobile device. No private production account or live room was changed.
