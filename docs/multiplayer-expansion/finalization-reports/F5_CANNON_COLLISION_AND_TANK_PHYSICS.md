# Finalization F5 — Cannon Collision and Allied Tank Physics Hardening

## Phase

F5 — Unified earliest-contact cannon collision and target-physics knockback.

## Starting state

- **Branch:** `codex/ex-fleet-correction-finalization-long-horizon`
- **Previous commit:** F4 (`42a9e6e`).

## Scope

- Cannon shells resolve world/ground and allied-tank collisions by earliest
  time of impact; world wins equal-time ties; allies behind walls are never
  hit.
- Owner launch grace: the owner is excluded only while the shell is inside
  its hurt volume; other allies are valid immediately.
- Allied knockback uses explicit target `tank.mass` /
  `tank.knockbackResistance` and the target's own horizontal speed cap.
- Friendly Shield copy updated (self + allied cannon blast damage; knockback
  never reduced).
- Allied separation uses full radii minus a tiny skin; deterministic swept
  high-speed crossing resolution; no persistent overlap, no NaN.

## Work performed

### Unified earliest contact

- `src/shared/projectiles/projectileSystem.ts`: the cannon collision path
  now compares `firstWorldProjectileImpactToi` (obstacles + terrain) with
  swept allied hurt-volume TOIs and picks the earliest; world wins an
  equal-time tie. The old unconditional allied sweep before world checks is
  gone.
- Owner launch grace implemented via `shellInsideOwnerVolume` (excluded only
  inside the owner hurt capsule).

### Target physics

- `tank.mass` and `tank.knockbackResistance` added to `TANK_STAT_IDS`,
  `GameConfig`, `BASE_CONFIG` (1 / 1), the tank content schema, and
  `content/tanks/default.json`; `legacyGameConfigFromContent` maps them.
- Allied impulse magnitude scales by `resistance ÷ mass`; `TankImpulseSystem`
  resolves the horizontal hard cap from the target tank's own rules
  (archetype-aware).

### Friendly Shield copy

- `content/relics/friendly_shield.json` and EN/KO localization now state
  self AND allied cannon blast damage reduction and explicitly note
  knockback is never reduced.

### Collision hardening

- `fleetSystem.separateTanks(dt)`: separation distance is
  `radiusA + radiusB - 0.05` (no 10% overlap); a swept high-speed crossing
  guard reconstructs previous positions from velocities and resolves the
  closest-approach overlap; inverse-mass split and tangential preservation
  retained.

## Tests

- New `tests/fleet/cannonCollisionPhysics.test.ts` (4 tests): ally behind a
  wall is never hit while an ally in front of a wall is; target mass halves
  knockback response; high-speed crossing resolves without NaN or persistent
  overlap; cannon-launched crossing near a wall stays finite and separated
  with no allied contact damage.
- Existing `friendlyCannon` and `alliedCollision` suites still pass.

## Validation

- Focused: `tests/fleet/cannonCollisionPhysics.test.ts` — 4/4 PASS.
- Broader: fleet/combat/movement/weapons/netcode/pickups/progression/relics/
  horde — 99 files, 666 tests PASS (only the known intermittent
  `chargeScaling` flake).
- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS; `src/generated/contentPack.generated.ts`
  regenerated with the tank physics fields and Friendly Shield copy.
- `npm test` — 224/231 files PASS, 1690/1698 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake; no
  new regressions).

## Files changed

- `src/shared/projectiles/projectileSystem.ts`,
  `src/shared/effects/tankImpulseSystem.ts`, `src/shared/fleet/fleetSystem.ts`,
  `src/shared/stats/statIds.ts`, `src/shared/config.ts`,
  `src/shared/content/schemas/tank.ts`, `src/shared/rules/contentConfig.ts`,
  `content/tanks/default.json`, `content/relics/friendly_shield.json`,
  `content/locales/en/relics.json`, `content/locales/ko/relics.json`,
  `src/generated/contentPack.generated.ts` (generated).
- Tests: `tests/fleet/cannonCollisionPhysics.test.ts` (new).

## Exit criteria

- [x] Unified earliest contact; world wins ties; no ally behind a wall.
- [x] Owner launch grace; other allies valid immediately.
- [x] Target mass/resistance/hard cap drive allied knockback.
- [x] Friendly Shield copy accurate (damage only, never knockback).
- [x] Full separation distance; swept high-speed crossing; no persistent
      overlap/NaN.
- [x] Typecheck/build green; no new regressions.

## Next phase

F6 — Compatibility removal and fleet UX finishing.
