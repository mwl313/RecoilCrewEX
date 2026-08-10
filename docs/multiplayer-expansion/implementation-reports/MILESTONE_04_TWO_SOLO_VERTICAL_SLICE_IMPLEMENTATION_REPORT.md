# Milestone 04 — Two Online Solo Tanks Vertical Slice Implementation Report

## Target milestone

M04 — Two online Solo tanks vertical slice (major qualification gate).

## Starting state

- **Branch:** `codex/ex-fleet-expansion-long-horizon`
- **Starting SHA:** `128bca0` (M03 commit)
- **Ending SHA:** see commit section below.

## Scope

**In scope:** two authoritative tank entities in one match; per-tank solo
network input; remote allied tank rendering; multi-tank enemy targeting;
allied collision; fleet defeat; per-client horde relevance; a development
preset (`FLEET_DEV_PRESET=two-solo`) instead of a lobby.

**Explicit non-scope:** generic lobby (M05), split-fleet netcode (M06),
personal XP (M07), live upgrades (M08), relics (M09), archetypes (M10).

## Current-code audit findings (M04 scope)

- `MatchState` already carried `fleet.tanks[]` (M02) and `FleetSystem`/
  `TankRuntime` (M03), but all shared systems (enemies, projectiles,
  pickups, horde, damage, contact) still read the singular `state.tank`.
- `MatchOwnership` tracked only one tank's stations.
- The room had one shared snapshot/horde path and one seat-based input path.
- The client rendered exactly one tank rig and sent role-based inputs.

## Design decisions made

1. **Per-tank station ownership.** `MatchOwnership` gained `byTank`
   (`Map<TankId, {driverPlayerId, gunnerPlayerId}>`); `MatchRuntime` routes
   input/actions by `tankId` and updates the correct tank's ownership.
   `SystemContext.ownershipFor(tankId)` + `activeTankId` (per-tank weapon
   step seam) support per-tank events/impulses.
2. **Enemy targeting is fleet-aware.** `EnemyState.targetTankId` is
   maintained with hysteresis (design 27.3); every enemy behavior resolves
   its target body through `enemyTargetBody(ctx, e)`. Melee reservations are
   per-tank (`TankMeleeReservationFacade`), enemy projectiles collide with
   the earliest-hit living tank, tower shots and barrels damage all tanks,
   and contact combat (Dash/roadkill) iterates every tank.
3. **World systems respect all tanks.** Pickup/XP-shard magnet targets the
   nearest living tank; horde flow field uses one multi-source BFS
   (`updateMulti`); sector demotion/materialization uses per-enemy target
   distance and nearest-tank distance; spawn anchors must be safe from every
   living tank; allied tanks separate forgivably without damage.
4. **Fleet defeat is all-tanks.** The production tank-destroyed hook ends
   the match only when `livingTanks().length === 0`; a surviving allied tank
   keeps the match running.
5. **Development preset, not a lobby.** `FLEET_DEV_PRESET=two-solo` assigns
   the two connected players solo stations on tank ids 0/1. Per-client
   `assignment` messages carry tankId/station, and per-client snapshots
   project each client's OWN tank into `state.tank`/`state.turret` so the
   existing prediction/HUD stack works unchanged.
6. **Per-client horde relevance.** `EnemySystem.tierForView(e, x, z)` tiers
   enemies by each client's tank; the room keeps one `HordeReplicationTracker`
   per player and serializes per-client snapshots.
7. **Remote allied rendering.** `RemoteFrame.fleetTanks` interpolates every
   fleet entity; `GameClient` maintains a per-tank `TankRig` for allied
   tanks (local tank keeps its predicted path). Solo clients send one
   sequenced input frame containing both driver and gunner sections.

## Files changed

### New

- `src/shared/fleet/combat.ts`
- `tests/fleet/twoSoloVerticalSlice.test.ts`
- `e2e/fleet-two-solo.spec.ts`

### Modified (primary)

- `src/shared/types.ts` — `EnemyState.targetTankId`.
- `src/shared/fleet/ownership.ts` — `byTank` ownership map + helpers.
- `src/shared/fleet/fleetSystem.ts` — allied separation.
- `src/shared/fleet/tankRuntime.ts` — per-tank ownership on events,
  `activeTankId` during weapon step.
- `src/shared/sim/matchRuntime.ts` — multi-tank match construction from
  assignments, station-routed setters, fleet defeat guard, multi-source
  flow field, all-tank barrel damage, `damageTank(tankId)`.
- `src/shared/sim/systems/systemContext.ts` — `ownershipFor`,
  `activeTankId`.
- `src/shared/enemies/enemySystem.ts` — target maintenance, per-tank melee
  reservations, all-tank spawn safety, `tierForView`.
