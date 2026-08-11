# Correction C2 — True Per-Tank Rules and Explicit Weapon Context

## Phase

C2 — Implement true per-tank rules and explicit weapon context.

## Starting state

- **Branch:** `codex/ex-fleet-correction-long-horizon`
- **Previous commit:** C1 (`1aa04d8`).

## Scope

- Every `TankRuntime` owns a genuinely independent `StatResolver`.
- Tank-local modifier APIs with namespaced sources; no cross-tank leakage.
- Explicit `WeaponFireContext` used by every weapon path (muzzle, ray, shell,
  flash, cooldown, charge, recoil, action sequence, attribution, ownership).
- Wall crash damages only the crashing tank.
- Owner self-splash targets the shell owner tank.
- Tower projectiles remain alive until impact or lifetime expiry.

## Work performed

### True per-tank resolver

- `src/shared/rules/matchRules.ts`: stores the flat base block and the
  difficulty modifiers; new `createTankResolver()` returns an independent
  `StatResolver` seeded with the same base and difficulty overrides.
- `src/shared/fleet/tankRules.ts` rewritten:
  - `TankRulesRuntime.resolver` is a real per-tank `StatResolver` (never the
    match resolver);
  - archetype modifiers are installed as tank-local modifiers with source
    `archetype:<tankId>:<archetypeId>` and per-stat ids;
  - `weapon.cannonCooldown` archetype factors mirror onto
    `match.cannonCooldown` so the per-tank cooldown composes with difficulty
    overrides (the authored cooldown stat is used for modifiers while the
    authoritative value stays match-scoped);
  - `addModifier` / `removeModifier` / `removeModifiersBySource(Prefix)` /
    `clearModifiers` / `updateTimedModifiers` / `modifierSources` for later
    phases (C3/C6);
  - per-tank `rulesRevision` / `movementRulesRevision`;
  - `movementBlock()` clones the match block before applying per-tank
    resolved values (the frozen match block is never mutated);
  - per-tank `config` projection for weapon fallbacks;
  - `resolve()` composes the current match resolver value with tank-local
    modifiers via new `StatResolver.resolveWithBase()` — documented
    compatibility bridge so still-match-scoped difficulty/upgrade/relic
    modifiers keep affecting single-tank behavior until C3/C6 install them
    tank-locally. No modifier state is shared.

### Explicit weapon firing context

- New `src/shared/weapons/weaponFireContext.ts`:
  `WeaponFireContext { tankId, entity, rules, loadout, ownership, actionSeq }`
  (design §8.1).
- `WeaponFireRequest.context` is now required.
- `src/shared/weapons/weaponSystem.ts`:
  - takes the `TankRulesRuntime`;
  - builds the fire context from the owning entity/tank rules/ownership on
    every fire (primary, burst, secondary);
  - MG cadence resolves from the tank rules;
  - cannon cooldown resolves from the tank rules
    (`match.cannonCooldown` + archetype factor).
- `src/shared/weapons/weaponBehaviors.ts`:
  - `muzzleWorld(ctx, context)` computes the mount pose from the firing
    entity's body/turret and the tank's rig — never Tank A;
  - MG ray origin, range, and damage come from the firing context;
  - cannon flash writes the firing tank's turret;
  - recoil carries `context.tankId`;
  - shell spawn carries `ownerTankId` / `ownerPlayerId` from the context;
  - `shot` events carry the explicit tank id and gunner player id;
  - attribution built from the context (`weaponAttributionFor`).
- `src/shared/weapons/cannonShotProfile.ts`:
  `resolveCannonShotProfileFor(resolver, weapon, chargeRatio)`; the legacy
  ctx wrapper is retained for existing single-tank tests.
- `src/shared/weapons/machineGunStats.ts`: cadence resolver surface is
  structural (`getBase`/`resolve`), satisfied by both `StatResolver` and
  `TankRulesRuntime`.
- `src/shared/fleet/attribution.ts`: `weaponAttributionFor(context, ...)`.

### Tank-scoped effects

- `src/shared/fleet/tankRuntime.ts`: the wall-crash path now passes
  `this.tankId` to `damage.applyTank`; `WeaponSystem` receives the tank
  rules.
- `src/shared/projectiles/projectileSystem.ts`:
  - tower shells are kept until they hit a tank, hit ground/obstacles, or
    their lifetime expires (previously dropped after one update);
  - cannon self-splash resolves to the shell owner tank
    (`ownerTankId`); legacy shells without an owner keep the documented
    single-tank projection;
  - `playerCannonImpact` events carry the shell owner tank id.

## Tests

- New `tests/fleet/c2WeaponContext.test.ts` (4 tests):
  Tank B MG begins at Tank B and recoils only Tank B; Tank B cannon shell
  begins at Tank B with owner Tank B; tank-local resolver modifiers never
  leak to Tank A or the match; tower projectiles remain alive until impact
  or lifetime expiry.
- `tests/fleet/runtime.test.ts`: the M03 assertion that the per-tank
  resolver IS the match resolver is superseded by the C2 contract
  (independent resolver, same resolved values for an unmodified tank).
- `tests/progression08/relicTriggers.test.ts`: the direct weapon-fire seam
  now builds and passes an explicit `WeaponFireContext`.

## Validation

- Focused: `tests/fleet/c2WeaponContext.test.ts` — 4/4 PASS.
- Broader: `tests/fleet`, `tests/weapons`, `tests/combat05`, `tests/movement`,
  `tests/netcode`, `tests/progression08`, `tests/pickups`, `tests/relics`,
  `tests/horde` — 88 files, 611 tests PASS.
- `npx tsc --noEmit` — PASS.
- `npm run build` (client generators + vite + server esbuild) — PASS; no
  generated file changed.
- `npm test` — 214/220 files PASS, 1636/1643 tests PASS. Remaining failures
  are the documented pre-existing set (6 files / 7 tests) plus the known
  intermittent `chargeScaling` Double Barrel flake, which was verified to
  fail 3/5 runs at the C1 commit in an isolated worktree (pre-existing, not
  introduced by C2).

## Files changed

- `src/shared/rules/matchRules.ts`, `src/shared/fleet/tankRules.ts`,
  `src/shared/fleet/tankRuntime.ts`, `src/shared/fleet/attribution.ts`,
  `src/shared/stats/statResolver.ts`, `src/shared/projectiles/projectileSystem.ts`,
  `src/shared/weapons/weaponFireContext.ts` (new), `weaponBehaviorRegistry.ts`,
  `weaponBehaviors.ts`, `weaponSystem.ts`, `cannonShotProfile.ts`,
  `machineGunStats.ts`.
- Tests: `tests/fleet/c2WeaponContext.test.ts` (new),
  `tests/fleet/runtime.test.ts`, `tests/progression08/relicTriggers.test.ts`.

## Exit criteria

- [x] Every tank owns an isolated `StatResolver`.
- [x] Tank-local modifiers use namespaced sources and never leak.
- [x] `WeaponFireContext` drives muzzle/ray/shell/flash/cooldown/charge/
      recoil/action-sequence/ownership/attribution.
- [x] Tank B fires from Tank B; Tank A is unaffected.
- [x] Wall crash targets the crashing tank.
- [x] Owner self-splash uses the shell owner tank.
- [x] Tower projectiles remain until impact/life.
- [x] Focused + broader suites, typecheck, and build green (no new
      regressions; pre-existing baseline failures documented).
- [x] Local commit created; unmerged and unpushed.

## Next phase

C3 — Migrate progression authority from players to tanks.
