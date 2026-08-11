# Correction C7 — Allied Cannon Impact, Damage, and Knockback

## Phase

C7 — Cannon-only friendly interaction with bounded damage and full knockback.

## Starting state

- **Branch:** `codex/ex-fleet-correction-long-horizon`
- **Previous commit:** C6 (`0cc4c61`).

## Scope

- Cannon shells collide with allied tank hurt volumes (swept, before
  ground/obstacle/enemy finalization); the owner gets launch grace.
- `friendlyCannon` damage source; allied damage = centralized equivalent
  self-splash × 0.5, then the target's defenses.
- Target Friendly Shield reduces friendly damage (50%/stack, 0 at 2 stacks),
  never knockback; the shooter's shield never protects the target.
- Full authored radial tank impulse via `TankImpulseSystem`; the owner is
  excluded from explosion impulse (its recoil is the only owner impulse).
- MG, Dash, ordinary contact, and landing never damage tanks.

## Work performed

- `src/shared/damage/damageTypes.ts`: `friendlyCannon` source;
  `isCannonSelfDamage` includes it (Friendly Shield reduces it via the
  per-tank cannon-self modifier).
- `src/shared/damage/damageSystem.ts`: `applyTank` rejects `mg`/`dash`
  sources outright (no allied or self tank damage from those weapons).
- `src/shared/projectiles/projectileSystem.ts`:
  - swept allied tank hurt-volume collision for cannon shells
    (`segmentVerticalCapsuleFirstToi`) before world/enemy resolution; the
    owner tank is skipped for launch grace;
  - `resolveCannonSelfSplashDamage(shell)` centralizes the 5 + 7×charge
    self-splash baseline;
  - blast resolves independently per allied tank: damage
    `equivalent × 0.5` via `applyTank(..., 'friendlyCannon', ..., ally.id)`;
  - full radial knockback through `TankImpulseSystem` with distance falloff,
    charge-scaled payload, vertical impulse, and the shared hard speed cap;
  - owner self-splash remains 100%; no explosion impulse is added to the
    owner.

## Tests

- New `tests/fleet/friendlyCannon.test.ts` (5 tests): direct allied blast
  deals half equivalent self-splash damage and knocks the ally; target
  Friendly Shield reduces damage (50%/stack, 0 at 2 stacks) but never
  knockback; the shooter's Friendly Shield never protects the target;
  multiple allies each resolve independently; MG and Dash never damage
  tanks.

## Validation

- Focused: `tests/fleet/friendlyCannon.test.ts` — 5/5 PASS.
- Broader: fleet/weapons/combat05/netcode/progression/pickups/movement/
  relics/horde — 93 files, 637 tests PASS (only the known intermittent
  `chargeScaling` flake).
- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS; no generated file changed.
- `npm test` — 218/225 files PASS, 1661/1669 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake; no
  new regressions).

## Files changed

- `src/shared/damage/damageTypes.ts`, `src/shared/damage/damageSystem.ts`,
  `src/shared/projectiles/projectileSystem.ts`.
- Tests: `tests/fleet/friendlyCannon.test.ts` (new).

## Exit criteria

- [x] Cannon shells collide with allied tanks (swept, earliest contact).
- [x] `friendlyCannon` damage = 0.5 × equivalent self-splash, then target
      defenses.
- [x] Target Friendly Shield reduces damage, never knockback; shooter shield
      has no effect on the target.
- [x] Full radial allied tank impulse with falloff/charge/vertical and the
      safety cap; owner excluded from explosion impulse.
- [x] MG/Dash/contact/landing never damage tanks.
- [x] Multiple allies resolve independently.
- [x] Focused + broader suites, typecheck, and build green (no new
      regressions; pre-existing baseline failures documented).
- [x] Local commit created; unmerged and unpushed.

## Next phase

C8 — Harden allied tank collision and fleet lifecycle.
