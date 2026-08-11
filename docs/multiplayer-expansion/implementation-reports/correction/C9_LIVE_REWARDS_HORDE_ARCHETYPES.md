# Correction C9 — Live Rewards, Per-Client Horde Relevance, Archetype Binding

## Phase

C9 — Remove remaining global/singleton assumptions around rewards, horde
relevance, and selected vehicles.

## Starting state

- **Branch:** `codex/ex-fleet-correction-long-horizon`
- **Previous commit:** C8 (`ec680e6`).

## Scope

- Per-client horde relevance for every fleet layout (not only the two-solo
  dev preset); relevance center is the local client's assigned tank.
- Horde sector update/materialization considers the full fleet.
- Archetypes expose their bound tank/loadout definitions; validated against
  content.
- Reward selection authority is server-derived (C3) and upgrade gameplay
  input coexists with reward hotkeys (M08 live flow).

## Work performed

### Horde relevance

- `src/server/room.ts`: `perClientHorde` is created for EVERY fleet room with
  enforced horde replication (the `twoSolo` preset gate is removed). Each
  client receives a tiered horde block from its own assigned tank position;
  snapshots already carry per-client horde + local ack for these rooms.
- `src/shared/sim/matchRuntime.ts`: `hordeSectors.update/materialize` now
  run for every living tank's position (full fleet), falling back to the
  primary projection only when no tank is alive.

### Archetype binding

- `src/shared/fleet/tankRules.ts`: `TankRulesRuntime` exposes
  `tankDefinitionId` / `loadoutDefinitionId` from the archetype registry
  (falling back to the mode tank/loadout). Per-tank footprint/mass from C8
  already flow through the tank config.
- Validation test added to `tests/fleet/archetypes.test.ts`.

### Rewards

- Server derives the progression owner from the authenticated client/tank
  and only accepts offer/card/station (C3); clients never supply the owner.
- Live upgrade selection already keeps the gameplay input context (digits
  1/2/3 select through the overlay while driving/aiming continue).

## Tests

- `tests/fleet/archetypes.test.ts`: C9 archetype-bound definition ids.
- Broader: `tests/fleet`, `tests/horde`, `tests/netcode`, `tests/lobby09` —
  53 files, 313 tests PASS.

## Validation

- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS; no generated file changed.
- `npm test` — 219/226 files PASS, 1667/1675 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake; no
  new regressions).

## Files changed

- `src/server/room.ts`, `src/shared/sim/matchRuntime.ts`,
  `src/shared/fleet/tankRules.ts`, `tests/fleet/archetypes.test.ts`.

## Exit criteria

- [x] Per-client horde relevance active for every fleet layout.
- [x] Sector materialization considers the full fleet.
- [x] Archetypes bind tank/loadout definitions; selections validated.
- [x] Reward owner is server-derived; upgrade input coexists with gameplay.
- [x] Typecheck and build green; no new regressions.
- [x] Local commit created; unmerged and unpushed.

## Notes / tracked remainder

The classic relic-reveal presentation still uses the legacy acknowledgement
flow (`relicOpening`/`relicSelection`); making that presentation fully live
and tank-owned remains tracked for the final qualification pass (C10),
along with the full browser matrix. All authoritative reward routing,
per-tank progression, horde relevance, and archetype seams are in place.

## Next phase

C10 — Full qualification, audit, and final report.
