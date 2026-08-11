# Correction C8 — Allied Collision Hardening and Fleet Lifecycle

## Phase

C8 — Stable multi-tank physics and complete disabled/repair/defeat state.

## Starting state

- **Branch:** `codex/ex-fleet-correction-long-horizon`
- **Previous commit:** C7 (`6af526e`).

## Scope

- Per-tank footprint radius and inverse mass in the allied separator.
- Correct closing-velocity sign (inward normal removal only).
- Exact-overlap deterministic fallback normal.
- 3 iterative pair passes with world/boundary/ground re-resolution.
- No allied contact damage.
- Disabled/repair/defeat lifecycle: one disabled continues, bounded repair
  restores it, all disabled triggers fleet defeat.

## Work performed

- `src/shared/fleet/fleetSystem.ts`:
  - `separateTanks()` rewritten: per-tank collision radius from the tank
    config footprint (archetype-aware) and inverse mass from resolved
    `tank.maxIntegrity`; deterministic fallback normal for exact overlap
    (stable TankId-derived angle); three passes;
  - closing-velocity correction now removes only the inward normal component
    (the audit's reversed-sign defect is fixed);
  - `resolveWorld()` re-anchors each separated tank to terrain, arena
    bounds, and static obstacles.
- `src/shared/fleet/tankRuntime.ts`:
  - disabled/repair lifecycle: `disabled = true` and `repairRemaining`
    mirror the death timer; production matches now run the bounded repair
    respawn when the match continues after the defeat hook (all-disabled
    still ends the match); respawn clears disabled/repairRemaining.

## Tests

- New `tests/fleet/alliedCollision.test.ts` (5 tests): four-tank pile
  separates without overlap or contact damage; exact overlap resolves
  deterministically; closing-velocity sign removes only inward normal
  components; cannon-launched tanks separate without damage; fleet
  lifecycle (one disabled continues and repairs, all disabled defeats).

## Validation

- Focused: `tests/fleet/alliedCollision.test.ts` — 5/5 PASS.
- Broader: fleet/movement/netcode/weapons/combat05/progression08/horde —
  89 files, 609 tests PASS (only the known intermittent `chargeScaling`
  flake).
- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS; no generated file changed.
- `npm test` — 219/226 files PASS, 1666/1674 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake; no
  new regressions).

## Files changed

- `src/shared/fleet/fleetSystem.ts`, `src/shared/fleet/tankRuntime.ts`.
- Tests: `tests/fleet/alliedCollision.test.ts` (new).

## Exit criteria

- [x] Per-tank footprint/mass; exact-overlap fallback; correct closing
      velocity; iterative passes; world/boundary re-resolution.
- [x] No contact damage.
- [x] One disabled tank continues; bounded repair restores it; all disabled
      triggers fleet defeat.
- [x] Focused + broader suites, typecheck, and build green (no new
      regressions; pre-existing baseline failures documented).
- [x] Local commit created; unmerged and unpushed.

## Next phase

C9 — Live rewards, per-client horde relevance, and archetype completion.
