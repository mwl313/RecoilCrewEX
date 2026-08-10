# Milestone 10 — Tank Archetypes and Selection Implementation Report

## Target milestone

M10 — Tank archetypes and selection (sidegrade vehicles, validated ownership).

## Starting state

- **Branch:** `codex/ex-fleet-expansion-long-horizon`
- **Starting SHA:** `64f457f` (M09 commit)
- **Ending SHA:** see commit section below.

## Scope

**In scope:** selectable archetype registry (Striker/Scout/Vanguard/Siege);
per-tank resolved stats/movement/integrity; weapon damage and cannon
cooldown factors; Solo-player/Driver selection ownership; server validation;
lobby vehicle UI; per-client movement blocks for prediction alignment.

**Explicit non-scope:** per-archetype 3D rigs/models (single rig is reused;
archetypes are stat/loadout variants), final balance pass (M11).

## Current-code audit findings (M10 scope)

- All tanks shared one resolver, one config, and one movement block.
- The lobby had no vehicle selection concept.

## Design decisions made

1. **Registry is data-driven and validated.** `src/shared/fleet/archetypes.ts`
   defines four sidegrades with comparison stats, equal power ratings, and
   stat modifiers; the registry is validated against resolved tank/loadout
   definitions before use.
2. **Per-tank resolution layer.** `TankRulesRuntime.resolve()` multiplies the
   shared resolver value by the tank's archetype factor; factors are never
   added as global resolver modifiers, so different archetypes coexist
   without cross-tank contamination.
3. **Real gameplay differences.** Per-tank `GameConfig` (kinematics,
   integrity, respawn) and per-tank movement blocks drive actual movement;
   weapon damage factors apply only to the firing tank (via attribution/
   active tank id) and cannon cooldown scales per tank.
4. **Selection ownership.** `lobbySetArchetype` accepts changes only from the
   solo player or the Driver of the target tank; Gunner overrides, unassigned
   players, invalid ids, and control-mode mismatches are rejected.
5. **Prediction alignment.** Per-client snapshots include the client tank's
   archetype-adjusted movement block.
6. **Lobby UI.** Owned tank cards expose a vehicle select following the
   design system's compact control grammar.

## Files changed

- `src/shared/fleet/archetypes.ts` (new), `tankRules.ts`, `tankRuntime.ts` —
  registry, per-tank factors/resolve/movement block/config.
- `src/shared/weapons/weaponSystem.ts` — per-tank cannon cooldown.
- `src/shared/progression/progressionSystem.ts`, `damage/damageSystem.ts` —
  per-tank weapon damage factors.
- `src/server/room.ts` — archetype validation/ownership, archetype-aware
  match construction, per-client movement blocks.
- `src/client/lobby/lobbyView.ts`, `hud.ts`, `flowTypes.ts`, `main.ts` —
  vehicle select UI + wiring.
- `tests/fleet/archetypes.test.ts` (new); `e2e/fleet-lobby.spec.ts` selects
  SCOUT through the lobby.

## Schemas/protocol/content changes

- `lobbySetArchetype` message; tank slots already carry `archetypeId`.
- Per-client snapshot movement blocks are archetype-adjusted. Additive.

## Tests added

`tests/fleet/archetypes.test.ts` (3):

- registry validity + sidegrade spread (equal power, differing stats);
- per-tank archetype modifiers at construction with no shared-resolver
  contamination;
- room validation (Driver selection accepted, Gunner rejected, invalid id
  rejected) and archetype-correct match construction.

## Commands run and exact results

```text
tsc --noEmit                       → PASS
vitest run tests/fleet             → 56/56 PASS
npm test                           → 210/206 files pass; 1617/1625 tests pass
                                     (same pre-existing failures; no new)
npm run build                      → PASS (client + server)
browser gates                      → fleet-lobby (with archetype select),
                                     two-solo, lobby seat, live level-up PASS
```

## Browser/manual qualification

- Lobby archetype select launches a match with the selected vehicle.
- Existing fleet/solo/lobby flows unaffected.

## Performance/network evidence

- Per-client movement blocks already existed in the snapshot path; per-tank
  resolution adds a map lookup per stat.

## Known limitations

- All archetypes reuse the single tank rig/loadout geometry; distinct
  models are future content work.
- Archetype balance numbers are initial tuning targets; the M11 balance
  pass measures them.
- The 9 pre-existing unit failures and the pre-existing reconnect e2e
  failure remain tracked.

## Exit-criteria checklist (M10)

- [x] Multiple selectable archetypes with meaningful sidegrade differences.
- [x] Solo player selects own tank; Driver selects split tank; Gunner
  cannot override.
- [x] Server validates every selection.
- [x] Per-tank stats/movement/integrity/weapon behavior.
- [x] Lobby vehicle presentation.
- [x] Balanced (equal power ratings; no vertical ladder).
- [x] State file updated; report written; local commit created.

## Next milestone entry conditions

M11 — Fleet balance, qualification, hardening, release readiness. Entry
condition: M10 commit exists on `codex/ex-fleet-expansion-long-horizon`;
working tree intentional.

## Commit

Milestone commit created locally on `codex/ex-fleet-expansion-long-horizon`;
see `git log -1` for the ending SHA. Branch left unmerged and unpushed.
