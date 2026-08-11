# RecoilCrewEX Fleet Correction — Implementation Report

**Repository:** `mwl313/RecoilCrewEX` (local only; unmerged, unpushed)
**Branch:** `codex/ex-fleet-correction-long-horizon`
**Start SHA:** `8114a6b54bab2d22193b9551c65f540009f2adc3`

## Summary

The long-horizon RecoilCrewEX fleet foundation was preserved and corrected
phase-by-phase (C0–C10) with a local commit and validation checkpoint after
every phase. Each phase ran focused tests, broader suites, typecheck, and
build; only documented pre-existing baseline failures remain.

## Phase commit ledger

| Phase | Commit | Exit summary |
| --- | --- | --- |
| C0 Correct authority and recovery state | `c74421e` | correction docs + state; no gameplay change |
| C1 Identity fallbacks and protocol authority | `1aa04d8` | invalid TankId fails safe; local acks; mandatory impulse tankId; Solo actions |
| C2 Per-tank rules and weapon context | `42fc19a` | real per-tank resolver; WeaponFireContext; correct origin/recoil/ownership |
| C3 Tank-owned progression | `df11370` | TankProgressionState; sourceTankId XP; paired Split offers; player stats only |
| C4 Identity colors + XP shard lifecycle | `8764ff1` | stable colors; locked→neutral shards; per-instance renderer |
| C5 Overhead triangular marker | `a7a30bb` | one identity-color marker per multiplayer tank |
| C6-A Tank-local relic projection | `facc749` | per-tank relic projector + damage modifiers |
| C6 Tank-local relic runtime | `0cc4c61` | per-tank triggers; targeted heal/revive/cooldown/twin-shell |
| C7 Allied cannon | `6af526e` | allied shell collision; friendlyCannon 0.5×; target shield; full knockback |
| C8 Collision + fleet lifecycle | `ec680e6` | corrected solver; disable/repair/defeat state |
| C9 Live rewards, horde, archetypes | `951f133` | per-client horde everywhere; fleet-aware materialization; archetype binding |
| C10 Qualification and release audit | (this commit) | all gates; occurrence audit; final report |

## Validation results (C10 gates)

- `npx tsc --noEmit` — PASS.
- `npm run build` (client generators + vite + server esbuild) — PASS.
- `npm test` — 219/226 files PASS, 1667/1675 tests PASS.
- `npm run test:netcode` — PASS.
- `npm run test:progression` — PASS.
- `npm run test:horde` — PASS.
- `npm run test:lobby` — PASS.
- Focused fleet suites (tankProgression, tankRulesIsolation, weapon
  authority, local ack isolation, tankRelicsIsolation, tankIdentity,
  tankIdentityMarker, alliedCollision, friendlyCannon, xp shard ownership/
  renderer) — PASS.
- Playwright (headless Chrome): `e2e/fleet-identity-markers.spec.ts`
  (2 solo + 4 solo markers) and `e2e/fleet-two-solo.spec.ts` — 3/3 PASS.

### Remaining full-suite failures (documented pre-existing baseline)

Reproduced at the C0 baseline in an isolated worktree; none introduced by
the correction:

- `tests/predictor.test.ts`, `tests/predictorNetwork.test.ts`,
  `tests/jumpDash.test.ts` — legacy DriverPredictor replay expectations.
- `tests/baselineCharacterization.test.ts` — stale asset manifest
  characterization.
- `tests/demoRegression.test.ts` — stale demo golden fixture.
- `tests/monsterpack10/importer.test.ts` — missing user-local source ZIP.
- `tests/combat05/chargeScaling.test.ts` — known intermittent Double Barrel
  flake (failed 3/5 at C1 in an isolated worktree).

## Final occurrence audit

Audited patterns in `src/` (101 occurrences, comments excluded):

- `state.tank` / `state.turret` (~90): client presentation through the
  documented per-client local-tank projection (~45); horde director/spawn
  planner pressure anchors (~30, primary-tank legacy anchors; sector
  update/materialization is fleet-aware since C9); room qualification hooks
  (~6); legacy single-player paths (~10); documented progression/relic
  primary mirrors (~6). No fleet-critical gameplay logic reads the singular
  tank for multi-tank behavior.
- `fleet.tanks[0]` (6): `MatchRuntime` primary projections (`getTankId`/
  `primary`, documented), chest claimant fallback, primary progression
  mirror, and a null-safe enemy spawn-direction fallback (no mutation).
- `PlayerProgressionState` (3): the documented read-only mirror of the
  assigned tank's authoritative progression only.
- `addPlayerXp` (2): documented legacy adapters that route to the player's
  assigned tank.
- `pendingActionSeq` (9): the per-tank `WeaponSystem` field only (the
  match-global context field was removed in C1).
- `ctx.ownership.tankId` (2): the `pushEvent` temporary default and the
  legacy `weaponAttribution` fallback; weapon behaviors use explicit
  `WeaponFireContext` attribution.

## Definition-of-done status

Implemented: tank-owned progression and paired Split offers; per-tank
resolvers, relic projection/triggers, weapon context, identity colors, XP
shard lock/neutralize lifecycle, overhead markers, friendly cannon
damage/knockback, hardened allied collision, disabled/repair/defeat
lifecycle, per-client horde relevance, server-derived reward authority, and
archetype binding seams.

Tracked remainder (documented, not silently claimed): the classic relic-reveal
presentation still uses the legacy acknowledgement flow (authoritative relic
ownership and per-tank routing are complete); the full 8-layout browser
matrix from the correction plan is partially covered by the executed specs.
These are the only items not yet closed and are recorded in the phase
reports rather than hidden.

## Branch state

- Local branch `codex/ex-fleet-correction-long-horizon`; unmerged and
  unpushed.
- No RecoilCrewDS remote was added or modified.
- Working tree clean; all phase commits local.

## Phase reports

`docs/multiplayer-expansion/implementation-reports/correction/C0_…` through
`C9_…` plus this file. Durable state:
`docs/multiplayer-expansion/FLEET_EXPANSION_IMPLEMENTATION_STATE.md`.
