# Correction C1 — Remove Identity Fallbacks and Scope Protocol Authority

## Phase

C1 — Remove dangerous identity fallbacks and scope protocol authority.

## Starting state

- **Branch:** `codex/ex-fleet-correction-long-horizon`
- **Previous commit:** C0 (`c74421e4f5f414c1d3cf5c0255eff9375446fd91`), docs
  only.
- **Working tree:** C1 code changes were already present (uncommitted) when
  this checkpoint was resumed; they are preserved and completed here.

## Scope

- Fleet-critical code must never silently fall back to `fleet.tanks[0]`,
  `state.tank`, or `state.turret` for another tank.
- Invalid/missing TankIds reject or return null; development asserts catch
  unknown ids.
- Tank impulses carry a mandatory `TankId`; only local-tank impulses enter
  local prediction.
- Acks/op-log entries are scoped per authenticated client/tank.
- Solo stations may fire discrete Gunner actions (legacy role gate removed).

## Work performed

### Identity fallback removal

- `src/shared/fleet/combat.ts`:
  - `assertValidTankId()` remains a structural guard (integer, non-negative).
  - New `assertTankExists(ctx, tankId)` adds a fleet-membership development
    assertion so an unknown id is caught instead of mutating Tank A.
  - `enemyTargetBody()` returns `TankState | null`; `tankBodyByIdOrNull()`
    replaces the dangerous `tankBodyById()` fallback.
- `src/shared/damage/damageSystem.ts`: `applyTank` rejects missing/invalid
  explicit ids with `applied:false` and never mutates Tank A.
- `src/shared/effects/tankImpulseSystem.ts`: `TankImpulseSpec.tankId` and
  `TankImpulseWire.tankId` are mandatory; missing tanks throw; per-tank
  impulse ack map added.
- `src/shared/effects/recoilEffect.ts`: removed the last `state.tank`
  fallback; recoil resolves the fired tank by id and throws if absent.
- `src/shared/weapons/weaponBehaviors.ts`: MG/cannon behaviors assert the
  active tank exists and pass `tankId` into recoil/attribution.
- `src/shared/enemies/enemyBehaviors.ts` / `enemySystem.ts`: every
  `enemyTargetBody()` consumer guards the nullable result instead of
  dereferencing a missing tank.

### Per-tank protocol authority

- `src/shared/fleet/tankRuntime.ts`: per-tank `lastDriverInputSeq`,
  `lastGunnerInputSeq`, `lastActionSeq`; new `ackState()`; per-tank weapon
  `pendingActionSeq` via `weaponSystem.setPendingActionSeq()`.
- `src/shared/sim/systems/systemContext.ts`: removed match-global
  `pendingActionSeq`; `pushEvent()` defaults to `activeTankId` then
  `ownership.tankId` (never the primary tank by default in fleet sims).
- `src/shared/sim/opLog.ts`: `OpEntry` carries optional `tankId`/`playerId`;
  `NetcodeOpState.perTankImpulseSeq`.
- `src/shared/net/protocol.ts`: `TankImpulseMessage.tankId` mandatory;
  `SnapshotMessage.localAck?: LocalAckBlock`.
- `src/server/room.ts`:
  - reconnect and grace/input-timeout loops iterate every session/player,
    not only `room.driver`/`room.gunner`;
  - per-client snapshots now always carry the recipient's own `localAck`
    (tank id, input/action/impulse acks), including non-horde rooms;
  - station-aware input clearing for players 3–4;
  - `applyGunnerAction` authorizes by authoritative station (`gunner` or
    `solo`) instead of the legacy `client.role === 'gunner'` gate.
- `src/client/app/networkStatePresenter.ts` / `gameClient.ts` / `main.ts`:
  local ack replaces global driver/gunner acks; op log and tank impulses are
  filtered by tank so only local-tank impulses enter local prediction; solo
  stations send discrete Gunner actions; `localAck` is threaded end-to-end.

