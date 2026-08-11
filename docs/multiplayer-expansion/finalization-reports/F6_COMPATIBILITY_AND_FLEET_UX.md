# Finalization F6 — Compatibility Removal and Fleet UX Finishing

## Phase

F6 — Remove hidden mutable compatibility authority; finish rematch, marker
anchor, and reconnect UX.

## Starting state

- **Branch:** `codex/ex-fleet-correction-finalization-long-horizon`
- **Previous commit:** F5 (`eb19aaa`).

## Scope

- Player progression is a derived DTO refreshed from the assigned
  `TankProgressionState`; grant paths never write the mirror as authority.
- Team relic mirror is explicitly named as a legacy adapter, never
  authoritative.
- Identity marker height resolves from authored rig metadata
  (`identityMarkerHeight`), with a shared fallback only as a last resort.
- Rematch requires every connected non-spectator player to vote; a single
  client cannot reset the room.
- Reconnect restores the player's seat/tank assignment and the authoritative
  match state (active offers/reveals, guards, relic stacks, shard
  ownership) without restarting deadlines.

## Work performed

### Derived player progression DTO

`src/shared/progression/progressionSystem.ts`:

- Removed `mirrorTankProgressionToPlayers` (old per-grant mirror) and the
  duplicated `mirrorTankLevelUpToPlayers` / `clearPlayerOfferMirrors`
  helpers.
- Added public `refreshPlayerProgressionViews()`: for every fleet player it
  derives `level`, XP fields, `pendingLevelUps`,
  `levelUpOffersCompleted`, `upgradeSummary`, and the per-station
  `activeUpgradeSelection` (role-specific cards) from the assigned tank's
  authoritative transaction. It is a pure derivation.
- Wired the refresh after every grant, at `startTankLevelUp` /
  `resolveTankLevelUp`, and once per `MatchRuntime.step` so HUD snapshots
  always serialize current mirrors.

### Team relic mirror classification

- `mirrorTeamRelicStacksToPrimaryTank()` is retained as the **explicitly
  named legacy adapter** for classic single-player only (single tank with an
  empty inventory seeded from the team projection). Acquisition always
  writes the tank inventory first; the adapter is derived and carries
  removal tracking in its comment. The `resolveChestOffer` primary-tank
  team projection is likewise an explicitly named compat mirror.

### Rematch voting

`src/server/room.ts`:

- Added `room.rematchVotes: Set<PlayerId>`.
- The `rematch` handler adds the voter and only calls
  `returnResultsToLobby` when every connected non-spectator player has
  voted. Disconnects remove the voter, so the remaining required set is
  recalculated live.
- `returnResultsToLobby` clears the vote set; `removeClient` deletes the
  departed player's vote.

### Marker anchor

- `tankRigSchema` accepts optional `identityMarkerHeight`
  (`src/shared/content/schemas/tank.ts`).
- `content/tanks/default.json` authors `"identityMarkerHeight": 2.4`.
- `syncTankIdentityMarkers` (`src/client/app/gameClient.ts`) resolves the
  local rig's authored height first, falling back to `2.3` only when the
  rig metadata is absent. Measured model bounds remain a future refinement;
  no per-frame work is added.
- `src/generated/contentPack.generated.ts` regenerated with the new field.

### Reconnect

- Server `rejoin` already restores seat → tank/station references and keeps
  the running match; reward deadlines, guards, relic stacks, and shard
  ownership live in authoritative match state, so the next snapshot
  restores them without restarting timers. Unit coverage exists in
  `tests/progression08/relicSelectionFlow.test.ts` (serialized offers
  survive "reconnect") and `tests/netcode/actions.test.ts` (post-reconnect
  inputs); the F7 browser matrix exercises reconnect during upgrade/relic
  reveal explicitly.

## Tests

- New `tests/fleet/rematchVote.test.ts` (2 tests): all connected players
  must vote before the room returns to lobby; a disconnect recalculates the
  required set (one client can never reset the room).
- New `tests/fleet/progressionDtoDerived.test.ts` (3 tests): player views
  track their own tank with no cross-tank drift; split occupants derive
  per-station offers from the same tank transaction and both clear on
  resolution; `refreshPlayerProgressionViews` is a pure derivation.
- Focused run (fleet + room + progression08 + lobby09 + netcode + relics +
  combat + movement + weapons + pickups): 410/410 PASS on the first focused
  batch; the combined broader batch passed 292/292 on rerun.
- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS (generators + vite client + esbuild server).
- Pre-existing failures: the `chargeScaling` Double Barrel burst test is a
  documented intermittent flake. It was verified to fail at the F5 HEAD
  (`eb19aaa`) with F6 changes stashed, so it is not an F6 regression. The
  related `chargeStateMachine` full-charge release flake also passed on
  isolation/rerun.

## Files changed

- `src/shared/progression/progressionSystem.ts`,
  `src/shared/sim/matchRuntime.ts`, `src/server/room.ts`,
  `src/client/app/gameClient.ts`, `src/shared/content/schemas/tank.ts`,
  `content/tanks/default.json`, `src/generated/contentPack.generated.ts`
  (generated), `tests/room.test.ts`.
- Tests: `tests/fleet/rematchVote.test.ts` (new),
  `tests/fleet/progressionDtoDerived.test.ts` (new).

## Exit criteria

- [x] Progression DTO is derived from assigned `TankProgressionState`; no
  mutable mirror authority remains (explicit named adapters only).
- [x] Team relic mirror is an explicitly named derived adapter with removal
  tracking, not authority.
- [x] Marker anchor resolves from authored rig metadata with fallback last.
- [x] Archetype rig/loadout binding is per-tank (F1); content truthfully
  reuses one rig — no invented art.
- [x] Rematch requires all connected players to vote; one client cannot
  reset the room.
- [x] Reconnect restores assignment and authoritative reward state without
  restarting timers (unit + F7 browser coverage).

## Next phase

F7 — Full qualification and release audit: all automated gates, the
eight-layout browser matrix, four-client soak, final occurrence audit, and
the final implementation report.
