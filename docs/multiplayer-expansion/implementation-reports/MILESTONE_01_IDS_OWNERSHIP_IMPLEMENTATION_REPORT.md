# Milestone 01 — Generic IDs and Ownership Implementation Report

## Target milestone

M01 — Generic IDs and generic ownership, still one tank.

## Starting state

- **Branch:** `codex/ex-fleet-expansion-long-horizon`
- **Starting SHA:** `484b0ec` (M00 commit)
- **Ending SHA:** see commit section below.

## Scope

**In scope:** stable `PlayerId`/`TankId`/`TankStation`/`PlayerAssignment`
primitives; tank IDs on inputs, actions, events, and projectiles; server-side
ownership validation; protocol version bump; focused tests for identity
stability, ownership validation, serialization compatibility, and gameplay
regression.

**Explicit non-scope:** multiple tanks, fleet state collections, per-tank
runtime objects, lobby changes, progression/relic ownership changes. M01 keeps
exactly one tank in production behavior.

## Current-code audit findings (M01 scope)

- `MatchState` held one `tank`/`turret`; `Room` held `driver`/`gunner` seats;
  `Client.role` was the only per-socket ownership record.
- Input messages (`t: 'input'`, `t: 'action'`) carried no tank identity;
  projectiles (`ShellState`) and events (`SimEvent`) carried no ownership.
- Stable player identities already existed in the Lobby V2 state
  (`room.players[].playerId`, `hostPlayerId`) but were not threaded into the
  match, events, or projectiles.
- `PROTOCOL_VERSION = 21`.

## Design decisions made

1. **Single ownership module.** New `src/shared/fleet/ownership.ts` defines
   `PlayerId`, `TankId`, `TankControlMode`, `TankStation`, `PlayerAssignment`,
   `MatchOwnership`, the compatibility tank id constant (`0`), role→station
   mapping, default single/split assignment factories, and
   `validateFleetAssignments` (duplicate player, duplicate station, solo extra
   occupant checks).
2. **Ownership is stamped where damage/actions originate.** `MatchRuntime`
   stores the authoritative `assignments` and a mutable `ownership` context
   (`tankId`, `driverPlayerId`, `gunnerPlayerId`). `setDriverInput`,
   `setGunnerInput`, and `applyGunnerAction` accept an owner player id so
   shells and shot events capture attribution at fire time — never inferred
   later from "who is sitting there now".
3. **Tank ID on the wire, validated server-side.** `DriverInputMessage`,
   `GunnerInputMessage`, and `GunnerActionMessage` gained an optional
   `tankId`. The server accepts an omitted id as the sender's owned
   compatibility tank (documented legacy path), rejects an explicit id that
   does not match the sender's assignment with `wrong_tank` before touching
   state, and rejects malformed ids outright.
4. **Protocol version bump 21 → 22** with a documented rationale in
   `src/shared/net/protocol.ts`. All protocol-version assertions were updated
   (four test files plus `scripts/verify-full-round.mjs`, which was stale at
   version 19).
5. **Prediction records keyed by tank.** `QueuedDriverInput` now carries
   `tankId` alongside `seq`; `pushInput`/`pushRelayInput` accept an explicit
   tank id so pending-input identity is never position- or role-implicit.

## Files changed

### New

- `src/shared/fleet/ownership.ts`
- `tests/fleet/ownership.test.ts`
- `tests/fleet/identityNetwork.test.ts`

### Modified

- `src/shared/types.ts` — `TankState.tankId`, `ShellState.ownerTankId`/
  `ownerPlayerId`, `SimEvent.tankId`/`playerId`, `ClientState.playerId`/
  `tankId`.
- `src/shared/net/protocol.ts` — protocol 22; tank ids on input/action
  messages; typed `playerId`/`tankId`/`assignment` on joined payloads.
- `src/shared/sim/systems/systemContext.ts` — per-match `ownership`;
  `pushEvent` stamps `tankId`.
- `src/shared/sim/matchRuntime.ts` — assignments/ownership, owner-aware input
  setters, `getTankId`/`getAssignments`/`assignmentForPlayer`, tank id on
  initial tank state, player id on jump/dash events.
- `src/shared/sim/match.ts` — facade pass-through for assignments/owner.
- `src/shared/projectiles/projectileSystem.ts` — ownership capture in shell
  spawn payload.
