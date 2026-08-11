# Finalization F2 — Tank-Local Relic Runtime and Trigger Routing

## Phase

F2 — Correct relic trigger routing, per-tank mutable state, and claimant-only
acquisition.

## Starting state

- **Branch:** `codex/ex-fleet-correction-finalization-long-horizon`
- **Previous commit:** F1 (`74d4059`).

## Scope

- Replace ambiguous optional `tankId` trigger identity with explicit
  `sourceTankId` / `sourcePlayerId` / `targetTankId`.
- Route source-owned events only to the source tank; target-owned events
  only to the target tank; fleet-wide events iterate each tank's own
  inventory exactly once.
- Per-tank once state (Phoenix) and per-tank capability state.
- Source-tagged enemy debuff contributions (no cross-tank overwrite).
- Indirect relic damage attribution (Death Mark, Ground Pound, Phoenix
  shockwave) for XP/stat ownership.
- Claimant-only acquisition: inventory, projector, capability grant, and
  max-integrity repair resolve on the claiming tank.

## Work performed

### Event identity and routing

- `src/shared/progression/relicEffectRegistry.ts`:
  - `RelicEventIdentity { sourceTankId, sourcePlayerId, targetTankId }`;
  - per-tank once tokens (`Map<TankId, Set<string>>`); `consumeOnce(key,
    tankId)` / `wasConsumed(key, tankId)` / `clearTankOnce(tankId)`;
  - enemy debuffs keyed by `(enemyId, sourceTankId:effect)` with additive
    world-visible aggregation; two tanks no longer overwrite each other;
  - handlers resolve the owning tank by explicit scope
    (`resolveTank(event, ctx, 'source' | 'target')`);
  - indirect relic damage passes `CombatAttribution` (source tank/player,
    relic id) for Death Mark explosion, Ground Pound, and Phoenix shockwave.
- `src/shared/progression/progressionSystem.ts`:
  - `dispatchTrigger` routes by scope: source events (`cannonFired`,
    `cannonHit`, `enemyKilled`, `dashHit`, `landed`, `airborneTick`,
    `damageApplied`) dispatch only to `sourceTankId`; `wipeout` dispatches
    only to `targetTankId`; `waveCleared` iterates each tank's own stacks;
  - all notify entry points build explicit identity
    (`eventIdentity(tankId, station)`), including the kill event from
    `sourceTankId`/`sourcePlayerId`;
  - explicit single-tank legacy adapter routes identity-less classic
    single-player events to the sole tank with tank context;
  - `damage.applied` events now carry attribution into the debuff triggers;
  - per-tank Safe Haven wave tracking (`lastSafeHavenWaveIdByTank`).

### Per-tank mutable state

- New `src/shared/progression/tankRelicRuntime.ts`:
  - `TankCapabilityState` (match defaults + per-tank grants);
  - `TankRelicRuntime` with per-tank capability + once token state.
- `ProgressionSystem.capabilitiesFor(tankId)`; per-tank relic inventories
  grant capabilities into the owning tank's state.
- `weaponSystem` keeps `cannon.charge` as a match-wide mode default;
  `tankContactCombat` roadkill checks the active tank's capabilities.
- `debugState` capability/Phoenix/Safe Haven reads use tank 0 state.

### Claimant-only acquisition

- `resolveChestOffer` now resolves max integrity, projects relic modifiers,
  and repairs through the claiming tank's rules/body/projector; the team
  mirror is no longer the acquisition path (single-tank legacy mirror is
  explicitly named for F6 removal).

## Relic audit matrix (F2)

All 28 relics are tank-owned inventories. Verified scope:

| Relic | Trigger/stat scope | Destination |
| --- | --- | --- |
| MAGNET CORE | stat | tank resolver (`progression.magnetRadius`) |
| HEAT SINK | source (cannonFired) | tank resolver timed MG buff |
| COVERING FIRE | source (MG hit) | world debuff, source-tagged |
| DOUBLE JUMP / AIR MASTER / AERIAL MASTER | stat | tank resolver (extra jumps/air dash/air control) |
| VAMPIRE ROUNDS | source (cannon kill) | source tank heal |
| FRIENDLY SHIELD | stat | tank resolver cannon-self/friendly reduction |
| HEARTY TANK / UNSTOPPABLE / GLASS CANNON / IRON WILL / LAST RESORT / MOMENTUM SHIELD | stat | tank resolver + target tank damage hooks |
| DASH REFUND / RAPID RELOAD / BULLET TIME | source | source tank dash/cannon cooldown |
| ROADKILL / PHASE DASH | capability | owning tank capabilities |
| TWIN SHELL | source/stat | owning tank burst + cooldown |
| GROUND POUND | source (landed) | source tank attribution |
| ARMOR SHRED | source (MG hit) | world debuff, source-tagged |
| DEATH MARK | source (cannon kill) | relic explosion with source attribution |
| SAFE HAVEN | fleet-wide (wave clear) | each tank's own heal, once per wave id |
| XP SURGE | stat | tank resolver `progression.xpMultiplier` |
| PHOENIX CORE | target (wipeout) | per-tank once token, target tank revive |
| APEX PREDATOR / HE PAYLOAD / etc. | stat/conditional | tank resolver + source attribution |

## Tests

- New `tests/fleet/tankRelicRuntime.test.ts` (7 tests): Tank B cannon kill
  never triggers Tank A Vampire Rounds; Tank B cannon hit never triggers
  Tank A Rapid Reload; Tank A Dash hit never triggers Tank B Dash Refund;
  wave clear executes each tank's Safe Haven once; Phoenix consumption is
  per tank; capabilities are tank-local; Death Mark explosion shards are
  owned by the source tank (indirect attribution).
- Migrated legacy capability grants to per-tank state (`roadkill`,
  `relicEffectMatrix`, `integrityRewardRepair`) and debuff API
  (`survivorPressureDirector`, `relicSystemHardening`).

## Validation

- Focused: `tests/fleet/tankRelicRuntime.test.ts` — 7/7 PASS.
- Broader: fleet/progression/relics/horde/weapons/pickups/combat05/netcode —
  93 files, 625 tests PASS (only the known intermittent `chargeScaling`
  flake).
- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS; no generated file changed.
- `npm test` — 221/228 files PASS, 1679/1687 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake; no
  new regressions).

## Files changed

- `src/shared/progression/relicEffectRegistry.ts`, `progressionSystem.ts`,
  `tankRelicRuntime.ts` (new), `src/shared/combat/tankContactCombat.ts`,
  `src/shared/weapons/weaponSystem.ts`.
- Tests: `tests/fleet/tankRelicRuntime.test.ts` (new),
  `tests/progression08/roadkill.test.ts`, `relicEffectMatrix.test.ts`,
  `integrityRewardRepair.test.ts`, `relicSystemHardening.test.ts`,
  `tests/horde/survivorPressureDirector.test.ts`.

## Exit criteria

- [x] Tank B events never execute Tank A relics (explicit source/target
      routing).
- [x] Per-tank once state (Phoenix) and capabilities.
- [x] Source-tagged world debuffs; indirect relic attribution.
- [x] Claimant-only acquisition (inventory/projector/capability/repair).
- [x] Relic matrix audited and documented.
- [x] Typecheck/build green; no new regressions.

## Next phase

F3 — Live per-tank upgrade and relic rewards.
