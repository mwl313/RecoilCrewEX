# Finalization F0 — Authority and Recovery State

## Phase

F0 — Add the finalization design/audit, recover state, capture the baseline,
and make no gameplay change.

## Starting state

- **Repository:** `mwl313/RecoilCrewEX` (verified; no RecoilCrewDS remote)
- **Source branch:** `codex/ex-fleet-correction-long-horizon`
- **Finalization branch:** `codex/ex-fleet-correction-finalization-long-horizon`
  (created from `ba17da830c906ca0a3ba484d1fa362eb85257f56`)
- **Baseline SHA:** `ba17da830c906ca0a3ba484d1fa362eb85257f56`

## Scope

- Preserve the three untracked user-provided finalization documents.
- Change durable implementation state from misleading completion to
  `FINALIZATION REQUIRED`.
- Record the finalization authority hierarchy, phase table, baseline SHA,
  and known pre-existing/environmental failures.
- Create the finalization report directory.
- No gameplay change in F0.

## Work performed

1. Verified repository identity and remotes (`origin` →
   `https://github.com/mwl313/RecoilCrewEX.git` only).
2. Confirmed the worktree contained only the three new authoritative
   finalization documents (untracked user work, preserved):
   - `CODEX_CLI_DEEPSEEK_FLASH_FLEET_FINALIZATION_PROMPT.md`
   - `RECOILCREW_EX_FLEET_FINALIZATION_DESIGN.md`
   - `RECOILCREW_EX_CORRECTION_PROGRESS_AUDIT.md`
3. Created `codex/ex-fleet-correction-finalization-long-horizon` from
   `ba17da8`; no history rewritten, nothing discarded.
4. Read in full: Finalization Design (986 lines), Progress Audit
   (338+ lines), `docs/UI_DESIGN_SYSTEM.md` executable contract, plus the
   correction design/plan and implementation reports from the correction
   run.
5. Updated `docs/multiplayer-expansion/FLEET_EXPANSION_IMPLEMENTATION_STATE.md`:
   - status → **FINALIZATION REQUIRED**;
   - finalization branch + start SHA;
   - finalization authority hierarchy;
   - finalization phase table (F0–F7);
   - overall finalization goal recorded.

## Baseline test/build evidence (F0)

Reproduced during the C10 correction gate immediately before this branch:

- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS.
- `npm test` — 219/226 files PASS, 1667/1675 tests PASS.
- `npm run test:netcode` — PASS.
- `npm run test:progression` — PASS.
- `npm run test:horde` — PASS.
- `npm run test:lobby` — PASS.
- Playwright correction gate — 3/3 PASS (`fleet-identity-markers` 2/2,
  `fleet-two-solo` 1/1).

### Known pre-existing/environmental failures (not caused by finalization)

- `tests/predictor.test.ts`, `tests/predictorNetwork.test.ts`,
  `tests/jumpDash.test.ts` — legacy DriverPredictor replay expectations.
- `tests/baselineCharacterization.test.ts` — stale asset manifest
  characterization.
- `tests/demoRegression.test.ts` — stale demo golden fixture.
- `tests/monsterpack10/importer.test.ts` — missing user-local source ZIP.
- `tests/combat05/chargeScaling.test.ts` — known intermittent Double Barrel
  flake (verified pre-existing in an isolated worktree).

## Files changed

- `docs/multiplayer-expansion/CODEX_CLI_DEEPSEEK_FLASH_FLEET_FINALIZATION_PROMPT.md`
  (added, user-provided)
- `docs/multiplayer-expansion/RECOILCREW_EX_FLEET_FINALIZATION_DESIGN.md`
  (added, user-provided)
- `docs/multiplayer-expansion/RECOILCREW_EX_CORRECTION_PROGRESS_AUDIT.md`
  (added, user-provided)
- `docs/multiplayer-expansion/FLEET_EXPANSION_IMPLEMENTATION_STATE.md`
  (updated)
- `docs/multiplayer-expansion/finalization-reports/F0_AUTHORITY_AND_RECOVERY_STATE.md`
  (added)

## Exit criteria

- [x] Branch identity safe; no RecoilCrewDS remote.
- [x] Documentation authority clear (finalization > correction > audit).
- [x] Baseline SHA and test/build evidence recorded.
- [x] Known pre-existing/environmental failures recorded.
- [x] Finalization report directory created.
- [x] State names F1 as next phase.
- [x] Local F0 commit created; unmerged and unpushed.

## Next phase

F1 — Truly isolated tank rules and archetype resolution.
