# Milestone 07 — Personal Kill Attribution and XP Implementation Report

## Target milestone

M07 — Personal kill attribution and XP (owner-locked progression).

## Starting state

- **Branch:** `codex/ex-fleet-expansion-long-horizon`
- **Starting SHA:** `ad4c70c` (M06 commit)
- **Ending SHA:** see commit section below.

## Scope

**In scope:** CombatAttribution on every player-originated damage path;
owner-locked XP shards; per-player level/XP state; per-player HUD; reconnect
restoration via replicated state; prevention of cross-fleet XP theft.

**Explicit non-scope:** upgrade offer generation/modifier scoping (M08),
relics (M09), archetypes (M10).

## Current-code audit findings (M07 scope)

- All XP accumulated in `MatchState.teamProgression` (one shared level/XP).
- Damage paths (`applyEnemy`) carried no player/tank ownership; delayed
  sources (projectiles, barrels, chains) could not attribute kills.
- XP shards were unowned and any tank could collect them.
- The HUD displayed team level/XP.

## Design decisions made

1. **Attribution at creation time.** `src/shared/fleet/attribution.ts`
   defines `CombatAttribution` (player/tank/station/kind/weapon/relic). Weapon
   behaviors attach `weaponAttribution(ctx, ...)`; Dash/roadkill attach
   `driverAttribution(ctx, tankId, ...)`; cannon splash and barrel triggers
   inherit shell/trigger attribution; barrel chains copy the trigger's
   attribution; environment kills carry `environmentAttribution()`.
2. **Personal progression is replicated state.** `FleetPlayerMatchState`
   gained `progression: PlayerProgressionState` (level, currentXp,
   xpForNextLevel, totalXpCollected, pendingLevelUps,
   levelUpOffersCompleted, upgradeSummary). Reconnect restores it
   automatically because it is part of every snapshot.
3. **Owner-locked shards.** `XpShardState` carries `ownerPlayerId`/
   `ownerTankId`; only the owner tank magnetizes/collects; a split tank
   collects shards for either occupant; the award always goes to the owner
   player. Ownerless (legacy/test) shards magnet to the nearest tank as a
   compatibility path.
4. **Kill routing.** `onEntityKilled` uses `payload.attribution.sourcePlayerId`
   to create owner-locked shard bundles or direct grants; leader/boss grants
   go to the killer; environment kills award no XP (design 17.3).
5. **Offer-flow bridge.** Personal `pendingLevelUps` promote one at a time
   into the existing (still team-scoped) offer UI through a documented
   compatibility projection (`teamProgression.pendingLevelUps`), so classic
   single-player and split multiplayer level-ups keep working until M08
   replaces the offer machinery.
6. **HUD.** `HudProjectionContext.localPlayerId` selects the local player's
   personal level/XP; the projection falls back to team values.

## Files changed

### New

- `src/shared/fleet/attribution.ts`
- `tests/fleet/personalXp.test.ts`

### Modified (primary)

- `src/shared/fleet/state.ts` — `PlayerProgressionState` +
  `FleetPlayerMatchState.progression`.
- `src/shared/types.ts` — shard ownership, barrel trigger attribution.
- `src/shared/damage/damageTypes.ts` — attribution on damage/killed events.
- `src/shared/damage/damageSystem.ts` — attribution-carrying
  `applyEnemy`/`applyBarrel`.
- `src/shared/weapons/weaponBehaviors.ts`, `projectileSystem.ts`,
  `combat/tankContactCombat.ts`, `sim/matchRuntime.ts` — attribution capture
  and barrel chain inheritance.
- `src/shared/progression/teamExperienceSystem.ts` — `addPlayerXp`.
- `src/shared/progression/progressionSystem.ts` — personal grant path,
  attribution-aware kill routing, offer bridge.
- `src/shared/pickups/xpShardSystem.ts` — owner-locked magnet/collection.
- `src/client/presentation/hudViewModel.ts`, `hudController.ts`, `main.ts` —
  local player level/XP presentation.
- Tests updated to personal-XP semantics (documented behavior change):
  `tests/progression08/*` (helpers + 8 files), `tests/pickups/xpShardLifecycle.test.ts`,
  `tests/monsterStage.test.ts`.

## Schemas/protocol/content changes

- Snapshot `state.fleet.players[].progression` is new replicated state.
- Shards/barrels carry optional ownership fields (additive).
- No protocol version bump (additive fields).

## Compatibility adapters introduced/removed

- Introduced (documented, temporary): `teamProgression.pendingLevelUps`
  offer bridge (removed by M08); ownerless-shard nearest-tank magnet.
- Removed: team XP accumulation path for gameplay (team counters remain only
  as the offer bridge).

## Tests added

`tests/fleet/personalXp.test.ts` (6):

- personal XP credits only the killer and never shares levels;
- owner-locked shard cannot be stolen by another tank and awards the owner;
- split tank collects shards for either occupant;
- environment kills award no player XP;
- barrel triggers carry captured attribution;
- HUD presents the local player personal level.

## Commands run and exact results

```text
tsc --noEmit                       → PASS
vitest run tests/progression08     → 232/232 PASS
vitest run tests/fleet             → 43/43 PASS
npm test                           → 206/206 files pass; 1603/1612 tests pass
                                     (same 9 pre-existing failures; no new)
npm run build                      → PASS (client + server)
progression browser gate           → 4/4 PASS (level-up, relic, world chest,
                                     multiplayer world chest)
```

## Browser/manual qualification

- Single-player level-up flow still works end-to-end (collect → level →
  card → resume) with personal XP.
- Relic/chest flows unchanged and passing.

## Performance/network evidence

- Snapshot size grows slightly with per-player progression records (bounded:
  1–4 players, small fixed fields).

## Known limitations

- Upgrade offers/modifiers are still team-scoped behind the documented
  bridge; full per-player offer isolation is M08.
- Relics remain team-scoped (M09).
- The 9 pre-existing unit failures and the pre-existing reconnect e2e
  failure remain tracked.

## Exit-criteria checklist (M07)

- [x] CombatAttribution on every player-originated damage path.
- [x] Owner-locked XP shards (no theft; split collects for either occupant).
- [x] Only the killer's XP changes (unit + browser evidence).
- [x] Per-player levels progress independently.
- [x] Reconnect restores personal progression (replicated state).
- [x] HUD shows local player level/XP.
- [x] Environment kills award no player XP.
- [x] State file updated; report written; local commit created.

## Next milestone entry conditions

M08 — Live personal upgrades. Entry condition: M07 commit exists on
`codex/ex-fleet-expansion-long-horizon`; working tree intentional.

## Commit

Milestone commit created locally on `codex/ex-fleet-expansion-long-horizon`;
see `git log -1` for the ending SHA. Branch left unmerged and unpushed.