- `src/shared/weapons/weaponBehaviors.ts` — cannon shells and MG/cannon shot
  events carry owner tank/player.
- `src/server/room.ts` — `Client.playerId`/`tankId`; created/joined/rejoin
  payloads include tankId/assignment; `resolveRequestTankId` validation in
  `applyInput`/`applyGunnerAction`; assignments passed into every `Match`.
- `src/client/app/gameClient.ts`, `src/client/app/predictionController.ts`,
  `src/client/prediction/sharedTankPredictor.ts`, `src/client/main.ts` —
  client carries the server-assigned tank id and includes it in every
  input/action send; single-player inputs carry the `single` player id.
- Test assertion updates for protocol 22; `scripts/verify-full-round.mjs`.

## Schemas/protocol/content changes

- Protocol version: 21 → 22 (additive identity fields; no field
  reinterpretation).
- No content schema changes and no generated-content changes.

## Compatibility adapters introduced/removed

- Introduced (documented, temporary): optional `tankId` on input/action
  messages with server-side default to the sender's owned tank; removal
  milestone M05 (generic fleet lobby).
- Removed: none.

## Tests added

`tests/fleet/ownership.test.ts` (4):

- role→station and control-mode mapping;
- single/split compatibility assignment shapes + validation;
- duplicate player/station and solo-extra-occupant rejection;
- ownership identity stability across per-tank contexts.

`tests/fleet/identityNetwork.test.ts` (4):

- created/joined payloads carry `playerId`/`tankId`/`assignment`;
- match owns one stable tank and one assignment per player;
- wrong-tank input/action rejection + correct-tank acceptance + sequence
  protection;
- cannon shell and `shot` event carry owner tank/player captured at fire
  time.

## Commands run and exact results

```text
tsc --noEmit                       → PASS
vitest run tests/fleet             → 8/8 PASS
npm test                           → 200/206 files pass; 1568/1577 tests pass
                                     (same 9 pre-existing failures as M00;
                                      no new failures)
npm run build                      → PASS (client + server)
npm run test:netcode:e2e           → 4/5 PASS
```

The one netcode e2e failure (`reconnect seeds transport sequences and accepts
immediate Gunner input`) was re-run in an isolated clean-HEAD worktree with a
full install/build and fails identically there. It is a pre-existing
timing-sensitive browser-suite failure (the 90-second demo round completes
before the test's final assertion), not an M01 regression.

## Browser/manual qualification

- Playwright netcode e2e (gunner responsiveness, shared vehicle prediction)
  exercised the live browser input path with the new `tankId` field: 4/5 pass.
- Single Player and classic split-control behavior are covered by the
  passing unit/integration suites; no gameplay behavior changed.

## Performance/network evidence

- No entity-count or replication changes in M01; additive fields add a few
  bytes per input/action/shell/event. No benchmark regressions expected; M02+
  will re-measure as the fleet state lands.

## Known limitations

- `tankId` remains optional on the wire for legacy senders until M05.
- `ClientState.playerId`/`tankId` are typed but the client main path stores
  them in module state; a full client-state migration lands with M02/M05.
- The 9 M00 pre-existing test failures and the 1 pre-existing netcode e2e
  failure remain tracked (see state file).

## Exit-criteria checklist (M01)

- [x] `PlayerId`/`TankId`/station assignment primitives introduced.
- [x] Tank IDs on inputs, actions, events, and projectiles internally.
- [x] Server validates ownership (wrong-tank spoofing rejected; stale
  sequences rejected).
- [x] Protocol bump versioned and documented (21 → 22).
- [x] Identity stability, ownership validation, serialization compatibility,
  and gameplay regression tests added and passing.
- [x] Classic one-tank Multiplayer unchanged (netcode e2e 4/5; the failing
  spec is proven pre-existing).
- [x] Single Player unchanged (matching unit/integration coverage; only
  additive identity plumbing).
- [x] State file updated; report written; local commit created.

## Next milestone entry conditions

M02 — Fleet state model with one compatibility tank. Entry condition: M01
commit exists on `codex/ex-fleet-expansion-long-horizon`; working tree
intentional.

## Commit

Milestone commit created locally on `codex/ex-fleet-expansion-long-horizon`;
see `git log -1` for the ending SHA. Branch left unmerged and unpushed.
