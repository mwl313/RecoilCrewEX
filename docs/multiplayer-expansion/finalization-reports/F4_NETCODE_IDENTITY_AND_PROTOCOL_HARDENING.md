# Finalization F4 — Netcode Identity and Protocol Hardening

## Phase

F4 — Strict tank-scoped operation identity and protocol versioning.

## Starting state

- **Branch:** `codex/ex-fleet-correction-finalization-long-horizon`
- **Previous commit:** F3 (`571d0e7`).

## Scope

- Operation-log entries carry mandatory TankId (+ player identity).
- Impulse operations record identity at apply time.
- Per-client snapshots carry a server-filtered local op log.
- Predictors reject non-local operations.
- Client-supplied `playerId` removed from upgrade selection; Tank 0
  ownership fallbacks removed; identity-less input/action rejected.
- Protocol version bumped and compatibility tests updated.

## Work performed

- `src/shared/sim/opLog.ts`: `OpEntry.tankId` mandatory,
  `playerId: PlayerId | null`; `recordOp` requires identity.
- `src/shared/effects/tankImpulseSystem.ts`: impulse ops record
  `{ tankId, playerId }` (gunner/driver owner of the target tank).
- `src/shared/net/protocol.ts`: `PROTOCOL_VERSION` → **23**;
  `tankId` mandatory on input/action messages; `playerId` removed from
  `SelectUpgradeMessage`; snapshot `opLog` typed `OpEntry[]`;
  `LocalAckBlock.opLog` added.
- `src/server/room.ts`:
  - `resolveRequestTankId` rejects identity-less requests (no compatibility
    tank mapping);
  - per-client `localAck.opLog` is server-filtered to the client's tank.
- `src/client/app/networkStatePresenter.ts`: predictor replay uses
  `localAck.opLog` filtered strictly by the local tank (no identity-less
  legacy allowance).
- `src/client/app/gameClient.ts`: upgrade selection sends no `playerId`.
- `src/shared/progression/progressionSystem.ts`:
  `ownershipTankFor` returns `TankId | null` (no silent Tank 0).
- Tests migrated to the mandatory-tankId contract (room, actions,
  sharedTankStartAdapter, jumpDash, baselineCharacterization,
  roomContentMetadata); protocol assertions updated to 23
  (lobbyProtocol, protocol, instantTurret, progression networkProtocol).

## Tests

- New `tests/fleet/reconciliation.test.ts` (4 tests): simultaneous tank
  recoil ops carry distinct TankId identity; allied knockback op targets
  Tank B while Tank A fires; two Split crews generate per-tank Driver ops in
  one tick; server-filtered `localAck.opLog` contains only the client tank.

## Validation

- Focused: `tests/fleet/reconciliation.test.ts` — 4/4 PASS.
- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS; no generated file changed.
- `npm test` — 223/230 files PASS, 1686/1694 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake; no
  new regressions).

## Files changed

- `src/shared/sim/opLog.ts`, `src/shared/effects/tankImpulseSystem.ts`,
  `src/shared/net/protocol.ts`, `src/server/room.ts`,
  `src/client/app/networkStatePresenter.ts`, `src/client/app/gameClient.ts`,
  `src/shared/progression/progressionSystem.ts`.
- Tests: `tests/fleet/reconciliation.test.ts` (new) and the migrated
  room/netcode/protocol suites.

## Exit criteria

- [x] Op-log entries carry mandatory TankId + player identity.
- [x] Impulse identity recorded at apply time.
- [x] Server-filtered local op log per client; strict predictor filtering.
- [x] Client `playerId` removed; Tank 0 fallback removed; identity-less
      input/action rejected.
- [x] Protocol versioned (23) with updated tests.
- [x] Typecheck/build green; no new regressions.

## Next phase

F5 — Cannon collision and allied tank physics hardening.
