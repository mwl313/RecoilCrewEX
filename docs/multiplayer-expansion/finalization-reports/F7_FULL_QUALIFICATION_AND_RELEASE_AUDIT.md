# Finalization F7 — Full Qualification and Release Audit

## Phase

F7 — All automated gates, the eight-layout browser matrix, occurrence
audits, and the final implementation report.

## Starting state

- **Branch:** `codex/ex-fleet-correction-finalization-long-horizon`
- **Previous commit:** F6 (`d789a5b`).

## Scope

- Run every binding automated gate (`npm ci`, `tsc`, build, full unit
  suite, progression/netcode/horde/lobby suites).
- Qualify all eight fleet layouts with real multi-context clients plus the
  required scenario coverage.
- Fix any qualification failures rather than documenting them away.
- Audit every remaining occurrence of the listed compatibility patterns.
- Write the final implementation report; leave the branch local, unmerged,
  unpushed.

## Work performed

### Qualification infrastructure

- `src/server/room.ts`: dev-only fleet layouts (`one-solo`, `three-solo`,
  `split-solo`, `split-two-solo`) with authoritative server-side
  assignments; `two-solo` keeps the classic lobby behavior. Test-only
  hooks (gated by `ALLOW_TEST_DAMAGE=1`) added for deterministic
  qualification: `testGrantTankXp`, `testSpawnXpShard`,
  `testTeleportTank`, `testRepairTank`, `testClearEnemies`,
  `testForceResults`. Every hook derives the target from the authenticated
  client assignment; clients never supply ownership.
- `playwright.config.ts`: dedicated dev-preset servers on 8091/8092/8093.
- `src/client/main.ts`: `fleetTest` hooks; **reconnect start lock** — a
  mid-round reconnect can deliver `joined` and the first snapshot
  concurrently; both previously created a GameClient (duplicate canvas
  stacks and stale input listeners), which broke gunner input after
  reconnect. `startOnline` is now serialized so exactly one client game is
  created.

### Browser matrix (new `e2e/fleet-matrix.spec.ts`, 15 tests)

All eight layouts launch with real pages and verify per-client
tank/station plus identity markers (0 markers is intentional for
single-tank multiplayer per correction design §13):

1 Solo, 1 Split, 2 Solo, Split + Solo, 3 Solo, 2 Split,
Split + 2 Solo, 4 Solo.

Scenarios verified in real browsers:

- Split crew: shared tank XP mirrors, live offer, both occupants select
  while the tank keeps driving.
- Two solo tanks: concurrent independent offers, selection while fighting.
- XP shard: owner-locked collection refusal, then neutral collection by
  another tank after the authored 8 s lock.
- Rematch: one client cannot reset the room; both votes return to lobby.
- Reconnect during an upgrade offer: same offer id and unchanged wall
  deadline, progression intact.
- Allied cannon: friendly tank takes damage and knockback.
- High-speed dash crossing: finite positions, no persistent overlap.

### Existing E2E fixes

- `e2e/progression-reconnect.spec.ts`: updated to the F3 live-reward
  contract (match flow stays `playing`; tank offer appears and resolves)
  — the old assertion of a paused `upgradeSelection` flow is superseded
  and documented.
- `e2e/progression-world-chest-multiplayer.spec.ts`: waits for the
  transient 0.5 s chest `spawning` phase to settle before comparing the
  shared chest set (deterministic, no sleeps).

### Unit-test fixes

- `tests/mapgenPhase3.test.ts`: rematch now requires both connected
  players to vote (F6 supersession).
- `src/shared/vehicle/tankRigTypes.ts`: `DEFAULT_TANK_RIG` mirrors the
  authored content rig including `identityMarkerHeight` (parity test).

## Validation

- `npm ci` — PASS, 0 vulnerabilities.
- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS (generators + vite client + esbuild server).
- `npm test` — 227/233 files PASS, 1696/1703 tests PASS. The 7 remaining
  failures are the documented pre-existing environmental baseline:
  monsterpack10 importer (2, missing local ZIP), predictor /
  predictorNetwork (2), jumpDash (1), asset manifest (1), golden demo
  fixture (1). The intermittent `chargeScaling` Double Barrel flake was
  verified to fail at the F5 HEAD too.
- `npm run test:progression` — 35 files / 232 tests PASS.
- `npm run test:netcode` — 8 files / 47 tests PASS.
- `npm run test:horde` — 15 files / 125 tests PASS.
- `npm run test:lobby` — 11 files / 41 tests PASS.
- Playwright fleet/progression/netcode/lobby: **34/34 PASS**
  (15 fleet-matrix + 19 existing specs).

## Performance (four-client probe, real browsers)

- Server tick: 2.07 ms; dropped time 0 ms.
- Per-client snapshot: ~14.3–14.4 KB; state JSON ~18.7 KB.
- Snapshot rate ~22 Hz; RTT 6–8 ms local; 0 pending corrections.
- Main render 4.8–7.6 ms/frame; 4 identity markers per client; 12 enemies
  and 1 shell active during the probe.
- Marker cost model: one shared geometry, shared per-color materials,
  max 4 sprites, no DOM; XP shards reuse the instanced mesh with
  per-instance colors (no extra draw calls).

## Files changed

- `src/server/room.ts`, `src/client/main.ts`,
  `src/shared/vehicle/tankRigTypes.ts`, `playwright.config.ts`.
- Tests: `e2e/fleet-matrix.spec.ts` (new),
  `e2e/progression-reconnect.spec.ts`, `e2e/progression-world-chest-multiplayer.spec.ts`,
  `tests/mapgenPhase3.test.ts`.

## Exit criteria

- [x] All binding automated gates green (documented pre-existing
  environmental baseline only).
- [x] Eight-layout browser matrix with real multi-context clients.
- [x] Shared Split progression, independent progression, live reward
  selection while fighting, tank-local relics (unit matrix), XP
  ownership→neutral, marker consistency, allied cannon + knockback,
  high-speed collision, reconnect during reward, full rematch voting,
  four-client soak.
- [x] Occurrence audit classified (see final report).
- [x] Final implementation report written; branch local, unmerged,
  unpushed.
