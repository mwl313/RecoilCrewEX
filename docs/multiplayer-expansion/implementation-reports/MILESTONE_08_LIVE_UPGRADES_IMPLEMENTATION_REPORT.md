# Milestone 08 — Live Personal Upgrades Implementation Report

## Target milestone

M08 — Live personal upgrades + Reward Guard (no global pause).

## Starting state

- **Branch:** `codex/ex-fleet-expansion-long-horizon`
- **Starting SHA:** `ad1997d` (M07 commit)
- **Ending SHA:** see commit section below.

## Scope

**In scope:** per-player offer generation/selection; non-pausing simulation;
`1/2/3` hotkeys with pointer lock retained; deterministic bounded
auto-pick; player-scoped modifier sources; server-authoritative Reward Guard.

**Explicit non-scope:** relics (M09), archetypes (M10).

## Current-code audit findings (M08 scope)

- `matchRuntime.step` skipped the entire simulation during
  `upgradeSelection` and cleared inputs — a global reward pause.
- Offers lived in one team `activeSelection` with exclusive input ownership
  (`progressionUpgrade` context).
- Modifiers were source-keyed only by offer/card, not player.

## Design decisions made

1. **Per-player live offers.** `PlayerProgressionState.activeUpgradeSelection`
   holds one offer per player (offerId, level, role pool, cards, wall-clock
   deadline, resolved, selectedIndex). `advanceProgressionFlow` starts offers
   for every pending player independently; relic flows keep priority until
   M09 makes them live too.
2. **No global pause.** The upgrade selection state is removed from the
   simulation skip/input-clear gate; Driver/Gunner/Solo inputs are accepted
   during `upgradeSelection`. Tank/enemy/stage/projectile simulation and all
   controls continue.
3. **Hotkeys + pointer lock.** The overlay listens for `Digit1/2/3` directly;
   the gameplay input context stays `gameplay`, so movement/aim/fire and
   pointer lock never relinquish during selection. (The overlay's
   presentation is still the existing reward view; live right-side styling
   lands with M11 polish.)
4. **Deterministic auto-pick.** Deadline = policy timeout (8s default);
   auto index = `hash32(matchId, playerId:offerId) % cards.length`.
5. **Player-scoped modifiers.** `applyUpgradeCard` builds
   `playerUpgrade:<playerId>:<offerId>:<cardId>` sources and per-player
   summaries; removal/isolation is by player source.
6. **Reward Guard.** `TankEntityState.rewardGuard` is now authoritative:
   started on offer appearance (2.0s level-up / 2.5s relic), sim-time
   expiry, 7s rearm, non-stacking/non-extending, and full incoming-damage
   blocking while active (with early clear on selection).
7. **Compatibility mirror.** The primary player's offer is mirrored into
   `teamProgression.activeSelection` (kind upgrade) so the classic
   single-player overlay and legacy role-based `selectUpgrade` messages keep
   working; the message now also accepts `playerId`.

## Files changed

### New

- `tests/fleet/liveUpgrades.test.ts`

### Modified (primary)

- `src/shared/progression/progressionTypes.ts` — `PlayerUpgradeSelection`.
- `src/shared/fleet/state.ts` — per-player active selection.
- `src/shared/progression/progressionSystem.ts` — per-player offer engine,
  live timeout/auto-pick, player-scoped resolution, no-pause flow,
  compatibility mirror.
- `src/shared/progression/upgradeEffectApplier.ts` — player-scoped sources.
- `src/shared/sim/matchRuntime.ts` — no-pause gate, Reward Guard lifecycle,
  guard hooks.
- `src/shared/fleet/tankRuntime.ts` — inputs accepted during offers.
- `src/shared/damage/damageSystem.ts` — Reward Guard damage blocking.
- `src/shared/stats/statResolver.ts` — `modifierSources()` diagnostics.
- `src/shared/net/protocol.ts`, `src/server/room.ts` — `playerId` on
  `selectUpgrade`; per-client `localOffer` in fleet snapshots.
- `src/client/app/gameClient.ts`, `main.ts`,
  `src/client/progression/progressionOverlay.ts` — live overlay, digit
  hotkeys, localOffer normalization, player id on selection sends; gameplay
  input context stays active during offers.
- Tests updated to M08 semantics (documented): `pauseFlow`,
  `upgradeSelection`, `progressionFlowQueue`, `teamExperience`,
  `xpGrantRouting`, `e2e/progression-levelup.spec.ts`,
  `e2e/progression-reconnect.spec.ts`.

## Schemas/protocol/content changes

- `selectUpgrade` gains optional `playerId`; snapshots gain optional
  `localOffer` (per-client fleet rooms). Additive; no version bump.
- No content changes.

## Compatibility adapters introduced/removed

- Removed: the global upgrade pause and exclusive progression input context
  for upgrades.
- Introduced (documented, temporary): primary-player team mirror for the
  classic single-player overlay; relic flows remain paused until M09.

## Tests added

`tests/fleet/liveUpgrades.test.ts` (5):

- independent live offers per player without pausing;
- resolving one player's offer leaves the other untouched and applies
  player-scoped modifiers;
- deterministic bounded auto-pick;
- Reward Guard tank-scoped/non-stacking/rearm/expiry behavior;
- classic single-player mirror flow still works.

## Commands run and exact results

```text
tsc --noEmit                       → PASS
vitest run tests/fleet tests/progression08
                                   → 280/280 PASS
npm test                           → 207/206 files pass; 1608/1617 tests pass
                                     (same 9 pre-existing failures; no new)
npm run build                      → PASS (client + server)
progression browser gate           → level-up (live), multiplayer selection,
                                     reconnect, relic PASS
fleet/lobby browser gates          → PASS
```

## Browser/manual qualification

- Single-player live level-up: overlay appears, `Digit2` selects, pointer
  lock stays, input context stays `gameplay`, match resumes.
- Multiplayer selection and reconnect specs pass.

## Performance/network evidence

- Per-client `localOffer` adds a tiny private block to fleet snapshots.
- Reward Guard adds four numeric fields per tank.

## Known limitations

- The overlay keeps the legacy centered presentation; right-side live panel
  composition is part of M11 UI polish (hotkeys already live).
- Relic flows still gate simulation until M09.
- The 9 pre-existing unit failures and the pre-existing reconnect e2e
  failure remain tracked.

## Exit-criteria checklist (M08)

- [x] Independent per-player offers.
- [x] Simulation never pauses for upgrade selection.
- [x] `1/2/3` selection with pointer lock retained.
- [x] Deterministic timeout/auto-pick.
- [x] Player-scoped modifier sources.
- [x] Reward Guard bounded/server-authoritative/non-stacking/rearm-limited.
- [x] Gameplay continues while any player selects.
- [x] State file updated; report written; local commit created.

## Next milestone entry conditions

M09 — Tank-owned relics. Entry condition: M08 commit exists on
`codex/ex-fleet-expansion-long-horizon`; working tree intentional.

## Commit

Milestone commit created locally on `codex/ex-fleet-expansion-long-horizon`;
see `git log -1` for the ending SHA. Branch left unmerged and unpushed.
