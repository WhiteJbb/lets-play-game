# World Trip readable roll and transit choices

## Behavior

- The server still resolves every roll, route, bonus, payment and choice. No rule or server move key changed.
- One renderer-independent presentation clock drives both the WebGL pawn and the DOM board: 820 ms tumble, 1,500 ms result, 440 ms per tile (300 ms hop), then 550 ms arrival.
- The centered dice card keeps the perimeter visible. A pawn marker and named location strip identify the moving player, including other players' turns.
- Transit choices appear in a centered dialog after the roll reveal, with keep / minus one / plus one, the exact distance and destination. Escape does not silently hide the pending decision. The next movement has a short orientation pause, not another roll reveal.
- Only legal current-revision actions are submitted, with a synchronous duplicate-click guard. Purchase and terminal result dialogs wait until movement finishes.
- Reconnected snapshots are baselines, not replays. Hidden tabs and explicit skip settle to current server state. Reduced motion retains a readable result without moving/spinning animation.
- A slow visible WebGL frame can downgrade to the DOM board without discarding the current timeline. The failsafe is route-length dependent rather than a four-second timeout.

## Verification

- Production build and TypeScript check passed.
- Focused timing/playback unit tests: 9 passed, including a 12-step airport wrap, voucher paths, flight, cruise, reduced motion, duplicate snapshots, baseline reconnect and slow frames.
- Live production-build two-browser tests: 7 passed. Covered normal desktop and native 1920×1080 fullscreen; all three voucher choices; ordered phase/tile observations on both clients; no movement underneath a forced dialog; reduced motion; reconnect while choosing; opponent's next turn; skip; bankruptcy's final movement before the result dialog.
- Existing live pacing/reconnect regression: passed. The separate lobby/archive test times out on its unchanged profile selector: it looks for the game filter before opening the current Games tab. Profile code was not changed in this task; the profile worker was notified.
- Full serial unit suite: 209/210 passed. The unrelated `oldmaid · all supported player counts finish by valid actions` test fails its 1,500-action limit on the unchanged baseline `6c46f80` as well. No Old Maid source or rule was modified here.

## GPU limitation

Actual SwiftShader rendering reached a first rendered WebGL scene, but the slow-frame roll exposed the old cancellation behavior and the cloud runtime disconnected during subsequent attempts. A complete post-fix hardware-GPU run was not verified in this environment. The shared playback/slow-frame behavior and DOM presentation were verified; the optional `WORLD_GL=1` browser case is retained for a GPU-capable runner. No production deployment, service restart or production database operation was performed.
