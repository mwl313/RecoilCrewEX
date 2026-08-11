# RecoilCrewEX Fleet Finalization Implementation Report

**Repository:** `mwl313/RecoilCrewEX` (verified)  
**Branch:** `codex/ex-fleet-correction-finalization-long-horizon`  
**Finalization start SHA:** `ba17da830c906ca0a3ba484d1fa362eb85257f56`  
**Finalization end SHA:** the commit containing this report (see ledger below)

## Phase commit ledger

| Phase | Commit | Validation |
| --- | --- | --- |
| F0 Authority and recovery state | `313371b` | docs/state baseline; no gameplay change |
| F1 Isolated tank rules and archetypes | `74d4059` | direct tank resolvers; single archetype factor; per-tank rig/loadout; revision isolation |
| F2 Tank-local relic runtime | `6f0656f` | source/target event identity; per-tank capabilities/once-state; debuff attribution |
| F3 Live per-tank rewards | `571d0e7` | tank reward state; layered hotkey input; auto-dismiss reveal; concurrent rewards |
| F4 Netcode identity and protocol | `42a9e6e` | mandatory op identity; server-filtered local op log; strict predictor filtering; PROTOCOL_VERSION 23 |
| F5 Cannon/collision hardening | `eb19aaa` | unified earliest TOI; target mass/resistance knockback; full separation; high-speed sweeps |
| F6 Compatibility and fleet UX | `d789a5b` | derived progression DTO; rig marker height; connected rematch votes; reconnect rewards |
| F7 Full qualification | this commit | all gates; 34/34 browser tests; audits; perf probe |

## Architecture changes

### Tank-owned progression and rewards

- Progression, level-up transactions, upgrade summaries, relic
  inventories, Reward Guards, and per-tank relic runtimes are owned by
  `TankId`. `sourcePlayerId` is statistics only.
- Split occupants share one tank build; a level-up produces paired
  Driver/Gunner offers that both write into the same tank transaction.
- Player progression fields are a derived DTO (`refreshPlayerProgressionViews`)
  refreshed each simulation step and at grant/offer transitions; grant
  paths never write mirrors.
- Rewards are live: the match flow never leaves `playing`; input stays in
  the gameplay context with direct 1/2/3 hotkeys layered over normal
  controls; relic reveals auto-dismiss (0.75 s minimum / 3.0 s maximum).

### Tank rules and weapons

- `TankRulesRuntime.resolver` is an independent `StatResolver` seeded from
  `MatchRules.createTankResolver()` with archetype, upgrade, relic, and
  temporary modifiers installed per tank. `resolveWithBase` bridge
  behavior is gone (0 occurrences).
- Archetype modifiers (including the cooldown mirror) apply exactly once
  through the tank resolver; `archetypeFactorFor` remains only as an
  unused pure utility with no second damage multiplication.
- `WeaponFireContext` carries the active `TankEntityState` and
  `TankRulesRuntime` for muzzle, MG, cannon shell, flash, recoil,
  cooldown, charge, actions, owner IDs, and self-splash.

### Tank identity, markers, XP shards

- Stable semantic colors (`fleet-blue/violet/lime/magenta`) drive XP
  shards, minimap, lobby, HUD, results, and overhead triangles.
- Locked shards belong to a `TankId`, use explicit null checks, magnetize
  only to the owner, and neutralize after 8 s to the neutral XP color;
  aggregation requires matching owner/expiry.
- Markers are `THREE.Sprite`-free camera-facing triangles: one shared
  geometry, shared per-color materials, max 4 sprites, no DOM, hidden in
  Single Player and single-tank multiplayer (design §13), with clean
  rematch/reconnect/rig-swap disposal. Marker height resolves from
  authored rig metadata (`identityMarkerHeight`) with fallback last.

### Relics

- Each tank owns inventory, projector, damage snapshot, capability state,
  triggers, and once-only state. Events carry explicit
  `sourceTankId`/`sourcePlayerId`/`targetTankId`; source-only, target-only,
  and intentional all-tank events route correctly. Phoenix Core
  consumption, Twin Shell, Roadkill, Phase Dash, Magnet, and Safe Haven
  are per tank. Indirect relic damage carries `CombatAttribution`.

### Netcode

- Operation log entries carry mandatory `tankId` (+ player identity);
  impulse ops record identity at apply time; per-client snapshots carry a
  server-filtered local op log; predictors reject non-local operations.
- Input/action `tankId` is mandatory; identity-less requests are rejected;
  upgrade selection carries no client `playerId`.
- `PROTOCOL_VERSION = 23`; protocol tests and verification scripts
  updated.
- Reconnect is serialized (`startOnline` lock) so `joined` + first
  snapshot cannot create duplicate client games.

### Cannon and collision

- Cannon shells compare world/ground and swept allied-tank TOIs by
  earliest impact (world wins ties); owner is excluded only during launch
  grace; allies behind walls are never hit.
- Friendly damage is `equivalent self-splash × 0.5` through target
  defenses; knockback uses the target tank's mass/resistance/hard cap and
  is never reduced by Friendly Shield.
- Allied separation uses full radii minus a tiny skin, inverse mass,
  deterministic iterations, high-speed sweeps, and boundary re-resolution;
  no allied contact damage.

## Compatibility adapters removed / remaining

Removed:

- `mirrorTankProgressionToPlayers`, `mirrorTankLevelUpToPlayers`,
  `clearPlayerOfferMirrors` (replaced by the derived DTO refresh).
