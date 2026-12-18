# Life Journey: stopped moments and illustrated cards

The production engine now advances only as far as the next applicable pass effect. Salary, marriage and child tiles are authoritative checkpoints: the actor sees one card after the car arrives, confirms, then moves the exact remaining distance without spinning again. No future tile's cash or passengers are applied early. Existing mandatory stops still truncate the roll. Landing-only action tiles remain landing-only; crossing one does not draw.

At an action tile the server privately selects an eligible event from the existing circulating deck. The player receives only an opaque draw command and card back. Drawing reveals the fixed result, never rerolls it. Immediate results require one confirmation; choice cards use their existing choice buttons as confirmation, without another duplicate interaction. Held-card identities stay private. Observers see the actor, public event context and public amounts, not private card contents.

Checkpoints and unopened action draws have a 90-second server deadline. Reload retains the same pending step and result. Duplicate/stale keys cannot repeat payment, passengers or draws. An actor's next turn is unavailable until that step resolves. Late observers retain the stopped snapshot for a short reading hold before queued movement continues; reduced motion skips driving, not required confirmation.

All private collection categories use one physical card component: existing original career/home artwork plus new original miniature family, finance and town-event illustrations. The PC album has an illustrated grid, full detail face, existing zone filters and existing card-use permissions.

Validation: new deterministic whole-game comparison covers 2/4/6 players, both initial route policies and two random seeds, matching final balances, debt, settlement, family, salary, skill, memories and owned card results with checkpoint-free legacy pacing. Old economic/continuous-renderer fixtures explicitly disable checkpoints; new production-default tests cover checkpoint authority, exact path continuation, hidden draws, stale actions, timeout and reconnect. CPU browser tests use the actual built room entry, two clients, normal/fullscreen PC, reload, reduced motion, salary sequence, family card, deck draw, and private collection filters/art. Native WebGL is not exercised here because this cloud's software GL has repeatedly disconnected the shared environment; the shared movement plan is unit-tested.

No production server, database or deployment was changed.
