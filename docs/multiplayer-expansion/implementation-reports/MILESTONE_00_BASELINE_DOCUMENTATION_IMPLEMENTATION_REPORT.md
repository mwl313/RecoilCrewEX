# Milestone 00 — Baseline and Documentation Implementation Report

## Target milestone

M00 — Baseline and documentation (single coherent substep).

## Starting state

- **Branch:** `main` (start); dedicated branch `codex/ex-fleet-expansion-long-horizon` created for all milestone work per the long-horizon /goal override.
- **Starting SHA:** `0daeff0a5afaf5b14e6d5575322b9a176cd8295e`
- **Ending SHA (this milestone):** see commit section below.

## Scope

**In scope:** repository identity verification; baseline audit; documentation
organization (active vs legacy); fixing broken doc-path references; baseline
test/build recording; implementation-state file; milestone report; local
commit.

**Explicit non-scope:** any gameplay, simulation, network, content, or
progression code change. M00 makes no gameplay change.

## Repository safety verification

```text
git rev-parse --show-toplevel  → C:\Users\임민우\Desktop\RecoilCrew\RecoilCrewEX
git remote -v                  → origin https://github.com/mwl313/RecoilCrewEX.git (fetch/push)
git rev-parse HEAD             → 0daeff0a5afaf5b14e6d5575322b9a176cd8295e
```

Repository identity `mwl313/RecoilCrewEX` confirmed. No writable remote for
`mwl313/RecoilCrewDS` exists, was added, or was modified. No push and no merge
to main occurred.

## Baseline architecture audit (current one-tank system)

### Tree overview

```text
src/shared/   authoritative engine-agnostic simulation + config + arena
src/server/   Node WebSocket authoritative room server
src/client/   Three.js renderer, cameras, HUD, audio, VFX, networking
src/generated/committed generated presentation/content
content/      validated data-driven JSON
tests/        vitest unit + integration
e2e/          Playwright browser qualification
scripts/      generation, verification, benchmarks
```

### Protocol version

`PROTOCOL_VERSION = 21` (`src/shared/net/protocol.ts`). Verified by
`tests/combat05/instantTurret.test.ts`, `tests/lobby09/lobbyProtocol.test.ts`,
`tests/netcode/protocol.test.ts` (all pass). One stale assertion
(`tests/progression08/networkProtocol.test.ts`) expected 20 and failed at
baseline; corrected to 21 (test-only change, documented below).

### Known one-tank singleton assumptions (audit targets for M01–M03)

- `MatchState.tank` / `MatchState.turret` (singular vehicle state).
- `Room.driver` / `Room.gunner` (global two-seat ownership).
- one `DriverInput` state, one `GunnerInput` state.
- one loadout / one `WeaponSystem`.
- one tank rules resolver (`StatResolver`).
- one team progression state and one relic inventory.
- one global reward flow (fullscreen progression UI).
- one horde relevance center.
- one client tank rig/presentation.

These are the migration targets defined by the authoritative design; no change
was made to them in M00.

## Documentation reorganization

The working tree already contained an uncommitted documentation
reorganization (all 411 tracked `docs/` files moved into `docs/legacy/`, plus
the expansion design, master prompt, and root UI design system). M00 completed
and corrected that work:

1. **Active docs preserved/moved back where the master prompt requires:**
   - `docs/UI_DESIGN_SYSTEM.md` stays active at the docs root (byte-identical
     historical copy retained under `docs/legacy/ui/`).
   - General guides that remain true (`docs/guides/*`, 15 files) restored to
     the active `docs/guides/` path.
   - UI visual-rework design, UI workflow, mock demo, and reference images
     restored to active `docs/ui/` paths.
2. **Legacy archive:** all superseded design documents, milestone reports,
   old implementation prompts, evidence, and source manifests remain under
   `docs/legacy/` with their original relative folder structure preserved.
   `docs/legacy/README.md` now carries the required legacy banner and points
   to the authoritative expansion documents.
3. **Active index:** `docs/README.md` recreated with the authoritative
   expansion documents first, followed by the active design system and guides,
   then the legacy archive.
4. **Root README:** corrected the stale `RecoilCrewDS` clone instructions to
   `RecoilCrewEX`, replaced the DS play link with the verified EX repository
   link, and linked the fleet design.
5. **Broken references fixed** (scripts, e2e tests, READMEs):
   - `scripts/` — monster roster/dimension generators, color-baseline
     generator, player-facing literal audit output, relic-chest export,
     benchmark/import comments.
   - `e2e/` — arena-boundary, localization-settings, landing-ground-pound,
     tactical-threat-map, reward-world-feedback, phase-announcements,
     progression-reward-temporal, monster-fix2-gallery, monster-coreloop
     single/multiplayer screenshot and JSON paths.
   - `README_RELIC_CHEST_SOURCE_PACK.md` and
     `public/assets/models/items/relic-chest/README.md`.

## Test changes in M00

Test changes are limited to documentation-path and stale-assertion fixes; no
test was weakened or deleted:

1. `tests/monsterpack10/colorFidelity.test.ts` — baseline and runtime-variant
   JSON paths updated to `docs/legacy/...` (caused by the doc move; the test
   passes again).