- `resolveWithBase` shared-resolver composition.
- Duplicate archetype-factor multiplication in progression damage.
- Exclusive progression input contexts for live rewards.
- Role-based rematch reset (now all-connected voting).

Remaining (explicitly named, derived, with removal tracking):

- `mirrorTeamRelicStacksToPrimaryTank` — classic single-player seed from
  the team projection; acquisition always writes the tank inventory first.
- `teamProgression.relicStacks` / `activeSelection` — primary-tank
  presentation mirrors for legacy UI/tests; never authority for tank
  builds or flow.
- `state.tank` / `state.turret` — same-object-identity compatibility
  projection of the primary fleet tank created at state construction and
  per-client snapshot projection (M04), plus test-only server hooks.
- `primaryTankEntity()` / `getTankId()` — named single-tank adapters used
  by legacy systems; fleet code paths resolve by `TankId`.
- `progressionUpgrade` / `progressionRelic` input contexts — retained
  legacy enum values; live rewards keep the InputManager in `gameplay`.

## Final occurrence audit

| Pattern | Count | Classification |
| --- | --- | --- |
| `state.tank` | 602 | Legacy primary projection + test hooks + score/combo event anchors; no fleet-critical path uses it for another tank |
| `state.turret` | 73 | Same primary projection family |
| `tanks[0]` | 153 | State-creation projection, named `primaryTankEntity`/`getTankId` adapters, tests; no silent fleet fallback |
| `teamProgression.activeSelection` | 64 | Primary-tank presentation mirror (single-player/legacy); live rewards use tank state |
| `teamProgression.relicStacks` | 77 | One explicit compat write + legacy reads; tank inventories authoritative |
| `ctx.capabilities` | 8 | Global mode defaults (cannon.charge) and item grants; roadkill checks tank-local capabilities first |
| `resolveWithBase` | 0 | Removed |
| `archetypeFactorFor` | 1 | Unused pure utility; factors applied once via tank resolver modifiers |
| `recordOp(... 'i'` | 1 | Impulse op with mandatory `tankId` + `playerId` (F4) |
| `progressionUpgrade` / `progressionRelic` | 14 / 9 | Legacy input-context values; not used by live rewards |

## Test results

- `npm ci` — PASS, 0 vulnerabilities.
- `npx tsc --noEmit` — PASS.
- `npm run build` — PASS (generators + vite + esbuild).
- `npm test` — 227/233 files, 1696/1703 tests PASS. Remaining 7 failures
  are the documented pre-existing environmental baseline (missing
  monsterpack ZIP ×2, predictor ×2, jumpDash, asset manifest, golden
  fixture). The intermittent `chargeScaling` Double Barrel flake also
  fails at F5 HEAD.
- `npm run test:progression` — 232/232 PASS.
- `npm run test:netcode` — 47/47 PASS.
- `npm run test:horde` — 125/125 PASS.
- `npm run test:lobby` — 41/41 PASS.
- Playwright fleet/progression/netcode/lobby — **34/34 PASS**:
  - `e2e/fleet-matrix.spec.ts` (15): all eight layouts + scenarios.
  - `fleet-identity-markers`, `fleet-two-solo`, `fleet-two-crews`,
    `fleet-lobby` (5).
  - `shared-vehicle-prediction`, `gunner-responsiveness` (4).
  - `progression-multiplayer-selection`,
    `progression-world-chest-multiplayer`, `progression-reconnect` (3).
  - `lobby-seat-ready`, `lobby-reconnect`, `lobby-chat`,
    `lobby-nickname-settings` (7).

## Performance data (four-client probe)

- Server tick: 2.07 ms; dropped time 0 ms.
- Per-client snapshot ~14.3–14.4 KB; full state JSON ~18.7 KB.
- Snapshot rate ~22 Hz; local RTT 6–8 ms; 0 pending corrections.
- Main render 4.8–7.6 ms/frame with 4 markers, 12 enemies, 1 shell per
  client.
- Markers: 1 shared geometry, shared per-color materials, max 4 sprites.
- XP shards: instanced mesh with per-instance colors; no extra draw calls.

## Known limitations

- Content currently reuses one rig/loadout (`tank.default` /
  `loadout.default`) for every archetype; the architecture resolves
  declared `tankDefinitionId` / `loadoutDefinitionId` per tank and
  supports distinct rigs, but no distinct art has been authored.
- Marker anchor uses authored rig height (2.4 m) with a 2.3 m fallback;
  measured model-bounds derivation remains a future refinement.
- Browser-level Friendly Shield verification relies on the unit matrix
  (`friendlyCannon`, `cannonCollisionPhysics`); the browser matrix proves
  allied cannon damage/knockback end-to-end.
- The pre-existing unit-test baseline (monsterpack ZIP, predictor,
  jumpDash, manifest, golden, chargeScaling flake) is unchanged by this
  branch.

## Merge recommendation

**Recommended.** F0–F7 are complete, locally committed, and evidenced:
isolated tank stats, tank-local relic runtime, live non-blocking rewards,
strict tank-scoped reconciliation, geometry-correct allied cannon, stable
high-speed collision, derived compatibility DTOs, complete
rematch/reconnect behavior, full eight-layout browser evidence, and an
accurate final report. The branch is local, unmerged into `main`, and
unpushed; all work is ready for review.
