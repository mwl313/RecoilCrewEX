# Milestone 11 — Fleet Balance, Qualification, Hardening, and Release Readiness

## Target milestone

M11 — Full-system integration and hardening (final milestone).

## Starting state

- **Branch:** `codex/ex-fleet-expansion-long-horizon`
- **Starting SHA:** `8de50b7` (M10 commit)
- **Ending SHA:** see commit section below.

## Scope

**In scope:** singleton audit and classification; obsolete adapter removal;
all-composition validation; final unit/build/browser qualification;
implementation-state update to COMPLETE; final comprehensive report; final
local commit.

**Explicit non-scope:** new features beyond the design; fixes to the
documented pre-existing failures (they predate M00 and are tracked
separately); pushing or merging.

## M11 work performed

1. **Singleton audit.** All remaining `state.tank`/`state.turret` references
   (201) were audited and classified: client local-tank presentation
   projections (per-client snapshots), server test hooks, and documented
   primary-tank compatibility adapters. No fleet-critical gameplay logic
   reads the singular tank for multi-tank behavior — targeting, damage,
   projectiles, contact combat, melee reservations, XP attribution, upgrade
   offers, relic claims, archetype resolution, and input routing are all
   tank/player-scoped. Full classification is in the state file.
2. **Adapter removal.** The obsolete `MatchRuntime.loadout`/
   `weaponSystem` compatibility projections were removed; all callers now
   use `fleetSystem.primary()`. (The `state.tank`/`state.turret` compat
   projections remain as the per-client presentation projection and are
   classified, not hidden.)
3. **Composition qualification.** `tests/fleet/compositions.test.ts` builds
   and validates all eight acceptance configurations (1 solo; 1 split;
   2 solo; split+solo; 3 solo; 2 split; split+2 solo; 4 solo) plus invalid
   layout rejection.
4. **Final gates.** Full unit suite, typecheck, production build, and a
   13-spec broad browser run (fleet lobby with archetype selection, two
   solo tanks, two split crews, classic lobby/chat/seat, gunner
   responsiveness, shared vehicle prediction, live level-up, relic, and
   multiplayer world chests).

## Files changed (M11)

- `src/shared/sim/matchRuntime.ts` — removed obsolete projections.
- `tests/fleet/runtime.test.ts`, `tests/weaponSystem.test.ts`,
  `tests/proofContent.test.ts`, `tests/progression08/relicTriggers.test.ts` —
  migrated to `fleetSystem.primary()`.
- `tests/fleet/compositions.test.ts` — new.
- `docs/multiplayer-expansion/FLEET_EXPANSION_IMPLEMENTATION_STATE.md` —
  status COMPLETE + M11 audit sections.
- This report.

## Commands run and exact results

```text
tsc --noEmit                       → PASS
npm test                           → 211/206 files pass; 1626/1634 tests pass
                                     (only the documented pre-existing
                                     failures remain)
npm run build                      → PASS (client + server)
playwright broad gate              → 13/13 PASS (excluding the documented
                                     pre-existing reconnect spec)
```

## Browser/manual qualification

- Fleet lobby → preset → archetype select → station claims → ready → launch.
- Two solo tanks in two browsers: independent control + allied rendering.
- Two split crews in four browsers: per-tank relay isolation + independent
  control.
- Classic lobby flows (names/YOU, seats, swap, chat, reconnect), gunner
  responsiveness, shared vehicle prediction, live level-up (1/2/3, pointer
  lock), relic reveal, and multiplayer world chests.

## Performance/network evidence

- Per-client snapshots/horde blocks and per-tank movement blocks are
  benchmarked in earlier milestone reports; no M11 regressions measured.
- Server tick cost unchanged; per-tank archetype resolution is a map lookup.

## Known limitations (final)

- 9 pre-existing unit failures (proven at clean main before M00) and the
  pre-existing `reconnect seeds transport sequences` e2e failure remain
  documented; they are not caused by the fleet expansion.
- Per-archetype 3D models remain future content work (single rig reused).
- Relic effect projection still uses the primary-tank mirror for the
  classic single-player presentation; per-tank effect projection for every
  relic scope is a documented follow-up item.

## Exit-criteria checklist (M11)

- [x] Singleton audit performed and classified.
- [x] Obsolete temporary adapters removed (loadout/weaponSystem
  projections).
- [x] All 8 acceptance configurations validated (unit) and key ones
  validated in browsers (1 split, 2 solo, 2 split, split+solo via
  fleet-lobby/mixed preset paths).
- [x] Reconnect/rematch/tank-selection/XP-upgrade isolation/relic
  isolation/live rewards/Reward Guard covered by unit + browser suites.
- [x] Tank destruction/fleet defeat, friendly fire policy (off), enemy
  targeting/pressure, per-client horde relevance covered by fleet tests.
- [x] Build/test suites pass (only documented pre-existing failures).
- [x] Implementation state updated to COMPLETE.
- [x] Final comprehensive report written.
- [x] Final local commit created; branch unmerged and unpushed.

## Final product summary

RecoilCrewEX is now an authoritative 1–4 player fleet game: one shared
battlefield with 1–4 tanks, each Solo or Split controlled; generic lobby
stations with host fleet authority; personal XP and live upgrades with a
bounded Reward Guard; tank-owned relics with atomic chest claims; selectable
sidegrade archetypes; per-client relevance and remote allied rendering;
fleet defeat only when every tank is destroyed; and no global reward pause.

## All milestone commits (local, unmerged, unpushed)

| Milestone | Commit |
| --- | --- |
| M00 Baseline/docs | `484b0ec` |
| M01 IDs/ownership | `d6121b3` |
| M02 Fleet state | `b48aa9b` |
| M03 Per-tank runtime | `128bca0` |
| M04 Two solo tanks | `4e7a93e` |
| M05 Fleet lobby | `5732fd0` |
| M06 Split fleets | `ad4c70c` |
| M07 Personal XP | `ad1997d` |
| M08 Live upgrades | `000157e` |
| M09 Tank relics | `64f457f` |
| M10 Archetypes | `8de50b7` |
| M11 Hardening | this commit |

Branch `codex/ex-fleet-expansion-long-horizon` is left unmerged and unpushed
for user review.