2. `tests/progression08/networkProtocol.test.ts` — expected `PROTOCOL_VERSION`
   corrected from 20 to 21. The authoritative code and three other test files
   already assert 21; the previous milestone bumped the protocol and left this
   assertion stale.

## Commands run and exact results

```text
npx tsc --noEmit            → PASS (exit 0)
npm test                    → 198/206 files pass; 1560/1569 tests pass
npm run build               → PASS (exit 0) — client (vite) + server (esbuild)
```

Full-suite summary:

```text
Test Files  8 failed | 198 passed (206)
Tests       9 failed | 1560 passed (1569)
```

## Pre-existing failures (reproduced at clean `main` 0daeff0)

To prove the remaining failures were not caused by M00, they were re-run in a
temporary detached worktree of clean HEAD (`git worktree add --detach HEAD`)
with a junction to the existing `node_modules`. All nine failures reproduced
identically there:

| Test | Failure detail | Classification |
| --- | --- | --- |
| `tests/baselineCharacterization.test.ts` | shipped `public/assets/manifest.json` ships 4 tank3 override entries; characterization test expects empty overrides | PRE-EXISTING stale characterization |
| `tests/demoRegression.test.ts` | stored golden fixture no longer matches current simulation output | PRE-EXISTING stale golden |
| `tests/jumpDash.test.ts` | `expected 1 to be +0` — reconciliation replay applies a queued edge twice | PRE-EXISTING predictor parity |
| `tests/predictor.test.ts` | `expected 1 to be +0` — replay after reconciliation | PRE-EXISTING predictor |
| `tests/predictorNetwork.test.ts` | `expected 8 to be +0` — bounded replay/ack reconciliation | PRE-EXISTING predictor network |
| `tests/combat05/chargeScaling.test.ts` | `expected 2, got 0` — Double Barrel burst shells do not inherit charge payload | PRE-EXISTING combat |
| `tests/monsterpack10/importer.test.ts` (2) | user-local ZIP absent at `local-imports/monsterpack09/Ultimate monster pack - Horde Ready.zip` | PRE-EXISTING environmental (missing asset) |
| `tests/pickups/xpShardLifecycle.test.ts` | `expected 0, got 4` — shards remain after expiry step | PRE-EXISTING progression/XP |

Per the failure policy, these are recorded with evidence rather than repaired
in M00 (M00 must not change gameplay). They are explicitly tracked in
`FLEET_EXPANSION_IMPLEMENTATION_STATE.md` for repair by the owning later
milestones (prediction ownership in M01/M04, XP in M07, combat/charge and
progression content as the fleet systems land).

## Browser/manual qualification

None performed in M00 because M00 makes no gameplay change. Baseline smoke
behavior is covered by the existing Playwright suites; relevant browser
qualification begins with M01/M04.

## Performance/network evidence

Not applicable to M00 (no entity, simulation, or replication change).

## Compatibility adapters introduced/removed

None introduced or removed in M00.

## Known limitations

- 9 pre-existing test failures remain (see above), all proven at clean HEAD.
- `docs/legacy/` retains a byte-identical historical copy of the UI design
  system; the active copy is `docs/UI_DESIGN_SYSTEM.md`.

## Exit-criteria checklist (M00)

- [x] No gameplay change — verified: M00 touched documentation, READMEs,
  scripts/e2e path references, and two test assertions only.
- [x] Baseline tests/build recorded — exact commands and results above.
- [x] Active/legacy documentation authority unambiguous — expansion docs
  authoritative; legacy banner/index in place; UI design system active at root.
- [x] Baseline SHA and repository state recorded.
- [x] Implementation-state file created.
- [x] Local commit created on the dedicated branch.

## Next milestone entry conditions

M01 — Generic IDs and generic ownership (still one tank). Entry condition: M00
commit exists on `codex/ex-fleet-expansion-long-horizon`; working tree
intentional.

## Files changed (summary)

- `README.md`, `README_RELIC_CHEST_SOURCE_PACK.md`
- `docs/README.md` (new active index), `docs/legacy/README.md` (banner)
- `docs/UI_DESIGN_SYSTEM.md` (active, unchanged)
- `docs/multiplayer-expansion/FLEET_EXPANSION_IMPLEMENTATION_STATE.md` (new)
- `docs/multiplayer-expansion/implementation-reports/MILESTONE_00_BASELINE_DOCUMENTATION_IMPLEMENTATION_REPORT.md` (new)
- `docs/guides/*` (15 files active), `docs/ui/*` (active)
- `docs/legacy/**` (superseded docs archive, ~384 files)
- `e2e/*.spec.ts` (10 files, path fixes)
- `scripts/*` (7 files, path fixes)
- `tests/monsterpack10/colorFidelity.test.ts` (path fix)
- `tests/progression08/networkProtocol.test.ts` (stale version fix)
- `public/assets/models/items/relic-chest/README.md` (path fix)

## Commit

Milestone commit created locally on `codex/ex-fleet-expansion-long-horizon`;
see `git log -1` for the ending SHA. Branch left unmerged and unpushed for user
review.
