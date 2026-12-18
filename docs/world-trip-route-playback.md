# World Trip route playback and board cards

## Root causes fixed

- A new wallet, phase, or next-turn snapshot cancelled/replaced the local movement plan. A fast player could therefore make another client's pawn snap to its final city.
- A snapshot retained only the latest movement. A roll followed immediately by a cruise choice could lose the first route.
- The fallback airplane stayed at the origin until the final position arrived rather than flying between tile centers.
- A wall-clock timeout could finish an animation early on a slow visible renderer.

The server now retains the latest 64 authoritative routes, with original dice and that route's arrival receipt. The client queues unseen route IDs, freezes other pawns at their displayed locations, and finishes each route before starting the next. Metadata and later liquidation enrich a receipt without restarting motion. New/reconnected clients baseline at the current state instead of replaying historical cards. Fast mode finishes movement immediately but still shows earned cards. Explicit skip/hidden-tab handling discards the backlog; reduced motion retains the readable result but avoids travel motion.

Current travel-card rules award/deduct cash or grant a transfer pass. They do not contain forced-movement cards, and no new movement rule has been invented.

## Presentation

- Required transfer choice is a printed pass plus three concise destinations in the board center. Native dialog focus/keyboard semantics remain, but its backdrop is fully transparent with no blur.
- Arrival rewards are physical printed cards, not a dark overlay panel. They appear only after their own route, close on confirmation or after 4.2 seconds, and identify the actor. Debit cards distinguish the nominal charge, actual paid amount, pending liquidation, and bankruptcy.
- Card size fits the board interior on short desktop windows, leaving perimeter cities visible.
- Original bank/ship/airplane/pass illustrations replace tiny special-action marks. The native board has a modeled bank with steps, columns, roof and a high-contrast BANK/은행 facade. Fallback has the matching bank illustration.
- Native Three pawns and pure per-frame geometry tests use the same position function. Empty pawn meshes in two-player rooms are safe. Fallback flight measures actual tile centers and renders a continuous airplane arc.

## Verification

- TypeScript and production build.
- World/server unit tests: route ordering, coalesced roll + cruise, rapid players, wrap/airport bonus, metadata updates, arbitrarily slow frames, reduced motion, reconnect/skip, original dice, receipt settlement, frozen bankruptcy, empty native seats, bank structure and continuous per-frame native geometry.
- Two real browser clients through the actual room entry point: required transfer choices, transparent backdrop/focus/Escape, fullscreen flight with many intermediate frames, fast roll + cruise observed without route loss, receipts and subsequent turn, bankruptcy/liquidation, owned deed/build/takeover regressions.
- Desktop screenshots at 1440×900, 1280×720 and native fullscreen.

Full native WebGL gameplay remains unverified on this cloud runner: prior software-GPU runs destabilized the shared computer. CPU fallback gameplay and the exact native position/geometry code are tested separately; those checks are not claimed as a full WebGL playthrough.
