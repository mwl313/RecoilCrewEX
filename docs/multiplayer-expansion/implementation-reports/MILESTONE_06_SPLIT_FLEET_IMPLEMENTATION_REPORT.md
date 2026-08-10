# Milestone 06 — Multiple Split-Control Tanks Implementation Report

## Target milestone

M06 — Multiple Split-control tanks (per-tank Driver/Gunner netcode).

## Starting state

- **Branch:** `codex/ex-fleet-expansion-long-horizon`
- **Starting SHA:** `5732fd0` (M05 commit)
- **Ending SHA:** see commit section below.

## Scope

**In scope:** per-tank Driver relay; per-tank edge normalization; Gunner
relay filtering by tank id; per-tank clear-input routing; 4-player broadcast
fix; validation of split+solo, two-split, and split+two-solo compositions.

**Explicit non-scope:** personal XP (M07), live upgrades (M08), relics (M09),
archetypes (M10).

## Current-code audit findings (M06 scope)

- Driver relay was room-global: one `lastDriverRelayEdges` pair, and the
  relay was sent only to `room.gunner` without a tank id.
- `broadcast`/`sendSerialized` addressed only `room.driver`/`room.gunner`,
  so with four players (M05) players 3–4 never received start/snapshots/
  events — a silent 4-player break that the M06 e2e caught.
- Clear-input on disconnect cleared the primary tank only.
- Client relay handler accepted every relay regardless of the target tank.

## Design decisions made

1. **Per-tank relay identity.** `DriverInputRelayMessage` carries `tankId`;
   the server normalizes dash/jump edges per tank (`Map<TankId, edges>`) and
   sends the relay only to the gunner assigned to the same tank.
2. **Client relay filtering.** `NetworkStatePresenter.handleDriverRelay`
   ignores relays whose tank id differs from the client's authoritative tank
   (new `tankId()` presenter dep); `PredictionController.pushRelayInput`
   threads the tank id into the predictor records.
3. **Per-tank input clearing.** `MatchRuntime.clearDriverInput`/
   `clearGunnerInput` accept a tank id; disconnect paths clear the affected
   tank and reset only its relay edges.
4. **Four-player broadcasts (critical fix).** `broadcast`, `sendSerialized`,
   and `broadcastSerialized` iterate every connected player's client instead
   of the two seat slots; room teardown keys on `players.length === 0`.

## Files changed

- `src/server/room.ts` — per-tank relay edges/targets, per-tank clear,
  all-client broadcasts, player-count room cleanup.
- `src/shared/net/protocol.ts` — `tankId` on `DriverInputRelayMessage`.
- `src/shared/sim/matchRuntime.ts`, `src/shared/sim/match.ts` — per-tank
  clear-input routing.
- `src/client/app/networkStatePresenter.ts`,
  `src/client/app/predictionController.ts`, `src/client/app/gameClient.ts`,
  `src/client/main.ts` — relay filtering/threading by tank id.
- `tests/fleet/splitFleet.test.ts` (new), `e2e/fleet-two-crews.spec.ts` (new),
  `e2e/lobby-chat.spec.ts` (range-based burst assertion, documented).

## Schemas/protocol/content changes

- Protocol: additive `tankId` on the relay message (old relay consumers
  ignore it). No version bump.

## Compatibility adapters introduced/removed

- Removed: the room-global relay-edge pair and seat-only broadcasts.
- Introduced: none permanent; `room.driver`/`room.gunner` remain as lobby
  seat mirrors, not broadcast targets.

## Tests added

`tests/fleet/splitFleet.test.ts` (4):

- two split tanks with independent driver/gunner input and ownership;
- gunner actions route to the correct tank only;
- room-level relay isolation (driver A → gunner B only, driver C → gunner D
  only, with correct tank ids and edge normalization);
- mixed split+solo composition routes all three stations correctly.

`e2e/fleet-two-crews.spec.ts` (1): four browsers launch a TWO CREWS match
with correct per-client tank/station assignments, and each driver's input
moves only their own tank.

## Commands run and exact results

```text
tsc --noEmit                       → PASS
vitest run tests/fleet             → 37/37 PASS
npm test                           → 205/206 files pass; 1597/1606 tests pass
                                     (same pre-existing failures; no new)
npm run build                      → PASS (client + server)
playwright fleet-two-crews         → PASS (4 players, 2 split crews)
combined browser gates             → 9/9 PASS (excluding the documented
                                     pre-existing reconnect spec)
```

## Browser/manual qualification

- Four-browser two-crews slice: assignments, independent movement, and relay
  isolation verified end-to-end.
- Fleet lobby, two-solo slice, and classic lobby/netcode specs still pass.

## Performance/network evidence

- Broadcast now serializes per client (same message string for shared
  snapshots via `sendText` when supported); per-client horde blocks were
  already per-client in fleet mode.

## Known limitations

- `ctx.pendingActionSeq` remains a match-level seam for discrete action
  attribution (two tanks cannot fire in the same tick with cross-talk); it
  is per-tank in practice because weapon steps run sequentially, but a true
  per-tank slot lands with M08/M11 hardening.
- The 9 pre-existing unit failures and the pre-existing reconnect e2e
  failure remain tracked.

## Exit-criteria checklist (M06)

- [x] Driver relay generalized by TankId with per-tank edge normalization.
- [x] Gunner actions route by tank id (M01/M04 + M06 tests).
- [x] Split tank prediction: gunner filters relays to its own tank.
- [x] Two split crews launch and control correctly (browser e2e).
- [x] Mixed split+solo composition covered (unit test).
- [x] All-client broadcast fix (players 3–4 receive the match).
- [x] Local presentation suppression/correction paths preserved (netcode
  browser gate).
- [x] State file updated; report written; local commit created.

## Next milestone entry conditions

M07 — Personal kill attribution and XP. Entry condition: M06 commit exists on
`codex/ex-fleet-expansion-long-horizon`; working tree intentional.

## Commit

Milestone commit created locally on `codex/ex-fleet-expansion-long-horizon`;
see `git log -1` for the ending SHA. Branch left unmerged and unpushed.
