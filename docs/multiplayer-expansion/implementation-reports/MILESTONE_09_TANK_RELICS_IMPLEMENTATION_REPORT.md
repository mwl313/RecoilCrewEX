# Milestone 09 — Tank-Owned Relics Implementation Report

## Target milestone

M09 — Tank-owned relics (atomic claims, per-tank inventories, live reveal).

## Starting state

- **Branch:** `codex/ex-fleet-expansion-long-horizon`
- **Starting SHA:** `000157e` (M08 commit)
- **Ending SHA:** see commit section below.

## Scope

**In scope:** atomic chest claims by TankId; per-tank relic inventories,
stacks, acquisition order/sequences; per-tank non-stackable eligibility;
Split Control shared-tank benefits; live non-pausing roll/reveal; Reward
Guard on claim; reconnect-safe tank relic state.

**Explicit non-scope:** archetypes (M10), final relic-effect projection
audit (M11).

## Current-code audit findings (M09 scope)

- Chest claims were implicit: proximity against the singular `state.tank`,
  one claim per step, no claimant identity.
- `RelicInventory` and all stacks/acquisition state lived on
  `teamProgression`; every tank shared one pool and one inventory.
- Relic opening/reveal gated the whole simulation.

## Design decisions made

1. **Atomic claims.** `TreasureChestState.claimingTankId` is set at claim
   time; the step resolves the nearest eligible living tank per chest with
   lowest-stable-`tankId` tie-break, and claims at most one chest per tank
   per step. `openChest(chestId, nowMs, tankId?)` supports explicit claims;
   nested claims remain serialized while any chest opens/reveals.
2. **Per-tank inventories.** `RelicInventory` accepts an optional tank relic
   record; all stacks/acquisition-order/sequence mutations target the tank.
   Non-stackable eligibility reads the claiming tank's inventory, so the
   same unique relic can exist on different tanks, and a tank cannot reroll
   its own non-stackable.
3. **Split occupants share the tank.** Relics belong to the tank entity;
   both occupants benefit by construction.
4. **Live reveal.** Relic opening/reveal was removed from the simulation
   pause/input-clear gates; the authoritative result applies when the chest
   finishes opening, with no acknowledgement gate on application.
5. **Reward Guard.** Chest claims call `startRewardGuard(tankId, 'relic')`
   (2.5s, non-stacking, rearm-limited).
6. **Compatibility mirror.** The primary tank's inventory is mirrored into
   the team projection after acquisition so the classic single-player
   presentation/tests keep working; the final relic-effect projection audit
   (per-tank projector for every effect scope) is tracked for M11.

## Files changed

- `src/shared/types.ts`, `src/shared/progression/progressionTypes.ts` —
  `claimingTankId`, `RelicRollResult.tankId`.
- `src/shared/progression/relicInventory.ts` — per-tank records.
- `src/shared/progression/progressionSystem.ts` — per-tank inventories,
  nearest-tank claim resolution, one-claim-per-tank-per-step, live reveal,
  guard on claim, primary mirror.
- `src/shared/sim/matchRuntime.ts`, `src/shared/fleet/tankRuntime.ts` —
  no pause for relic flows; terminal-only input gates.
- `tests/fleet/tankRelics.test.ts` (new); progression08 tests updated for
  tank-scoped eligibility and live reveal (documented).

## Schemas/protocol/content changes

- Snapshot chests carry `claimingTankId`; relic rolls carry `tankId`;
  tank relic records already replicated. Additive; no version bump.

## Compatibility adapters introduced/removed

- Removed: the relic reveal global pause.
- Introduced (documented, temporary): primary-tank team mirror for legacy
  projection/UI; serialized chest flows (one open at a time).

## Tests added

`tests/fleet/tankRelics.test.ts` (5):

- atomic claim by nearest living tank with no double-claim;
- relic applies to the claiming tank's inventory only;
- per-tank non-stackable eligibility (different tanks may own the same
  unique relic);
- split occupants share the tank inventory;
- relic reveal does not pause and triggers the relic Reward Guard.

## Commands run and exact results

```text
tsc --noEmit                       → PASS
vitest run tests/fleet tests/progression08
                                   → 333/333 PASS
npm test                           → 208/206 files pass; 1613/1622 tests pass
                                     (same 9 pre-existing failures; no new)
npm run build                      → PASS (client + server)
relic browser gate                 → 4/4 PASS (relic, relic-reveal, world
                                     chest, multiplayer world chest)
```

## Browser/manual qualification

- Single-player relic acquisition and reveal pass.
- Two production clients share the same ten world chests and reconnect
  consistently.

## Known limitations

- Relic effect projection still resolves from the primary tank's mirrored
  team projection; per-tank stat projection for every effect scope is the
  M11 audit item.
- One chest flow at a time (serialized) is a conservative M09 choice;
  simultaneous multi-tank chest openings can be enabled after the M11
  projection audit.
- The 9 pre-existing unit failures and the pre-existing reconnect e2e
  failure remain tracked.

## Exit-criteria checklist (M09)

- [x] Atomic chest claims by TankId.
- [x] Per-tank relic inventories/stacks/order/sequences.
- [x] Per-tank non-stackable eligibility (same unique relic on two tanks).
- [x] Split Control shares the tank inventory.
- [x] Live non-pausing roll/reveal without an acknowledgement gate.
- [x] Reward Guard on relic claim.
- [x] Reconnect-safe tank relic state (replicated entity state).
- [x] State file updated; report written; local commit created.

## Next milestone entry conditions

M10 — Tank archetypes and selection. Entry condition: M09 commit exists on
`codex/ex-fleet-expansion-long-horizon`; working tree intentional.

## Commit

Milestone commit created locally on `codex/ex-fleet-expansion-long-horizon`;
see `git log -1` for the ending SHA. Branch left unmerged and unpushed.
