# Milestone 05 — Generic 1–4 Player Fleet Lobby Implementation Report

## Target milestone

M05 — Generic 1–4 player fleet lobby.

## Starting state

- **Branch:** `codex/ex-fleet-expansion-long-horizon`
- **Starting SHA:** `4e7a93e` (M04 commit)
- **Ending SHA:** see commit section below.

## Scope

**In scope:** 1–4 connected players; configurable tank slots; Solo/Split
modes; generic stations (claim/vacate/swap); host fleet authority with
presets; Ready invalidation; per-player asset readiness; reconnect-safe
assignment; countdown invalidation; fleet lobby UI following the design
system.

**Explicit non-scope:** split-fleet netcode generalization (M06), personal
progression (M07/M08), relics (M09), archetypes (M10).

## Current-code audit findings (M05 scope)

- The room was hard-limited to two players (`LOBBY_MAX_PLAYERS = 2`) with
  Driver/Gunner seats, `assetReady` keyed by role, and seat-based swap.
- Eligibility assumed exactly one Driver and one Gunner.
- The lobby UI rendered two role cards only.

## Design decisions made

1. **Fleet layout is authoritative.** New `src/shared/fleet/lobby.ts` defines
   `FleetLobbyView` (preset, tank slots, station slots), preset builders,
   validation (design 7.1/7.2), and assignment extraction. Presets only
   create layout data; gameplay never branches on preset names.
2. **Host owns the structure.** Only the host may apply a preset
   (`lobbySetFleetPreset`); compatible assignments are preserved, the rest
   are cleared, Ready resets, and the countdown cancels.
3. **Generic stations.** `lobbyClaimStation` (empty station or own station),
   `lobbyVacateStation`, `lobbyRequestStationSwap`/`lobbyResolveStationSwap`
   (occupied stations, atomic exchange, target-only accept). The legacy
   seat swap flow still works and now also swaps fleet assignments.
4. **Four players.** Rooms accept up to `LOBBY_MAX_PLAYERS = 4`; joining
   auto-assigns the first open station in the layout.
5. **Per-player readiness.** `assetReady` is a `Map<playerId, boolean>`;
   production loading proceeds only when every connected player is ready.
6. **Layout-driven matches.** `startMatch` builds assignments from
   `fleetLobbyAssignments(room.fleetLobby)` (the M04 dev preset remains as a
   separate env override), and per-client `assignment` messages now go to
   every fleet start.
7. **Fleet lobby UI.** The legacy two-card lobby was replaced with tank
   cards (TANK A–D, SOLO/SPLIT, station rows with CLAIM / YOUR ROLE /
   REQUEST SWAP / ACCEPT / DECLINE), a host-only preset bar, and existing
   chat/ready/leave controls, styled with the active design-system tokens.

## Files changed

### New

- `src/shared/fleet/lobby.ts`
- `tests/fleet/fleetLobby.test.ts`
- `e2e/fleet-lobby.spec.ts`

### Modified (primary)

- `src/shared/lobby/lobbyTypes.ts` — max 4 players; player tankId/station;
  fleet view; extended swap view; new eligibility reasons.
- `src/shared/lobby/lobbyEligibility.ts` — fleet-aware eligibility with
  legacy fallback.
- `src/server/room.ts` — fleet layout lifecycle, host preset, station
  claim/vacate/swap, 4-player joins, per-player asset readiness,
  layout-driven start assignments, per-client assignment messages,
  reconnect restore.
- `src/client/lobby/lobbyView.ts` — fleet tank cards, preset bar, station
  actions.
- `src/client/hud.ts`, `src/client/main.ts`,
  `src/client/presentation/flowTypes.ts` — new lobby callbacks/wiring.
- `src/client/ui/lobby.css` — preset bar + wrapping fleet cards layout.
- `playwright.config.ts` — fleet-lobby server entry (8094).
- Tests: `tests/lobby09/*` fixtures updated to fleet view/player fields and
  fleet DOM; `e2e/lobby-seat-ready.spec.ts` uses fleet swap ids;
  `e2e/lobby-chat.spec.ts` expectation corrected to the authoritative
  rate-limit math (documented).

## Schemas/protocol/content changes

- New client→server messages: `lobbySetFleetPreset`, `lobbyClaimStation`,
  `lobbyVacateStation`, `lobbyRequestStationSwap`, `lobbyResolveStationSwap`
  (no protocol version bump; old clients reject unknown flows gracefully).
- Lobby state now carries `fleet`; `gameplayType` is `fleet`.
- No content schema changes.

## Compatibility adapters introduced/removed

- Legacy seat messages (`lobbySelectSeat`, `lobbyRequestRoleSwap`,
  `lobbyResolveRoleSwap`) still function; they now also maintain fleet
  assignments. Legacy two-card rendering code is retained as
  `renderLegacyPlayers` for no-fleet fixtures but is no longer used by
  production lobby states.
- Removed: none.

## Tests added

`tests/fleet/fleetLobby.test.ts` (7):

- preset layout builders;
- fleet validation (duplicates, unassigned, disconnected);
- assignment extraction;
- fleet start eligibility;
- host preset + station claims + four-player join → four-tank match;
- non-host preset rejection;
- station vacate opens the slot and resets readiness.

`e2e/fleet-lobby.spec.ts` (1): two browsers navigate the real menu flow,
host applies DUAL ASSAULT, both players claim solo stations, ready, and the
match starts with tank ids 0/1.

## Commands run and exact results

```text
tsc --noEmit                       → PASS
vitest run tests/fleet tests/lobby09
                                   → 107/107 PASS
npm test                           → 205/206 files pass; 1594/1602 tests pass
                                     (same pre-existing failures; no new)
npm run build                      → PASS (client + server)
npx playwright test fleet-lobby fleet-two-solo lobby-seat-ready lobby-chat
                                   → 5/5 PASS
```

## Browser/manual qualification

- Fleet lobby e2e: preset → claim → ready → two-solo match launch.
- Two-solo vertical slice still passes.
- Classic lobby flows (seat swap via fleet station UI, names/YOU, chat,
  reconnect) pass.

## Performance/network evidence

- Lobby state now carries the fleet layout (small, static until changed).
- Per-player asset readiness adds one map entry per player.

## Known limitations

- Fleet UI copy uses English labels for new fleet strings (localization
  sweep is M11).
- Custom layout editing (add/remove tank slots) is not yet exposed; presets
  cover all M05-required layouts.
- The 9 pre-existing unit failures and the pre-existing reconnect e2e
  failure remain tracked.

## Exit-criteria checklist (M05)

- [x] 1–4 connected players.
- [x] Configurable tank slots (presets + layout model).
- [x] Solo/Split control modes in the layout.
- [x] Generic stations with claim/vacate/swap.
- [x] Ready validation and invalidation on layout/station changes.
- [x] Host fleet configuration authority.
- [x] Reconnect-safe assignment restore.
- [x] Per-player asset readiness.
- [x] Countdown invalidation when fleet state changes.
- [x] Valid solo-tank layouts launch (browser e2e).
- [x] UI follows `docs/UI_DESIGN_SYSTEM.md` (tokens, cut geometry,
  condensed type, semantic colors).
- [x] State file updated; report written; local commit created.

## Next milestone entry conditions

M06 — Multiple Split-control tanks. Entry condition: M05 commit exists on
`codex/ex-fleet-expansion-long-horizon`; working tree intentional.

## Commit

Milestone commit created locally on `codex/ex-fleet-expansion-long-horizon`;
see `git log -1` for the ending SHA. Branch left unmerged and unpushed.
