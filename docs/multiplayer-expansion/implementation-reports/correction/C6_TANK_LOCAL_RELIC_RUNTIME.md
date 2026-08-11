# Correction C6 — Tank-Local Relic Projection and Triggers

## Phase

C6 — Make relic state and effects truly tank-local.

## Starting state

- **Branch:** `codex/ex-fleet-correction-long-horizon`
- **Previous commit:** C5 (`a7a30bb`).

## Scope

- Each tank's relic stacks project into that tank's resolver only.
- Relic damage modifiers resolve per source/target tank.
- Trigger dispatch carries explicit tank context; Tank A never receives
  Tank B's relic triggers.
- Heal/revive/cooldown/twin-shell effects target the owning tank.
- Non-stackable eligibility stays per tank (M09 inventory semantics).

## Work performed

### C6-A — Per-tank projection and damage modifiers

- `RelicStatProjector` now targets a modifier sink
  (`MatchRules` or `TankRulesRuntime`); `reproject()` reads any
  `{ relicStacks }` source.
- `ProgressionSystem` keeps one relic projector per tank (`tankProjectors`),
  bound to the tank resolver; `projectionRefresh()` reprojects every tank's
  `entity.relics.stacks` into its own resolver (team mirror kept for legacy).
- `modifyEnemyDamage(..., tankId)` / `modifyTankDamage(amount, source,
  targetTankId)` resolve the owning/target tank's relic damage modifiers
  (incoming/outgoing/conditional) and per-tank body/rules for airborne,
  last-resort, momentum, and iron-will conditions.
- `damageSystem.applyTank` passes the explicit target tank id.

### C6-B — Per-tank triggers and targeted effects

- `RelicTriggerEvent` carries optional `tankId`; `dispatchTrigger` dispatches
  per tank from each tank's relic stacks (legacy team mirror only when no
  tank stacks exist, preserving classic single-player tests).
- Entry points pass tank context: `notifyCannonFired(tankId)`,
  `notifyCannonHit(enemyId, tankId)`, `notifyDashHit(enemyId, tankId)`,
  `notifyLanded(event, tankId)`, `notifyAirborneTick(dt, grounded, tankId)`,
  `notifyWipeout(tankId)`, and kill dispatch carries `sourceTankId`.
- Effect handlers migrated to resolve the event tank: cannon-kill heal,
  wave-clear heal, revive (PHOENIX CORE, per-tank once key), cannon-hit
  cooldown reduction, dash-hit cooldown reduction, air cooldown recovery,
  and MG buff on cannon fire (modifier lands on the firing tank's resolver).
  Tank-scoped integrity gain emits the `tankIntegrityGain` event with the
  tank id.
- TWIN SHELL stacks resolve per tank with a documented legacy team-mirror
  fallback for classic tests.

## Tests

- `tests/fleet/tankRelicsIsolation.test.ts` (6 tests): Tank A relic stacks
  never modify Tank B or the match resolver; relic damage modifiers apply
  only to the owning tank; damage to Tank A uses Tank A target modifiers;
  cannon kill heal repairs only the owning tank; revive/cooldown target the
  owning tank; twin shell stacks are tank-scoped.

## Validation

- Focused: `tests/fleet/tankRelicsIsolation.test.ts` — 6/6 PASS.
- Broader: fleet/progression08/relics/pickups/weapons/combat05/netcode —
  74 files, 476 tests PASS.
- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS; no generated file changed.
- `npm test` — 218/224 files PASS, 1657/1664 tests PASS (documented
  pre-existing baseline failures; the known `chargeScaling` flake passed
  this run; no new regressions).

## Files changed

- `src/shared/progression/relicStatProjector.ts`, `progressionSystem.ts`,
  `relicEffectRegistry.ts`, `src/shared/damage/damageSystem.ts`,
  `src/shared/combat/tankContactCombat.ts`,
  `src/shared/fleet/tankRuntime.ts`, `src/shared/projectiles/projectileSystem.ts`,
  `src/shared/weapons/weaponSystem.ts`.
- Tests: `tests/fleet/tankRelicsIsolation.test.ts` (new).

## Exit criteria

- [x] Tank A relic never modifies Tank B (resolver + damage hooks).
- [x] Non-stackable eligibility remains per tank.
- [x] Revive/repair/cooldown/twin-shell target the correct tank.
- [x] Trigger dispatch and entry points carry explicit tank context.
- [x] Focused + broader suites, typecheck, and build green (no new
      regressions; pre-existing baseline failures documented).
- [x] Local commit created; unmerged and unpushed.

## Notes

Capability grants and a few presentation-side relic hooks remain match-level
until C9 (documented); the authoritative stat projection, damage modifiers,
trigger routing, and the tank-targeted effect handlers from the C6 test list
are complete. C6 landed as two substeps: C6-A (`facc749`) and C6-B.

## Next phase

C7 — Allied cannon impact, damage, and knockback.
