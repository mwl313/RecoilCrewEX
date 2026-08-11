# Correction C3 — Migrate Progression Authority from Players to Tanks

## Phase

C3 — Tank-owned XP, level, queue, transaction, and build.

## Starting state

- **Branch:** `codex/ex-fleet-correction-long-horizon`
- **Previous commit:** C2 (`42fc19a`).

## Scope

- XP, level, pending queue, active level-up transaction, upgrade summary,
  and completed build live on `TankEntityState.progression`.
- `sourceTankId` determines progression ownership; `sourcePlayerId` is
  retained for statistics.
- Split Driver/Gunner share one tank build; one paired transaction; level
  increments once.
- Solo tanks get one combined offer.
- Server derives the progression owner from the authenticated client/tank;
  client-supplied player ids are never trusted.
- No authoritative XP/level/build remains on player state (player state is a
  documented mirror of the assigned tank).

## Work performed

### C3-A — Tank progression state and XP routing

- `src/shared/fleet/state.ts`: new `TankProgressionState`
  (`tankId`, level, XP fields, pendingLevelUps, levelUpOffersCompleted,
  activeLevelUp, upgradeSummary, upgradeHistory) plus `createTankProgression`;
  `TankEntityState.progression` added; `FleetPlayerMatchState.progression`
  re-documented as a compatibility mirror (never authoritative).
- `src/shared/progression/progressionTypes.ts`: `TankLevelUpTransaction`
  (solo combined offer or paired Driver/Gunner offers, per-station
  selections, bounded deadline).
- `src/shared/progression/teamExperienceSystem.ts`: authoritative
  `addTankXp(tankId, ...)`; `addPlayerXp` retained only as a legacy adapter
  that credits the player's assigned tank.
- `src/shared/progression/progressionSystem.ts`:
  - `addTankXp` / `grantTankXp` authoritative grants with tank-positioned
    `xpGained` events;
  - kill routing uses `sourceTankId` (with a documented player→tank adapter
    for legacy paths); leader/boss grants and shard bundles/spawns carry the
    tank id;
  - `mirrorTankProgressionToPlayers` keeps the legacy HUD mirror current.
- `src/shared/pickups/xpShardSystem.ts`: shard collection awards the shard's
  owner tank (`addTankXp`), falling back to the credited player's tank.

### C3-B — Tank level-up transactions

- `startTankLevelUp(entity, nowMs)` replaces `startPlayerUpgradeOffer`:
  - Solo: one combined 3-card offer;
  - Split: one Driver offer + one Gunner offer;
  - deterministic RNG streams keyed by `tankId:station`;
  - Reward Guard starts per tank; the tank level increments once.
- `submitTankSelection(tankId, station, offerId, cardIndex)`; the transaction
  resolves only when every required station has selected.
- `resolveTankLevelUp`:
  - applies both selected cards to the **tank resolver**
    (`TankRulesRuntime`) via `applyUpgradeCard`'s new `StatModifierSink`
    support, with `tankUpgrade:<tankId>:...` modifier ids/sources;
  - records the shared `upgradeSummary` and `upgradeHistory`;
  - applies max-integrity reward repair to the tank body and emits the
    tank-scoped `tankIntegrityGain` event;
  - clears the guard and advances the serialized flow.
- `checkTankSelectionTimeouts`: bounded deadline auto-picks each missing
  station deterministically; no transaction can remain unresolved.
- Legacy `submitPlayerSelection` / `submitSelection` route through tank
  transactions (documented adapters).
- `SystemContext.fleetSystem` (wired by `MatchRuntime`) gives progression
  access to per-tank rules.

### C3-C — Server/client authority and HUD

- `src/server/room.ts`: `selectUpgrade` now derives the authenticated
  client's tank/station and calls `submitTankProgressionSelection`; a
  client-supplied `playerId` is never trusted as the progression owner
  (legacy role fallback retained for old clients/tests).
- `src/client/presentation/hudViewModel.ts`: HUD reads the local player's
  assigned **tank** progression.
- `src/shared/sim/match.ts` / `matchRuntime.ts`: `submitTankProgressionSelection`.

## Tests

- New `tests/fleet/tankProgression.test.ts` (5 tests):
  Split Driver/Gunner kills feed the same shared tank XP; paired role
  transaction resolves once into one tank build; Tank B progression isolated
  from Tank A; disconnected-station selections auto-pick deterministically;
  player-statistics attribution survives while XP routes by tank.
- Rewritten player-owned assertions to tank-owned semantics (documented
  supersession): `tests/fleet/personalXp.test.ts`,
  `tests/fleet/liveUpgrades.test.ts`, `tests/progression08/teamExperience.test.ts`,
  `tests/progression08/upgradeSelection.test.ts`,
  `tests/progression08/integrityRewardRepair.test.ts`,
  `tests/progression08/progressionFlowQueue.test.ts`.
- Fixture updates for the new `TankEntityState.progression` field:
  `tests/horde/hudStage.test.ts`, `tests/interpolation.test.ts`.

## Validation

- Focused: `tests/fleet/tankProgression.test.ts` plus the six rewritten
  suites — 7 files, 34 tests PASS.
- Broader: `tests/fleet`, `tests/netcode`, `tests/lobby09`,
  `tests/progression08`, `tests/pickups` — 71 files, 412 tests PASS; with
  `tests/horde`, `tests/weapons`, `tests/combat05`, `tests/movement`,
  `tests/relics` — 100 files, 657 tests PASS (only the known intermittent
  `chargeScaling` flake).
- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS; no generated file changed.
- `npm test` — 214/221 files PASS, 1640/1648 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake; no
  new regressions).

## Files changed

- `src/shared/fleet/state.ts`, `src/shared/progression/progressionTypes.ts`,
  `src/shared/progression/teamExperienceSystem.ts`,
  `src/shared/progression/progressionSystem.ts`,
  `src/shared/progression/upgradeEffectApplier.ts`,
  `src/shared/pickups/xpShardSystem.ts`, `src/shared/sim/match.ts`,
  `src/shared/sim/matchRuntime.ts`, `src/shared/sim/systems/systemContext.ts`,
  `src/server/room.ts`, `src/client/presentation/hudViewModel.ts`.
- Tests: `tests/fleet/tankProgression.test.ts` (new) and the six rewritten
  suites plus two fixture updates.

## Exit criteria

- [x] `TankProgressionState` owns XP/level/queue/transaction/build.
- [x] Player state no longer owns authoritative progression (mirror only).
- [x] Split occupants always share XP/level/build; paired offers resolve once.
- [x] Tank B progression/build isolated from Tank A.
- [x] Disconnected stations auto-pick deterministically.
- [x] `sourcePlayerId` retained for statistics.
- [x] Server derives the progression owner from the authenticated client.
- [x] Focused + broader suites, typecheck, and build green (no new
      regressions; pre-existing baseline failures documented).
- [x] Local commit created; unmerged and unpushed.

## Notes

C3 was executed as three internal checkpoints (state+XP routing, level-up
transactions, server/client wiring), each typecheck-clean, and landed as one
coherent phase commit. Player mirrors are explicit compatibility adapters
with removal tracked for C9/UI finalization.

## Next phase

C4 — Tank identity colors and XP shard ownership lifecycle.