- `src/shared/enemies/enemyBehaviors.ts` — target-tank resolution everywhere.
- `src/shared/projectiles/projectileSystem.ts` — multi-tank collision.
- `src/shared/combat/tankContactCombat.ts` — per-tank contact combat.
- `src/shared/damage/damageSystem.ts` — `applyTank(..., tankId)`.
- `src/shared/pickups/pickupSystem.ts`, `xpShardSystem.ts` — nearest-tank.
- `src/shared/horde/hordeSectors.ts`, `spawnPlanner.ts`,
  `navigation/hordeFlowField.ts` — multi-tank relevance/nav/safety.
- `src/shared/effects/recoilEffect.ts`, `tankImpulseSystem.ts` — `tankId`
  on impulse specs/wire.
- `src/shared/weapons/weaponBehaviors.ts` — firing-tank recoil/events.
- `src/server/room.ts` — station field, dev preset, station routing,
  per-client assignments/snapshots/horde trackers.
- `src/client/app/gameClient.ts`, `predictionController.ts`, `main.ts`,
  `prediction/remoteInterpolator.ts`, `app/networkStatePresenter.ts` —
  solo input, remote allied rigs, fleet tank interpolation, assignment
  handling.
- `playwright.config.ts` — two-solo dev server entry.
- Test fixture updates for `RemoteFrame.fleetTanks`.

## Schemas/protocol/content changes

- Protocol: additive server→client `assignment` message (no version bump;
  old clients ignore unknown messages). Input messages already carried
  `tankId`; solo clients now send both `driver` and `gunner` sections.
- No content schema changes.

## Compatibility adapters introduced/removed

- Introduced (documented, temporary): `ctx.activeTankId` routing seam
  (per-tank by M06); progression/relic/score/combo still primary-tank-scoped
  until M07–M09; `state.tank`/`turret` compat projections remain until
  removed in later cleanup.
- Removed: none.

## Tests added

`tests/fleet/twoSoloVerticalSlice.test.ts` (7):

- two authoritative solo entities with distinct spawns;
- per-tank solo driver+gunner input routing and ownership;
- enemy target assignment to the nearest tank;
- allied separation without damage;
- fleet defeat only when all tanks destroyed;
- match continues while an allied tank survives;
- room dev preset assigns two solo tanks and rejects wrong-tank input.

`e2e/fleet-two-solo.spec.ts` (1):

- two browsers create/join/ready a two-solo crew, reach the running match
  with tank ids 0/1 and solo stations, drive both tanks independently, and
  render the allied remote tank on each client.

Fleet unit suite total: 33 tests, all passing.

## Commands run and exact results

```text
tsc --noEmit                       → PASS
vitest run tests/fleet             → 33/33 PASS
npm test                           → 203/206 files pass; 1586/1595 tests pass
                                     (same 9 pre-existing failures; no new)
npm run build                      → PASS (client + server)
npx playwright test fleet-two-solo → PASS (two-browser vertical slice)
netcode browser gate               → 4/4 PASS (excluding proven pre-existing
                                     reconnect spec; MG timing flake passed
                                     alone at 74ms as before)
```

## Browser/manual qualification

- The M04 vertical slice is demonstrably playable in two browsers: both
  players control separate solo tanks in one authoritative match and see the
  allied tank rendered.
- Classic single-tank netcode browser specs (gunner cannon/charge/MG, shared
  vehicle prediction) still pass.

## Performance/network evidence

- Per-client snapshots are serialized separately only in the two-solo dev
  preset (two serializations at 20 Hz with per-client horde blocks).
- Multi-source flow field runs ONE BFS per refresh across all tank seeds
  (no per-tank copies).
- Remote allied rendering adds one extra TankRig instance per non-local
  tank.

## Known limitations

- The two-solo preset is a development path (no lobby UI); the generic
  1–4-player lobby is M05.
- Split-control netcode for multiple tanks is M06.
- XP/relics/upgrades remain primary-tank-scoped until M07–M09.
- `ctx.activeTankId` is a temporary match-level seam (M06 removes it).
- The `reconnect seeds transport sequences` e2e failure remains pre-existing
  (proven at clean HEAD in M01).

## Exit-criteria checklist (M04)

- [x] Two authoritative tanks in one shared match.
- [x] Solo network input (both driver and gunner sections) routed by TankId.
- [x] Remote allied tank rendering.
- [x] Enemy target selection with hysteresis and per-tank melee reservations.
- [x] Allied tank collision without damage.
- [x] Fleet destruction semantics (defeat only when all tanks destroyed).
- [x] Per-client horde relevance (per-client trackers + tier-for-view).
- [x] Local prediction for the controlled tank (existing stack projected to
  the client's own tank).
- [x] Two players can complete control in two solo tanks (browser slice).
- [x] State file updated; report written; local commit created.

## Next milestone entry conditions

M05 — Generic 1–4 player fleet lobby. Entry condition: M04 commit exists on
`codex/ex-fleet-expansion-long-horizon`; working tree intentional.

## Commit

Milestone commit created locally on `codex/ex-fleet-expansion-long-horizon`;
see `git log -1` for the ending SHA. Branch left unmerged and unpushed.
