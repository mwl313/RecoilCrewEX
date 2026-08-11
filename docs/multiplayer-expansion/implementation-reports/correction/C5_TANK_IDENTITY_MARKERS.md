# Correction C5 — Multiplayer Overhead Triangular Tank Markers

## Phase

C5 — Camera-facing identity triangle above every multiplayer tank.

## Starting state

- **Branch:** `codex/ex-fleet-correction-long-horizon`
- **Previous commit:** C4 (`8764ff1`).

## Scope

- One downward camera-facing triangle per active tank, exact identity color.
- Shared texture/material per color; dark outline; screen-stable size;
  visible through world geometry; distance fade; reduced opacity when
  disabled/dead.
- Local markers follow the predicted/rendered pose (~20 px); remote markers
  follow interpolated `FleetTankView` (~26 px).
- No markers in Single Player; clean rematch/reconnect/rig-swap disposal.
- Unit tests around marker plan/palette + browser coverage for 2 and 4 tanks.

## Work performed

- New `src/client/presentation/tankIdentityMarker.ts`:
  - downward triangle geometry (no canvas/DOM — headless-testable);
  - shared per-identity-color `MeshBasicMaterial` palettes (fill + dark
    outline), `depthTest: false` so markers read through geometry;
  - `updateScreen()`: camera-facing (`lookAt`), screen-stable world scale
    from desired px and camera FOV, distance fade (95→150), reduced opacity
    (0.45) for dead/disabled tanks.
- New `src/client/presentation/tankIdentityMarkerRegistry.ts`:
  - one marker per `TankId`; `sync(specs, camera)` creates/updates/disposes;
  - `plan()` returns the tank→color plan (unit-test seam); shared palettes
    are reused across markers; `reset()`/`dispose()` for rematch/reconnect.
- `src/client/app/gameClient.ts`:
  - marker registry owned per client scene;
  - `syncTankIdentityMarkers()` runs every frame: local marker from the
    predicted pose, remote markers from `frame.fleetTanks`; skipped entirely
    in Single Player and when only one tank exists;
  - `resetState()`/`destroy()` clear markers;
  - `markerDiagnostics()` exposed for e2e.
- `src/client/main.ts`: `__recoil.markers()` automation hook.

## Tests

- New `tests/fleet/tankIdentityMarker.test.ts` (4 tests): slot-order palette
  plan; one marker per active tank with pose updates and disposal; shared
  per-color materials and screen-stable scale; reset disposes every marker
  without scene leaks.
- New `e2e/fleet-identity-markers.spec.ts` (2 tests):
  - two solo tanks → 2 markers (fleet-blue + fleet-violet) on both clients;
  - FULL SQUADRON 4 solo tanks → 4 markers with all palette colors.

## Validation

- Focused: `tests/fleet/tankIdentityMarker.test.ts` — 4/4 PASS.
- Broader: `tests/fleet`, `tests/presentation`, `tests/netcode` — 34 files,
  210 tests PASS.
- Browser: `e2e/fleet-identity-markers.spec.ts` — 2/2 PASS (Playwright,
  headless Chrome; rebuilt client bundle first).
- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS; no generated file changed.
- `npm test` — 216/223 files PASS, 1650/1658 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake; no
  new regressions).

## Files changed

- New: `src/client/presentation/tankIdentityMarker.ts`,
  `src/client/presentation/tankIdentityMarkerRegistry.ts`,
  `tests/fleet/tankIdentityMarker.test.ts`,
  `e2e/fleet-identity-markers.spec.ts`.
- Source: `src/client/app/gameClient.ts`, `src/client/main.ts`.

## Exit criteria

- [x] One identity-colored downward triangle per active multiplayer tank.
- [x] Shared per-color materials/textures; dark outline; screen-stable size.
- [x] Visible through geometry; distance fade; reduced disabled opacity.
- [x] Local predicted + remote interpolated pose sources.
- [x] No Single Player markers; clean rematch/reconnect/rig-swap disposal.
- [x] Unit tests (plan/palette) and browser tests (2 and 4 tanks).
- [x] Focused + broader suites, typecheck, and build green (no new
      regressions; pre-existing baseline failures documented).
- [x] Local commit created; unmerged and unpushed.

## Next phase

C6 — Complete tank-local relic projection and triggers.
