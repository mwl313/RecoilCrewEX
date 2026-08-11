# Finalization F3 — Live Per-Tank Upgrade and Relic Rewards

## Phase

F3 — Rewards are tank-owned and passive; gameplay input is never suppressed.

## Starting state

- **Branch:** `codex/ex-fleet-correction-finalization-long-horizon`
- **Previous commit:** F2 (`6f0656f`).

## Scope

- Remove reward-specific global match-flow dependence (`upgradeSelection`,
  `relicOpening`, `relicSelection` are never set as shared match flow).
- Tank-owned passive relic reveal with finite auto-dismiss
  (minimum ~0.75 s, auto-dismiss ~3.0 s); no required acknowledgement.
- Layered input: the InputManager stays in the gameplay context; reward
  hotkeys (1/2/3) are read without clearing held movement/weapon state.
- Per-client `localRelicReveal` derived from the assigned tank.
- Concurrent rewards across tanks; Reward Guard unchanged.

## Work performed

### Server

- `TankRelicRevealState` on `TankProgressionState` (tank-owned, passive).
- `relicRevealMinimumDisplaySeconds` (0.75) and
  `relicRevealAutoDismissSeconds` (3.0) added to the chest-spawn policy
  schema + content; generated content pack updated by the build.
- `beginRelicReveal` writes the per-tank reveal; the team mirror is a
  derived primary-tank adapter only; no `matchFlow` reward states.
- `claimChest` no longer sets `relicOpening`; opening chests resolve by
  their own lifecycle deadline.
- `checkSelectionTimeout` auto-dismisses tank reveals at their deadline;
  `dismissTankRelicReveal` closes the chest, emits the resolved event, and
  clears the primary mirror.
- Legacy `acknowledgeProgressionRelic` / `skipProgressionRelic` are optional
  dismissal after the minimum display time (no role gate);
  `refreshRelicAcknowledgementGate` is a no-op (passive reveal).
- `openChest` no longer serializes on the legacy upgrade mirror (concurrent
  tank rewards allowed); world-level chest opening serialization remains.
- `startTankLevelUp` / `resolveTankLevelUp` / `advanceProgressionFlow` no
  longer change the shared match flow.

### Client

- `syncProgressionInputContext` always keeps the gameplay context; reward
  keys are read from the same frame without clearing `mgDown`,
  `secondaryDown`, charge, or driver edges.
- `localRelicReveal` threaded from the room snapshot; the overlay shows the
  per-tank reveal without the legacy `relicSelection` gate and reads it for
  optional dismissal / upgrade card data.
- `acknowledgeRelicPresentation` uses the per-tank reveal.

## Tests

- New `tests/fleet/liveRewards.test.ts` (3 tests): match flow stays playing
  while an upgrade offer and relic reveal are active (gameplay input still
  moves the tank); relic reveal auto-dismisses at the bounded deadline
  without acknowledgement; two tanks hold concurrent upgrade transactions
  while both move.
- Updated superseded flow assertions: `teamExperience`, `upgradeSelection`,
  `xpGrantRouting`, `liveUpgrades`, `progressionFlowQueue`,
  `networkProtocol`, `relicChestWorldIntegration` (match flow stays
  `playing`; rewards are verified on tank state), and `relicSelectionFlow`
  (passive reveal + auto-dismiss, optional ack, no role gate).

## Validation

- Focused: `tests/fleet/liveRewards.test.ts` — 3/3 PASS.
- Broader: fleet/progression/relics/horde/weapons/pickups/combat/netcode/
  lobby/presentation — 115 files, 749 tests PASS (only the known
  intermittent `chargeScaling` flake).
- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS; `src/generated/contentPack.generated.ts` updated
  with the reveal timing fields.
- `npm test` — 222/229 files PASS, 1682/1690 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake; no
  new regressions).

## Files changed

- `src/shared/progression/progressionSystem.ts`, `progressionTypes.ts`,
  `src/shared/fleet/state.ts`, `src/shared/content/schemas/progression.ts`,
  `content/relic-chest-spawn-policies/mainStage.json`,
  `src/generated/contentPack.generated.ts` (generated),
  `src/server/room.ts`, `src/client/app/gameClient.ts`,
  `src/client/progression/progressionOverlay.ts`.
- Tests: `tests/fleet/liveRewards.test.ts` (new) and the updated flow tests.

## Exit criteria

- [x] No reward-specific global match flow.
- [x] Tank-owned upgrade/relic reward state; concurrent rewards.
- [x] Layered input (gameplay context retained; 1/2/3 direct selection).
- [x] Relic reveal passive with finite auto-dismiss; no acknowledgement gate.
- [x] Per-client relic reveal from the assigned tank.
- [x] Reward Guard unchanged (2.0 s level-up / 2.5 s relic / 7.0 s rearm).
- [x] Typecheck/build green; no new regressions.

## Next phase

F4 — Netcode identity and protocol hardening.
