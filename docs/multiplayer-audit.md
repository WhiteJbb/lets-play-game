# Multiplayer isolation and bounded-load audit

Base: `ec08e1f4300ca9fa75fd2e4cdfe03f66222e15ce` (tree
`19bcd2da7d6428f5e1f3620a93df8cf23ebb542d`, identical to local `b7b2df1`).

## Changes

- A client's `sync` or rejected stale-revision request now refreshes that client
  only. Previously each request broadcast fresh private snapshots to every seat,
  multiplying traffic and DB work when many clients reconnected or retried.
- Each live-game broadcast computes the viewer-independent public rank badge
  once per account (6 instead of 36 calls for six members). The cache exists only
  for that broadcast; no cross-request stale data. Lobby badges still run per
  viewer, preserving friend/privacy-dependent profile and history visibility.
- No game rules, HTTP authentication, reconnect grace or persistence schema changed.

## Reproduce locally

Requires repository dependencies and Node >=24.12. No credentials needed.
The fixtures seed synthetic accounts with unusable password hashes in a newly
created temporary SQLite database. Test servers bind `127.0.0.1` on ephemeral
ports. Neither a service URL nor an existing DB can be passed to the load script.

```sh
npm run check
node --test --test-concurrency=1 tests/multiplayer-*.test.ts
node --test --test-concurrency=1 tests/network.test.ts tests/room-entry.test.ts \
  tests/room-seat-lifecycle.test.ts tests/friends.test.ts tests/rank-room.test.ts \
  tests/rank-durability.test.ts
node scripts/multiplayer-load.ts --rooms=5,10,20 --seconds=10
node scripts/multiplayer-load.ts --rooms=5 --seconds=5 --polling
```

The load tool runs the server in a separate child process, with actual Socket.IO
clients, mixed member-only/member-and-guest rooms and different games. It caps
itself at 20 rooms / 100 sockets / 60 seconds per tier. Rooms attempt one legal
move every 200ms; completed rounds restart, timed phases wait naturally. There is
no guarantee every game finishes in a short run. Each tier uses a fresh process
and DB. A simultaneous token-reconnect wave follows the measured action phase.

Metrics: action ACK and delivery to every seat p50/p95/p99/max, accepted actions/s,
server event-loop delay/utilization, server RSS/heap, unexpected disconnects,
wrong-room snapshots and reconnect results. Startup/account seeding, teardown
and the reconnect wave are excluded from steady-state latency measurements.

## Verified results

All **5 new regressions + 28 existing network/lifecycle/friend/rank durability
regressions passed**. `npm run check` passed. The two targeted amplification
regressions were also run against unmodified `ec08e1f` and failed as intended:
36 badge reads rather than 6; two unsolicited snapshots reached the other player
for one sync plus one stale request. The fixed file was restored afterward.

Shared cloud, Node v24.24.0, Linux x64, exposed Xeon Platinum 8573C / 9 CPUs /
9.73 GiB RAM. UI agents paused browser/build/full-suite work for these runs.
The server and client driver were separate processes.

| Rooms / sockets | Transport | Accepted actions/s | ACK p50 / p95 / p99 ms | All seats p95 ms | Server RSS before → after MiB |
| --- | --- | ---: | --- | ---: | --- |
| 5 / 30 | WebSocket | 24.1 | 3.74 / 12.92 / 28.88 | 13.21 | 103.5 → 106.5 |
| 10 / 52 | WebSocket | 48.2 | 3.12 / 17.66 / 48.77 | 18.19 | 103.9 → 107.2 |
| 20 / 100 | WebSocket | 96.8 | 3.15 / 18.63 / 32.22 | 19.25 | 108.2 → 130.0 |
| 5 / 30 | HTTP polling | 24.2 | 12.73 / 35.88 / 44.80 | 35.88 | 102.3 → 108.3 |

WebSocket tiers lasted about 10 seconds each; polling lasted 5 seconds. All had
**zero request errors, unexpected disconnects or wrong-room snapshots**. The
post-measurement reconnect waves succeeded **5/5, 10/10, 20/20 and 5/5**.
At 20 rooms all 16 games made real moves (977 total accepted actions). Server
event-loop utilization was 18.3%, event-loop delay p95/p99 14.59/25.69 ms,
maximum 47.25 ms. The monitor uses 10 ms resolution, so its baseline is near
10 ms, not zero. End-of-phase heap was 25.48 MiB (initial 25.13 MiB).

These are observations at the specified offered rate, **not measured saturation
capacity**. No before/after speedup claim is made from noisy wall-clock runs;
the verified improvement is the deterministic reduction in duplicated work.
Raw tier measurements are in `docs/multiplayer-load-results.json`.

## Coverage

- All 16 games coexist; each receives real legal moves and duplicate/stale
  submissions. Old Maid concurrent preparation is included.
- Room isolation, private seat tokens, own-hand preservation through guest resume,
  account-bound member resume, unauthorized spectator requests, guest host denial.
- Simultaneous turn actions, exactly-once accepted state revision, per-socket rate
  limit recovery, duplicate-tab takeover and old socket disconnect, invalid old
  token after account-based fresh-tab recovery, HTTP polling transport.
- Actual local TCP jitter (5/15/35/60ms per chunk, ordering retained), abrupt
  underlying connection loss, token resume and delayed stale-move rejection.
- Dedicated call-count regression for public rank badges; lobby per-recipient
  profile privacy; no peer broadcast on `sync` or stale requests.
- Existing suite covers friend invitations, host changes/guest closure, leave
  after finishing, expired/revoked sessions, rank consent, settlement retries,
  SIGTERM/SIGKILL restart recovery and failed settlement intake.

## Limits and operational implications

- This is bounded local protocol/logic testing, not internet/mobile-network or
  production throughput certification. Browser rendering and GPU are not part of
  server ACK measurements. CPU/memory are reported as exposed by a shared cloud
  VM; container quotas may not be exposed.
- Active rooms are in process memory. Server restart loses live matches even
  though journaled finalized ranked results recover. Multiple independent Node
  replicas cannot share rooms without a shared room owner/state design.
- A disconnected seat is reserved for the existing 120 seconds. Exceeding this
  grace may end an unfinished game; guests need their saved seat token, while
  authenticated players can recover their own vacant seat by room code.
- SQLite is synchronous. External writer contention can block the event loop
  for the configured 2-second busy timeout. These healthy-storage load numbers
  do not certify behavior under a disk stall or arbitrary DB lock contention.
- Short before/after RSS observations are not a long-duration memory-leak test.
  Login/password-hashing bursts and maximum-500-room operation are not measured.
- No production server, deployed site, real user account or existing database was
  touched. These are merge candidates, not deployment confirmation.