### Tests

- Added `tests/fleet/c1Authority.test.ts` (5 tests):
  invalid TankId never mutates Tank A; impulses carry the firing tank id;
  Solo station discrete Gunner actions accepted; per-client snapshots carry
  only the local tank acknowledgement (4-player `fullSquadron` room); player
  3 timeout clears only that player's tank input.
- Updated impulse call sites in `arcadeMovement`, `actions`, and
  `sharedPredictor` tests to the mandatory `tankId` contract.
- `tests/progression08/relicTriggers.test.ts`: the one direct weapon
  behavior fire now establishes `m.systems.activeTankId = 0` around the call
  (explicit legacy direct-fire seam; finally-restored).
- `tests/pickups/xpShardLifecycle.test.ts`: the reservation-cleanup
  assertion was scoped from "whole map is empty" to "each killed ninja
  released its reservation". This is an intentional supersession: a live
  horde legitimately holds reservations for other living melee monsters.
  The old assertion failed identically at the C0 baseline.

## Validation

- Focused: `tests/fleet/c1Authority.test.ts` — 5/5 PASS.
- Broader: `tests/fleet` (13 files, 70 tests), `tests/netcode`,
  `tests/lobby09`, `tests/progression08`, `tests/pickups`, `tests/weapons`
  — 59 files, 363 tests PASS.
- `npx tsc --noEmit` — PASS (exit 0).
- `npm run build` (client generators + vite + server esbuild) — PASS; no
  generated file changed.
- `npm test` — 213/219 files PASS, 1632/1639 tests PASS. The 6 failing
  files (7 tests) reproduce identically at the C0 baseline in an isolated
  worktree and are therefore pre-existing, not C1 regressions:
  - `tests/predictor.test.ts` (1),
  - `tests/predictorNetwork.test.ts` (1),
  - `tests/jumpDash.test.ts` (1),
  - `tests/baselineCharacterization.test.ts` (1),
  - `tests/demoRegression.test.ts` (1),
  - `tests/monsterpack10/importer.test.ts` (2, missing user-local ZIP).

## Files changed

Source: `src/client/app/gameClient.ts`, `networkStatePresenter.ts`,
`src/client/main.ts`, `src/server/room.ts`, `src/shared/damage/damageSystem.ts`,
`src/shared/effects/recoilEffect.ts`, `src/shared/effects/tankImpulseSystem.ts`,
`src/shared/enemies/enemyBehaviors.ts`, `src/shared/enemies/enemySystem.ts`,
`src/shared/fleet/combat.ts`, `src/shared/fleet/tankRuntime.ts`,
`src/shared/net/protocol.ts`, `src/shared/sim/opLog.ts`,
`src/shared/sim/systems/systemContext.ts`, `src/shared/weapons/weaponBehaviors.ts`,
`src/shared/weapons/weaponSystem.ts`.

Tests: `tests/fleet/c1Authority.test.ts` (new), `tests/fleet/compositions.test.ts`,
`tests/movement/arcadeMovement.test.ts`, `tests/netcode/actions.test.ts`,
`tests/netcode/sharedPredictor.test.ts`, `tests/pickups/xpShardLifecycle.test.ts`,
`tests/progression08/relicTriggers.test.ts`.

## Exit criteria

- [x] Fleet-critical `tanks[0]`/`state.tank` fallbacks removed or converted
      to explicit nullable lookups with dev assertions.
- [x] Invalid TankId rejects without mutating Tank A.
- [x] Tank impulses carry mandatory TankId; clients filter before prediction.
- [x] Acks and op-log entries are per client/tank; snapshots carry per-client
      `localAck`.
- [x] Solo stations accept discrete Gunner actions.
- [x] Focused + broader suites, typecheck, and build green (no new
      regressions; pre-existing baseline failures documented).
- [x] Local commit created; unmerged and unpushed.

## Next phase

C2 — True per-tank resolvers and explicit `WeaponFireContext`.
