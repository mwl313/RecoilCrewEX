# Milestone 02 — Fleet State Model Implementation Report

## Target milestone

M02 — Fleet state model with one compatibility tank.

## Starting state

- **Branch:** `codex/ex-fleet-expansion-long-horizon`
- **Starting SHA:** `d6121b3` (M01 commit)
- **Ending SHA:** see commit section below.

## Scope

**In scope:** authoritative `fleet` collection in `MatchState` (tanks,
players, assignments); one compatibility tank entity; documented temporary
`tank`/`turret` projections; fleet lookup helpers; tests proving one-tank
behavior parity and serialization compatibility.

**Explicit non-scope:** per-tank runtime objects, per-tank rules/weapon
systems (M03), multiple tanks (M04), lobby changes (M05), personal
progression (M07/M08), tank-owned relics (M09).

## Current-code audit findings (M02 scope)

- `MatchState` still owned singular `tank`/`turret` fields consumed by every
  simulation system and the client.
- M01 added stable identity primitives (`PlayerId`, `TankId`,
  `PlayerAssignment`, `MatchOwnership`) but did not restructure match state.
- `MatchRuntime` already carried authoritative `assignments`; the state
  itself did not expose them.

## Design decisions made

1. **One authoritative fleet collection.** New `src/shared/fleet/state.ts`
   defines `TankEntityState` (id, archetypeId, controlMode, body, turret,
   disabled, repairRemaining, relics, rewardGuard), `FleetPlayerMatchState`,
   and `FleetMatchState` (tanks, players, assignments), matching the
   authoritative design's recommended shapes.
2. **Compatibility projections with object identity.** `MatchState.tank` and
   `MatchState.turret` remain, but they ARE `fleet.tanks[0].body` and
   `fleet.tanks[0].turret` (same objects) in local and server runtimes. Any
   mutation through either path is visible through both, so one-tank
   simulation behavior is byte-identical. After network hydration they are
   value-identical (serialization duplicates the block; measured ~1.1 KB per
   snapshot with one tank). Both fields are tagged
   `TODO(EX-M03): compatibility projection` for removal when systems migrate.
3. **Fleet identity is semantic.** `getFleetTank(tankId)` resolves by stable
   id; `primaryTankEntity()` exists for the one-tank transition only.
4. **Relic/guard fields are shape-complete, behavior-owned later.** The
   entity relic block is truthfully projected from `teamProgression` at match
   creation; Reward Guard is inert until M08/M09 implement its rules.

## Files changed

### New

- `src/shared/fleet/state.ts`
- `tests/fleet/stateModel.test.ts`

### Modified

- `src/shared/types.ts` — `MatchState.fleet: FleetMatchState`; compatibility
  comments on `tank`/`turret`.
- `src/shared/sim/matchRuntime.ts` — `initialState` builds the fleet entity
  with shared references, players and assignments; `getTankId()` reads the
  fleet; added `getFleetTank()` and `primaryTankEntity()`.
- `tests/horde/hudStage.test.ts`, `tests/interpolation.test.ts` — test
  fixtures now include the `fleet` block (typed `MatchState`).

## Schemas/protocol/content changes

- No protocol version change (additive state field inside the existing
  snapshot envelope; client already treats `state` as opaque typed JSON).
- No content schema changes.

## Compatibility adapters introduced/removed

- Introduced (documented, temporary): `MatchState.tank`/`turret`
  compatibility projections (`TODO(EX-M03)`); removal milestone M03/M11.
- Removed: none.

## Tests added

`tests/fleet/stateModel.test.ts` (5):

- single-player default = one solo fleet tank with shared compat refs;
- classic multiplayer room = one split fleet tank with two players;
- stable-id fleet lookup (including missing-id null);
- JSON round-trip keeps tank/turret projections value-identical and fleet
  assignments intact;
- simulation keeps the compat projection authoritative (same object after
  stepping).

Fleet suite total: 13 tests (M01 + M02), all passing.

## Commands run and exact results

```text
tsc --noEmit                       → PASS
vitest run tests/fleet             → 13/13 PASS
npm test                           → 202/206 files pass; 1574/1582 tests pass
                                     (8 pre-existing failures; chargeScaling
                                      was intermittent and passed this run)
npm run build                      → PASS (client + server)
netcode browser gate               → 4/4 PASS (excluding the proven
                                     pre-existing reconnect spec)
```

Snapshot-size baseline: `JSON.stringify(state)` ≈ 4.6 KB with the fleet block
≈ 1.1 KB of that (duplicated compatibility projection). Removed with the
compat fields.

## Browser/manual qualification

- Netcode e2e exercised live snapshots containing the new fleet block:
  gunner responsiveness (3 specs) and shared vehicle prediction (1 spec)
  passed. One MG timing assertion flaked once under load (2946ms vs 2000ms
  headless budget) and passed in isolation at 74ms with the functional
  firing assertion green — recorded as environment flakiness, not a
  regression.

## Performance/network evidence

- One-tank snapshot grew by the duplicated tank/turret projection (~1.1 KB).
  This is temporary and disappears when compatibility projections are
  removed (M03/M11). No simulation-cost change.

## Known limitations

- `fleet.tanks[0].disabled`/`repairRemaining` are shape-only until the
  disable/repair flow migrates (M03/M04).
- `fleet.tanks[0].relics` is a truthful projection of the still team-scoped
  progression; per-tank ownership lands in M09.
- Client snapshot interpolation interpolates the compatibility `tank` while
  `fleet.tanks[0].body` stays at the newest snapshot value; nothing
  authoritative reads the client fleet block yet.

## Exit-criteria checklist (M02)

- [x] Authoritative fleet/tank collection model introduced with one
  compatibility tank.
- [x] Singular state migrated toward stable tank entities (fleet entity is
  the authoritative source; compat fields are documented projections).
- [x] No allied-tank special entities or `extraTank1`-style fields.
- [x] Existing Single Player and Split Control behavior unchanged (full
  suite: only documented pre-existing failures).
- [x] Tests prove identity, serialization, and one-tank parity.
- [x] State file updated; report written; local commit created.

## Next milestone entry conditions

M03 — Per-tank runtime and rules. Entry condition: M02 commit exists on
`codex/ex-fleet-expansion-long-horizon`; working tree intentional.

## Commit

Milestone commit created locally on `codex/ex-fleet-expansion-long-horizon`;
see `git log -1` for the ending SHA. Branch left unmerged and unpushed.
