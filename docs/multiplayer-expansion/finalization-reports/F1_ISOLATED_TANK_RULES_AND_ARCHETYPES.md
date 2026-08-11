# Finalization F1 — Truly Isolated Tank Rules and Archetype Resolution

## Phase

F1 — Remove the shared-resolver composition bridge and make tank stat
resolution fully tank-owned.

## Starting state

- **Branch:** `codex/ex-fleet-correction-finalization-long-horizon`
- **Previous commit:** F0 (`313371b`).

## Scope

- `TankRulesRuntime.resolve()` resolves directly from the tank resolver
  (no `resolveWithBase(matchRules.resolver.resolve(...))` bridge).
- Global/tank stat-domain audit: tank-local modifiers (archetype, upgrades,
  relics, temporaries) install on the tank resolver only.
- Remove the duplicate archetype damage factor in `modifyEnemyDamage`.
- Per-tank rig/loadout resolution from the archetype's declared
  tank/loadout definition ids.
- Independent per-tank rules/movement revisions.

## Work performed

### Direct tank resolution

- `src/shared/fleet/tankRules.ts`:
  - `resolve(statId)` now returns `this.resolver.resolve(statId)` directly;
  - `selectedTankDefinition` / `selectedLoadoutDefinition` getters resolve
    through `MatchRules.tankById` / `loadoutById`;
  - `rig` resolves from the selected tank definition;
  - `loadoutDefinition` exposes the selected loadout for runtime wiring.
- `src/shared/rules/matchRules.ts`: per-id `tankById` / `loadoutById` maps
  populated from the content pack (and legacy single-entry fallback);
  `createTankResolver()` remains the base/difficulty seed.
- `src/shared/stats/statResolver.ts`: removed the now-unused
  `resolveWithBase()` (the composition bridge is gone).
- `src/shared/fleet/tankRuntime.ts`:
  - `LoadoutRuntime` built from the selected loadout definition;
  - turret aim limits read the selected loadout;
  - per-tank timed modifiers are ticked every step
    (`rules.updateTimedModifiers(dt)`), so timed relic/upgrade effects expire
    on the tank resolver without touching the match resolver.

### Stat-domain audit (F1 classification)

- **Global match domain:** stage/horde/enemy/score rules and match-level
  item/status pickups stay on the match resolver (documented).
- **Tank domain:** archetype modifiers, tank upgrades (C3), tank relics
  (C6-A), and temporary tank modifiers now resolve from the tank resolver
  only.
- **Legacy adapter:** classic single-player team relic stacks seed the
  primary tank's relic inventory via the explicitly named
  `mirrorTeamRelicStacksToPrimaryTank()` (single-tank only, removed with the
  team mirror in F6). The legacy team projector no longer affects tank stats.

### Duplicate archetype damage removed

- `ProgressionSystem.modifyEnemyDamage()` no longer multiplies
  `archetypeFactorFor()`; weapon damage already resolves through the firing
  tank's rules (factor applied exactly once). Only relic/conditional
  multipliers remain there.

## Tests

- New `tests/fleet/tankRulesIsolation.test.ts` (5 tests): Tank A upgrade
  isolation + revision isolation; Tank B relic isolation + revision
  isolation; Scout/Siege archetype factor exactly once (resolver and
  `modifyEnemyDamage`); selected tank/loadout/rig resolution; existing
  Single Player and one-Split behavior through the tank resolver.
- Migrated legacy assertions to tank resolver semantics
  (`relicTriggers`, `relicEffectMatrix`, `machineGunFinalPass`) — relic
  stack seeding now requires `projectionRefresh()` before firing, matching
  the authoritative tank-owned model.

## Validation

- Focused: `tests/fleet/tankRulesIsolation.test.ts` — 5/5 PASS.
- Broader: fleet/progression08/weapons/combat05/movement/netcode/pickups/
  relics/horde — 95 files, 648 tests PASS.
- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS; no generated file changed.
- `npm test` — 221/227 files PASS, 1673/1680 tests PASS (documented
  pre-existing baseline failures only; no new regressions).

## Files changed

- `src/shared/fleet/tankRules.ts`, `src/shared/fleet/tankRuntime.ts`,
  `src/shared/rules/matchRules.ts`, `src/shared/stats/statResolver.ts`,
  `src/shared/progression/progressionSystem.ts`.
- Tests: `tests/fleet/tankRulesIsolation.test.ts` (new),
  `tests/progression08/relicTriggers.test.ts`,
  `tests/progression08/relicEffectMatrix.test.ts`,
  `tests/weapons/machineGunFinalPass.test.ts`.

## Exit criteria

- [x] No tank stat depends on a shared already-resolved tank/weapon value.
- [x] Tank A upgrade/relic isolation with independent revisions.
- [x] Scout/Siege factor applies exactly once.
- [x] Per-tank rig/loadout resolution through archetype bindings (content
      truthfully reuses one rig today).
- [x] Existing Single Player and one-Split behavior preserved.
- [x] Typecheck/build green; no new regressions.

## Next phase

F2 — Tank-local relic runtime and trigger routing.
