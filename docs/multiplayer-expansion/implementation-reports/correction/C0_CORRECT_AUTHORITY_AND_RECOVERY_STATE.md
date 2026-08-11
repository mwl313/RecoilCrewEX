# Correction C0 — Correct Authority and Recovery State

## Phase

C0 — Correct authority and establish recovery state.

## Starting state

- **Repository:** `mwl313/RecoilCrewEX` (verified remote; no RecoilCrewDS remote)
- **Base branch:** `codex/ex-fleet-expansion-long-horizon`
- **Correction branch:** `codex/ex-fleet-correction-long-horizon` (created from
  `8114a6b54bab2d22193b9551c65f540009f2adc3`)
- **Starting SHA:** `8114a6b54bab2d22193b9551c65f540009f2adc3`

## Scope

- Record that the previous expansion is not merge-ready.
- Establish the binding correction documents and authority hierarchy.
- Update durable implementation state to `CORRECTION REQUIRED`.
- Make **no gameplay change**.

## Work performed

1. Verified repository identity and remotes (`origin` →
   `https://github.com/mwl313/RecoilCrewEX.git` only).
2. Confirmed the worktree contained only the four new authoritative
   correction documents (untracked user work, preserved).
3. Created `codex/ex-fleet-correction-long-horizon` from the long-horizon
   branch; no history rewritten.
4. Read in full: Correction Design (1428 lines), Correction Implementation
   Plan (594 lines), Full Code Audit (2151 lines), original Fleet Expansion
   Design, and `docs/UI_DESIGN_SYSTEM.md`.
5. Updated `docs/multiplayer-expansion/FLEET_EXPANSION_IMPLEMENTATION_STATE.md`:
   - status → **CORRECTION REQUIRED**;
   - correction branch + correction start SHA recorded;
   - correction authority hierarchy added;
   - correction phase table (C0–C10) added;
   - milestone table de-duplicated and normalized (the audit's
     denominator complaint is acknowledged; all future reports record exact
     denominators).

## Files changed

- `docs/multiplayer-expansion/CODEX_CLI_IMPLEMENT_RECOILCREW_EX_FLEET_CORRECTION.md` (added, user-provided)
- `docs/multiplayer-expansion/RECOILCREW_EX_FLEET_CORRECTION_DESIGN.md` (added, user-provided)
- `docs/multiplayer-expansion/RECOILCREW_EX_FLEET_CORRECTION_IMPLEMENTATION_PLAN.md` (added, user-provided)
- `docs/multiplayer-expansion/RECOILCREW_EX_LONG_HORIZON_FULL_CODE_AUDIT.md` (added, user-provided)
- `docs/multiplayer-expansion/FLEET_EXPANSION_IMPLEMENTATION_STATE.md` (updated)
- `docs/multiplayer-expansion/implementation-reports/correction/C0_CORRECT_AUTHORITY_AND_RECOVERY_STATE.md` (added)

## Validation

- No gameplay/source files changed in C0.
- `git status` shows only documentation changes.
- Working tree otherwise clean.

## Exit criteria

- [x] Repository verified as RecoilCrewEX.
- [x] Correction branch created from the long-horizon branch.
- [x] Correction design, plan, audit, and CLI prompt committed.
- [x] Authority hierarchy recorded in the state file.
- [x] State names C1 as next phase.
- [x] No gameplay change.
- [x] Local commit created.

## Next phase

C1 — Remove dangerous identity fallbacks and scope protocol authority.

## Commit

See `git log -1` for the C0 commit SHA. Local only; unmerged and unpushed.
