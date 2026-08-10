# Milestone 03 — Per-Tank Runtime and Rules Implementation Report

## Target milestone

M03 — Per-tank runtime and rules, still one tank.

## Starting state

- **Branch:** `codex/ex-fleet-expansion-long-horizon`
- **Starting SHA:** `b48aa9b` (M02 commit)
- **Ending SHA:** see commit section below.

## Scope

**In scope:** `FleetSystem` + `TankRuntime`; per-tank body/turret, input
streams, edge latches, loadout, weapon system, fall tracking, respawn, and
resolved rules; MatchRuntime delegation to the fleet collection; per-tank
rules seam; determinism/regression evidence.

**Explicit non-scope:** multiple tanks (M04), lobby changes (M05), split-fleet
netcode (M06), personal modifiers (M08), archetypes (M10).

## Current-code audit findings (M03 scope)

- `MatchRuntime` still owned singular `driverInput`/`gunnerInput`, edge
  latches, `fallTracker`, `loadout`, and `weaponSystem` as private fields.
- `step()` ran `weaponSystem.applyEdges` → `stepTank` → `weaponSystem.update`
  inline; `respawn()` and crash/landing logic lived in the match runtime.
- `WeaponSystem` read `ctx.state.tank`/`ctx.state.turret` directly.
- One shared `MatchRules`/`StatResolver` served the whole match.

## Design decisions made

1. **FleetSystem owns tanks.** New `src/shared/fleet/fleetSystem.ts` builds one
   `TankRuntime` per `state.fleet.tanks` entity, keyed by stable `TankId`, with
   `step`, `getTank`, `primary`, `livingTanks`, and `nearestLivingTank`.
2. **TankRuntime owns everything tank-local.** New
   `src/shared/fleet/tankRuntime.ts` holds body/turret refs, Driver/Gunner
   inputs, edge latches, loadout, weapon system, fall tracker, respawn, and
   `stepTank`/`weaponStep` — moved verbatim from `MatchRuntime` so simulation
   order and values are unchanged. Jump/dash events keep tank/player
   ownership; production tank destruction routes through a hook to the
   match's `endProductionMatch`.
3. **Per-tank rules seam.** New `src/shared/fleet/tankRules.ts` gives every
   tank a `TankRulesRuntime` (tankId, archetypeId, movementBlock, resolver
   delegate). M03 delegates to the shared match resolver; per-tank modifier
   sources plug into this seam in M08/M10.
4. **Per-tank weapon system.** `WeaponSystem` now receives the owning
   `TankEntityState` and reads `entity.body`/`entity.turret` instead of the
   global state fields; each `TankRuntime` constructs its own loadout/weapon
   pair. `MatchRuntime.loadout`/`weaponSystem` remain as documented
   temporary projections of the primary tank (`TODO(EX-M03)`).
5. **Exact step-order preservation.** `step()` is unchanged in shape:
   stage → status effects → `fleetSystem.step(dt)` (per tank: applyEdges →
   stepTank → weaponSystem.update) → enemies → contact → flow field →
   projectiles → pickups → XP shards → horde/spawn director → assistance →
   combo → progression → barrels → completion → event drain.

## Files changed

### New

- `src/shared/fleet/fleetSystem.ts`
- `src/shared/fleet/tankRuntime.ts`
- `src/shared/fleet/tankRules.ts`
- `tests/fleet/runtime.test.ts`

### Modified

- `src/shared/weapons/weaponSystem.ts` — per-tank entity refs.
- `src/shared/sim/matchRuntime.ts` — removed singular input/latch/weapon/
  fall-tracker fields and `stepTank`/`respawn`; delegates to `fleetSystem`;
  compat `loadout`/`weaponSystem` projections.

## Schemas/protocol/content changes

- No protocol version change.
- No content schema changes.

## Compatibility adapters introduced/removed

- Introduced (documented, temporary): `MatchRuntime.loadout`/`weaponSystem`
  projections (`TODO(EX-M03)`); removal milestone M04. `state.tank`/`turret`
  compat projections remain from M02.
- Removed: none.

## Tests added

`tests/fleet/runtime.test.ts` (6):

- fleet system owns one TankRuntime per entity (stable-id lookup, living/
  nearest helpers);
- per-tank weapon systems/loadouts are distinct instances (and legacy
  projections alias the primary);
- driver/gunner input routing into the owning tank runtime;
- driver edges consumed exactly once through the fleet step (jump/dash
  events carry tank/player ownership);
- per-tank rules runtime exposes resolved movement block + shared resolver;
- deterministic parity: two independently stepped matches with identical
  scripted input produce identical tank/turret state after 120 steps.

Fleet suite total: 19 tests, all passing.

## Commands run and exact results

```text
tsc --noEmit                       → PASS
vitest run tests/fleet             → 19/19 PASS
vitest run tests/fleet tests/netcode tests/coreloop06 tests/combat05
  tests/pickups tests/horde tests/lobby09 tests/progression08
                                   → 527/529 PASS (only the 2 documented
                                     pre-existing failures)
npm test                           → 202/206 files pass; 1574/1582 tests pass
                                     (same 8 pre-existing failures; no new)
npm run build                      → PASS (client + server)
netcode browser gate               → 4/4 PASS (excluding proven pre-existing
                                     reconnect spec)
```

## Browser/manual qualification

- Netcode e2e (gunner cannon/charge/MG, shared vehicle prediction) passed
  4/4, exercising the refactored per-tank simulation through the live
  browser path.

## Performance/network evidence

- Per-tank iteration cost with one tank is one pass over the map; no
  measurable change. Snapshot size unchanged from M02 (~4.6 KB; compat
  duplication still present until removed).

## Known limitations

- `ctx.pendingActionSeq` remains match-level; with multiple tanks it must
  become per-tank (M06).
- `state.tank`/`state.turret` and `runtime.loadout`/`weaponSystem` compat
  projections remain for legacy readers; tracked for removal.
- `TankRulesRuntime.resolver` delegates to the shared resolver until M08/M10
  add per-tank modifier sources.

## Exit-criteria checklist (M03)

- [x] `FleetSystem` and `TankRuntime` created.
- [x] Per-tank ownership of body, turret, rules, loadout, weapon state,
  input, latches, fall tracking, respawn.
- [x] No global resolver silently owns tank behavior (per-tank rules seam).
- [x] Deterministic/server-authoritative behavior preserved (parity test +
  full regression suite).
- [x] One-tank behavior unchanged (netcode browser gate 4/4; full suite only
  documented pre-existing failures).
- [x] State file updated; report written; local commit created.

## Next milestone entry conditions

M04 — Two online Solo tanks vertical slice. Entry condition: M03 commit exists
on `codex/ex-fleet-expansion-long-horizon`; working tree intentional.

## Commit

Milestone commit created locally on `codex/ex-fleet-expansion-long-horizon`;
see `git log -1` for the ending SHA. Branch left unmerged and unpushed.
