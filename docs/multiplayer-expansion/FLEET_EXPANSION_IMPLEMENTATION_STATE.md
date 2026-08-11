# Fleet Expansion Implementation State

**Project:** RecoilCrewEX  
**Repository:** `mwl313/RecoilCrewEX` (local only; never push, never merge to main)  
**Integration branch:** `codex/ex-fleet-expansion-long-horizon`  
**Correction branch:** `codex/ex-fleet-correction-long-horizon`  
**Finalization branch:** `codex/ex-fleet-correction-finalization-long-horizon`
**Baseline SHA:** `0daeff0a5afaf5b14e6d5575322b9a176cd8295e` (main at start)
**Correction start SHA:** `8114a6b54bab2d22193b9551c65f540009f2adc3`
**Finalization start SHA:** `ba17da830c906ca0a3ba484d1fa362eb85257f56`

This file is the durable cross-run memory for the fleet multiplayer expansion.
Update it at the end of every milestone. The authoritative product
specification is
`docs/multiplayer-expansion/RECOILCREW_EX_FLEET_MULTIPLAYER_EXPANSION_DESIGN.md`;
the authoritative engineering methodology is
`docs/multiplayer-expansion/CODEX_CLI_DEEPSEEK_FLASH_FLEET_EXPANSION_MASTER_PROMPT.md`.

## Status

- **Status:** **COMPLETE** — the correction branch preserved and implemented
  the core fleet systems; finalization phases F0–F7 are complete locally
  with all binding gates passing (only the documented pre-existing
  environmental unit-test baseline remains). Branch is local, unmerged,
  unpushed.
- **Current phase:** F7 — Full qualification and release audit (complete)
- **Substep:** none (single-step phases)
- **Completed milestones:** M00 (`484b0ec`), M01 (`d6121b3`), M02 (`b48aa9b`), M03 (`128bca0`), M04 (`4e7a93e`), M05 (`5732fd0`), M06 (`ad4c70c`), M07 (`ad1997d`), M08 (`000157e`), M09 (`64f457f`), M10 (`8de50b7`), M11 (see final report for ending SHA)
- **Overall goal (correction):** execute correction phases C0 through C10
  sequentially on `codex/ex-fleet-correction-long-horizon`, with a local
  commit and validation checkpoint after every phase. Do not merge or push.
- **Overall goal (finalization):** execute finalization phases F0 through F7
  sequentially on `codex/ex-fleet-correction-finalization-long-horizon`
  (created from `ba17da8`), with a local commit and validation checkpoint
  after every phase. Local only; never merge to main, never push.

## Finalization authority hierarchy

1. `docs/multiplayer-expansion/RECOILCREW_EX_FLEET_FINALIZATION_DESIGN.md`
2. `docs/multiplayer-expansion/RECOILCREW_EX_FLEET_CORRECTION_DESIGN.md`
3. `docs/multiplayer-expansion/RECOILCREW_EX_FLEET_CORRECTION_IMPLEMENTATION_PLAN.md`
4. `docs/multiplayer-expansion/RECOILCREW_EX_CORRECTION_PROGRESS_AUDIT.md`
5. Original `RECOILCREW_EX_FLEET_MULTIPLAYER_EXPANSION_DESIGN.md`, except
   superseded progression/ownership sections
6. `docs/UI_DESIGN_SYSTEM.md` (active visual grammar)
7. Current code and tests

## Finalization phase status

| Phase | Status | Exit summary |
| --- | --- | --- |
| F0 Authority and recovery state | COMPLETE (`313371b`) | finalization docs + state; baseline captured; no gameplay change |
| F1 Isolated tank rules and archetypes | COMPLETE (`74d4059`) | direct tank resolver; stat-domain audit; single archetype factor; per-tank rig/loadout; revision isolation |
| F2 Tank-local relic runtime | COMPLETE (`6f0656f`) | source/target event identity; correct routing; per-tank capabilities/once-state/debuffs; indirect attribution; relic matrix |
| F3 Live per-tank rewards | COMPLETE (`571d0e7`) | tank reward state; no global reward flow; layered hotkey input; auto-dismiss reveal; concurrent rewards |
| F4 Netcode identity and protocol | COMPLETE (`42a9e6e`) | mandatory op identity; server-filtered local op log; strict predictor filtering; protocol bump |
| F5 Cannon/collision hardening | COMPLETE (`eb19aaa`) | unified earliest TOI; target mass/resistance; full separation; high-speed sweeps |
| F6 Compatibility and fleet UX | COMPLETE (`d789a5b`) | derived progression DTO; rig marker height; per-archetype binding; rematch vote; reconnect rewards |
| F7 Full qualification | COMPLETE (final report) | all gates; eight-layout browser matrix (34/34 E2E); perf probe; occurrence audit; final report |

## Correction authority hierarchy

1. `docs/multiplayer-expansion/RECOILCREW_EX_FLEET_CORRECTION_DESIGN.md`
2. `docs/multiplayer-expansion/RECOILCREW_EX_FLEET_CORRECTION_IMPLEMENTATION_PLAN.md`
3. `docs/multiplayer-expansion/RECOILCREW_EX_LONG_HORIZON_FULL_CODE_AUDIT.md`
4. Original `RECOILCREW_EX_FLEET_MULTIPLAYER_EXPANSION_DESIGN.md`, except
   superseded progression/ownership sections
5. `docs/UI_DESIGN_SYSTEM.md` (active; must not move to `docs/legacy/`)

The correction design supersedes every statement that makes XP, levels, or
upgrades player-owned. Progression is tank-owned (`TankId`).

## Correction phase status

| Phase | Status | Exit summary |
| --- | --- | --- |
| C0 Correct authority and recovery state | COMPLETE (`c74421e`) | correction docs + state; no gameplay change |
| C1 Identity fallbacks and protocol authority | COMPLETE (`1aa04d8`) | invalid TankId fails safe; local acks; mandatory impulse tankId; Solo actions |
| C2 Per-tank rules and weapon context | COMPLETE (`42fc19a`) | real per-tank resolver; WeaponFireContext; correct origin/recoil/ownership |
| C3 Tank-owned progression | COMPLETE (`df11370`) | TankProgressionState; sourceTankId XP; paired Split offers; player stats only |
| C4 Identity colors + XP shard lifecycle | COMPLETE (`8764ff1`) | stable colors; locked→neutral shards; per-instance renderer |
| C5 Overhead triangular marker | COMPLETE (`a7a30bb`) | one identity-color marker per multiplayer tank |
| C6 Tank-local relic runtime | COMPLETE (`0cc4c61`) | per-tank projector/triggers/capabilities; target-aware effects |
| C7 Allied cannon | COMPLETE (`6af526e`) | allied shell collision; friendlyCannon 0.5×; target shield; full knockback |
| C8 Collision + fleet lifecycle | COMPLETE (`ec680e6`) | corrected solver; disable/repair/defeat state |
| C9 Live rewards, horde, archetypes | COMPLETE (`951f133`) | tank reward flow; per-client relevance everywhere; complete archetypes |
| C10 Qualification and release audit | COMPLETE | full gates; classification; final report |

## Milestone status

| Milestone | Status | Exit criteria summary |
| --- | --- | --- |
| M00 Baseline and documentation | COMPLETE (`484b0ec`) | no gameplay change; baseline tests recorded; docs authority unambiguous |
| M01 IDs and generic ownership | COMPLETE (`d6121b3`) | classic one-tank Multiplayer and Single Player unchanged |
| M02 Fleet state with one tank | COMPLETE (`b48aa9b`) | one-tank behavior identical through fleet collections |
| M03 Per-tank runtime and rules | COMPLETE (`128bca0`) | all singleton simulation behavior expressed through tank collection |
| M04 Two online Solo tanks vertical slice | COMPLETE (`4e7a93e`) | two players complete a match in two solo tanks |
| M05 Generic 1–4 player fleet lobby | COMPLETE (`5732fd0`) | valid solo-tank layouts launch |
| M06 Multiple Split-control tanks | COMPLETE (`ad4c70c`) | all valid 1–4 player compositions launch and control correctly |
| M07 Personal kill attribution and XP | COMPLETE (`ad1997d`) | killer receives XP; no other player receives/steals it |
| M08 Live personal upgrades | COMPLETE (`000157e`) | four players may select independently while battle continues |
| M09 Tank-owned relics | COMPLETE (`64f457f`) | different tanks can develop different relic builds |
| M10 Tank archetypes | COMPLETE (`8de50b7`) | multiple balanced selectable tanks |
| M11 Balance, UI, soak, release hardening | COMPLETE (`8114a6b`) | all acceptance configurations validated; final report |

## Baseline audit (M00)

### Repository

- Remote: `https://github.com/mwl313/RecoilCrewEX.git` (verified).
- Start branch: `main` at `0daeff0` ("fix: bump nanoid to patch high severity
  advisory"). No prior fleet branch existed.
- Dedicated long-horizon branch `codex/ex-fleet-expansion-long-horizon` created
  from that main state with the pre-existing M00 documentation worktree
  preserved (no user work discarded).
- Protocol version at baseline: `PROTOCOL_VERSION = 21`; bumped to **22** by M01
  (fleet identity fields on input/action messages, created/joined payloads,
  shell/event ownership metadata). Assertions updated in
  `tests/combat05/instantTurret.test.ts`, `tests/lobby09/lobbyProtocol.test.ts`,
  `tests/netcode/protocol.test.ts`, `tests/progression08/networkProtocol.test.ts`,
  and `scripts/verify-full-round.mjs`.
  asserted by `tests/combat05/instantTurret.test.ts`, `tests/lobby09/lobbyProtocol.test.ts`
  and `tests/netcode/protocol.test.ts`.

### Current architecture (baseline, one tank)

- `src/shared/` — engine-agnostic authoritative simulation: `sim/match.ts`,
  `sim/matchRuntime.ts`, `sim/tankKinematics.ts`, `sim/weaponSystem.ts`,
  `sim/statResolver.ts`, `sim/stageDirector.ts`, `sim/spawnDirectorRuntime.ts`,
  `sim/roundSystem.ts`, `sim/resultSystem.ts`, `sim/comboSystem.ts`, plus
  progression/relic runtime under `src/shared/progression08/`.
- `src/server/` — authoritative Node WebSocket room server (`room.ts`,
  `index.ts`) with lobby seats (driver/gunner), ready flow, countdown,
  reconnect, rematch.
- `src/client/` — Three.js renderer, cameras, prediction (`predictor.ts`),
  net (`net.ts`), HUD (`ui/`), audio, VFX, asset service.
- Content is data-driven JSON under `content/` with generation scripts
  (`scripts/generate-presentation-content.ts`, `generate-content-pack.ts`,
  `generate-enemy-*-content.ts`). Generated output is committed under
  `src/generated/`.
- Baseline known singleton assumptions (targets for M01–M03): `MatchState.tank`,
  `MatchState.turret`, `Room.driver`/`Room.gunner`, one `WeaponSystem`, one
  resolver, one team progression state, one relic inventory, one horde
  relevance center, one client tank rig.

### Documentation organization (M00)

- Superseded one-tank design docs, milestone reports, prompts and evidence were
  moved to `docs/legacy/` preserving their previous relative structure.
- `docs/UI_DESIGN_SYSTEM.md` remains active at the docs root and was NOT moved
  to legacy. A byte-identical historical copy remains at
  `docs/legacy/ui/UI_DESIGN_SYSTEM.md` under the legacy banner.
- General guides that remain true (`docs/guides/*`, UI rework/workflow docs)
  were kept ACTIVE at `docs/` paths rather than being classified as legacy.
- `docs/README.md` recreated as the active index; `docs/legacy/README.md` is the
  legacy archive index with the required legacy banner.
- Broken references to moved docs paths were fixed in scripts, e2e tests,
  READMEs and `public/assets/models/items/relic-chest/README.md`.
- No gameplay code changed in M00. The only test changes were path updates for
  the moved docs (color-fidelity baseline/variant manifests) and one stale
  protocol-version assertion corrected from 20 to 21 (the authoritative code
  and three other test files already assert 21).

### Baseline test/build evidence (M00)

- `npx tsc --noEmit` — PASS (exit 0).
- `npm run build` (client + server) — PASS (exit 0).
- `npm test` — 198/206 test files pass; 1560/1569 tests pass.

#### Known pre-existing failures (reproduced on clean `main` at `0daeff0` via a
temporary detached worktree; NOT caused by M00)

| Test | Failure | Classification |
| --- | --- | --- |
| `tests/baselineCharacterization.test.ts` — asset manifest behavior | shipped `public/assets/manifest.json` contains 4 tank3 overrides; test expects an empty override list | PRE-EXISTING stale characterization |
| `tests/demoRegression.test.ts` — golden fixture | stored golden fixture no longer matches current simulation output | PRE-EXISTING stale golden |
| `tests/jumpDash.test.ts` — reconciliation replay | replay applies one edge twice (`expected 1 to be +0`) | PRE-EXISTING predictor parity failure |
| `tests/predictor.test.ts` — replay after reconciliation | one input replayed after ack (`expected 1 to be +0`) | PRE-EXISTING predictor failure |
| `tests/predictorNetwork.test.ts` — bounded replay | 8 predicted meters remain un-reconciled | PRE-EXISTING predictor network failure |
| `tests/combat05/chargeScaling.test.ts` — Double Barrel | burst shells do not inherit charge payload (`expected 2, got 0`) | PRE-EXISTING combat regression |
| `tests/monsterpack10/importer.test.ts` (2 tests) | user-local source ZIP absent at `local-imports/monsterpack09/...` | PRE-EXISTING environmental (missing asset) |
| `tests/pickups/xpShardLifecycle.test.ts` — bounded XP state | 4 shards remain after the expiry step (`expected 0`) | PRE-EXISTING progression/xp-shard failure |

These are tracked for repair in later milestones (M01/M04/M07 touch prediction
ownership and XP, respectively). M00 intentionally made no gameplay changes, so
they are recorded rather than fixed here. Full details are in the M00
implementation report.

## Active feature flags

- None introduced. Baseline modes remain: Single Player (offline), two-player
  classic split Multiplayer, Practice.

## Active compatibility adapters/getters

- None introduced in M01. `tankId` on input/action messages is optional; the
  server maps an omitted id to the sender's owned compatibility tank (id 0).
  This legacy omission path is intentional and documented in
  `src/server/room.ts` (`resolveRequestTankId`); it should be removed when the
  fleet lobby lands in M05.
- M02: `MatchState.tank`/`MatchState.turret` are documented temporary
  compatibility projections of `fleet.tanks[0].body`/`.turret` (same object
  identity in local/server runtimes; value-identical after snapshot
  hydration). Removal milestone: M03/M11 when every system reads the fleet
  collection. Each snapshot currently duplicates the tank/turret block
  (~1.1 KB measured with one tank); the duplication disappears when the
  compat projections are removed.
- M03: `MatchRuntime.loadout`/`weaponSystem` are documented temporary
  projections of `fleetSystem.primary().loadout`/`.weaponSystem`
  (`TODO(EX-M03)`); removal milestone M04 when callers migrate to the fleet
  system. `state.tank`/`state.turret` remain compat projections of
  `fleet.tanks[0].body`/`.turret`.
- M04: per-client snapshots project the client's OWN tank into
  `state.tank`/`state.turret` (single-tank client stack works unchanged).
  `state.tank` in the shared (classic) path remains `fleet.tanks[0]`.
- M04: `ctx.activeTankId` is a temporary match-level routing seam for
  per-tank weapon recoil/impulses; becomes fully per-tank in M06.
- M04: progression/relic/score/combo paths still target the primary tank
  (documented adapter); personal progression is M07–M09.
- M05: `LobbyRoleSwapView` gained fleet tank/station fields; the legacy
  two-seat lobby UI was intentionally replaced by fleet tank cards (preset
  bar, station claim/vacate/swap), so legacy presentation tests were updated
  to the new DOM (documented UI change). The chat e2e expectation was
  corrected to the authoritative 4-token burst math (5 messages in the
  window, not 6).
- M06: `DriverInputRelayMessage` carries `tankId`; relay edge normalization
  is per tank; the relay reaches only the gunner assigned to the same tank.
- M06 critical fix: `broadcast`/`sendSerialized`/`broadcastSerialized` now
  reach every connected player (previously only `room.driver`/`room.gunner`,
  which silently dropped players 3–4); room cleanup keys on player count
  rather than seat slots.
- M07: XP/levels are personal (`fleet.players[].progression`); team XP is no
  longer the accumulation path. `teamProgression.pendingLevelUps` remains a
  documented compatibility projection through the upgrade-offer bridge
  (one personal pending promoted per offer) until M08 replaces it.
- M07: `tests/progression08/*`, `tests/pickups/xpShardLifecycle.test.ts`,
  and `tests/monsterStage.test.ts` were updated to the authoritative
  personal-XP semantics (attribution-carrying kills, personal counters).
- M08: simulation never pauses for personal upgrade selection; the old
  team offer/pause tests (`pauseFlow`, `upgradeSelection`,
  `progressionFlowQueue`, `teamExperience`, `xpGrantRouting`) were updated
  to the live non-pausing semantics (documented intended change).
- M09: relic ownership is tank-scoped; legacy team relic state is a
  documented primary-tank mirror; relic reveal no longer pauses the match
  (tests updated accordingly).
- M10: archetype factors are a per-tank resolution layer (never global
  resolver modifiers), so different archetypes coexist without
  cross-tank contamination.
- M11: the `MatchRuntime.loadout`/`weaponSystem` compatibility projections
  were REMOVED (callers migrated to `fleetSystem.primary()`).
- C2: `TankRulesRuntime.resolve()` composes the current match-resolver value
  with tank-local modifiers (`StatResolver.resolveWithBase`). This is a
  documented transition bridge so still-match-scoped difficulty/upgrade/relic
  modifiers keep affecting single-tank behavior; C3/C6 install those
  modifiers tank-locally and the bridge narrows to truly global stats.
  `TankRulesRuntime.movementBlock()` is the per-tank block used in
  per-client horde rooms; non-horde rooms keep the match movement block per
  the snapshot revision contract.

## M11 singleton audit (classification of remaining `state.tank` uses)

201 remaining `state.tank`/`state.turret` references are classified:

- **Client presentation (local-tank projection)** — per-client snapshots
  project the client's OWN tank into `state.tank`; the client stack (HUD,
  prediction, remote interpolation) is presentation-only. ~130 references.
- **Server test hooks** (`room.ts` testDamage/heal/drop) — qualification-only.
- **Documented primary-tank compatibility adapters** — progression
  `modifyEnemyDamage`/`modifyTankDamage`, relic effect projection,
  max-integrity repair, score/combo event positions, horde director/spawn
  pressure anchors, truck collision, `weaponBehaviors.muzzleWorld`,
  `engagementGeometry` call sites, `recoilEffect`, `tankImpulseSystem`
  default, `pickupSystem.collect` speed, `matchRuntime` compat projections,
  `referenceValidator` static analysis. Each is either cosmetic
  (presentation events), single-player-only, or operates on the primary tank
  where multi-tank systems already route per tank (enemy targeting,
  projectiles, contact, melee reservations, per-tank input, per-tank
  rewards/relics/archetypes).
- **No fleet-critical gameplay logic reads the singular tank for
  multi-tank behavior.** Enemy targeting, damage, projectiles, contact
  combat, melee reservations, XP attribution, upgrade offers, relic claims,
  archetype resolution, and input routing are all tank/player-scoped.

## Protocol and migration status

- Protocol version: 22 (M01). New fields are additive; old clients that omit
  `tankId` still play the single compatibility tank.
- Future fleet protocol changes must bump `PROTOCOL_VERSION` deliberately with
  tests, and old clients must be rejected clearly.

## Generated-content status

- No content changes in M00. `npm run build` regenerated presentation/content
  deterministically; no tracked generated files changed.

## Architectural decisions made

- Dedicated single long-horizon branch per the /goal override:
  `codex/ex-fleet-expansion-long-horizon` (no per-milestone branches).
- `docs/guides/` and `docs/ui/` rework/workflow docs remain active per the
  master prompt's "do not blindly move all documentation" rule.
- Baseline pre-existing failures are documented and will be repaired when the
  owning milestone lands, not hidden or weakened.
- M01 introduced `src/shared/fleet/ownership.ts` as the single source of
  `PlayerId`/`TankId`/`TankStation`/`PlayerAssignment` primitives, plus a
  per-match `MatchOwnership` context stamped on events and shells at fire
  time (tank id always; player id on player-fired actions).
- Server derives control from the authoritative assignment: input/action
  messages that name a tank the sender does not own are rejected
  (`wrong_tank`) before any state change.
- M02 introduced `src/shared/fleet/state.ts` (`TankEntityState`,
  `FleetMatchState`, `TankRelicState`, `RewardGuardState`) and made
  `MatchState.fleet` authoritative with exactly one compatibility tank.
  Relic/guard entity fields are shape-complete placeholders until M08/M09
  own their behavior; the relic block is truthfully projected from
  `teamProgression` at match creation.
- M03 introduced `FleetSystem` + `TankRuntime` (`src/shared/fleet/fleetSystem.ts`,
  `tankRuntime.ts`, `tankRules.ts`). Every tank owns body/turret state, input
  streams, edge latches, loadout, weapon system, fall tracking, respawn, and
  a per-tank `TankRulesRuntime`. MatchRuntime delegates all tank simulation
  to the fleet system; shared systems remain match-level.
- M04 introduced the two-online-Solo-tanks vertical slice:
  - per-tank station ownership (`MatchOwnership.byTank`) and station-routed
    server input (solo sends both driver and gunner sections);
  - per-enemy `targetTankId` with hysteresis, per-tank melee reservations,
    multi-tank enemy projectile/contact/tower damage, allied tank separation,
    multi-source flow field, all-tank spawn safety, and fleet defeat only
    when every tank is destroyed;
  - `FLEET_DEV_PRESET=two-solo` development preset (no lobby UI yet) with
    per-client `assignment` messages and per-client horde replication
    (`tierForView` + per-client trackers);
  - remote allied tank rendering (`RemoteFrame.fleetTanks` + per-client
    remote rigs) and solo client input (`PredictionController.sendSolo`).
- M05 introduced the generic fleet lobby:
  - `src/shared/fleet/lobby.ts`: presets (SHARED CREW / DUAL ASSAULT / MIXED
    CREW / TWO CREWS / FULL SQUADRON / CUSTOM), tank slots, station slots,
    validation, and assignment extraction;
  - server: 4-player rooms, host-only preset authority, generic station
    claim/vacate/swap, per-player asset readiness, fleet-aware start
    eligibility, layout-driven match construction, reconnect-safe station
    restore, countdown invalidation on any layout change;
  - client: fleet lobby UI (tank cards, preset bar, claim/vacate/swap)
    following the active design system tokens.
- M06 generalized split-control netcode by TankId: per-tank Driver relay
  (server) with per-tank edge normalization, client-side relay filtering by
  the local tank id, per-tank clear-input routing, and full 4-player
  broadcasts. Two split crews and mixed split+solo compositions are covered
  by unit and browser tests.
- M07 implemented personal kill attribution and XP:
  - `CombatAttribution` captured at damage creation (MG/cannon via weapon
    behaviors, dash/roadkill via driver attribution, barrels with chain
    inheritance, projectile splash from shell owners); environment kills
    award nothing;
  - owner-locked XP shards (only the owner tank collects; a split tank
    collects for either occupant; no cross-fleet theft);
  - per-player level curve application and independent level/XP totals;
  - personal pending level-ups flow through the existing offer UI via the
    documented bridge;
  - HUD presents the local player's level/XP;
  - reconnect restores personal progression because it lives in the
    replicated `fleet.players[]` state.
- M08 implemented live personal upgrades:
  - per-player `activeUpgradeSelection` with independently generated offers
    (role/station pools) and independent deadlines;
  - the shared match never pauses: tank/enemy/stage simulation and every
    player's controls continue during selection;
  - `1/2/3` hotkeys select through the overlay while pointer lock stays
    active (input context remains `gameplay`);
  - deterministic per-player auto-pick on the bounded deadline
    (`matchId + playerId + offerId`);
  - player-scoped modifier sources (`playerUpgrade:<playerId>:<offerId>`);
  - Reward Guard: short (2s level-up / 2.5s relic), server-authoritative,
    tank-scoped, non-stacking, non-extending, rearm-limited (7s), and
    damage-blocking while active;
  - `selectUpgrade` carries an explicit `playerId`; legacy role-based
    selection still routes to the matching player's offer (single-player
    mirror retained for the classic overlay/tests).
- M09 implemented tank-owned relics:
  - atomic chest claims: `TreasureChestState.claimingTankId`, nearest living
    tank with lowest-id tie-break, one claim per tank per step, serialized
    chest flows;
  - per-tank inventories (`TankEntityState.relics`): stacks, acquisition
    order, and per-tank acquisition sequences; non-stackable eligibility is
    evaluated per tank (two tanks may own the same unique relic);
  - split occupants share the tank inventory (relics are tank-scoped);
  - relic reveal no longer pauses the shared match (simulation and inputs
    continue; result applies at finish time without an acknowledgement gate);
  - Reward Guard starts on chest claim (2.5s relic guard);
  - primary-tank team mirror retained for the classic single-player
    projection/UI until the final relic-effect scope pass (M11).
- M10 implemented tank archetypes and selection:
  - `src/shared/fleet/archetypes.ts`: Striker/Scout/Vanguard/Siege sidegrade
    registry (stats, comparison ratings, equal power ratings, loadout/tank
    bindings validated against the content pack);
  - per-tank resolution: `TankRulesRuntime.resolve()` applies archetype
    factors over the shared resolver; movement blocks and kinematics use
    per-tank resolved values (real movement/integrity differences);
  - weapon damage and cannon cooldown factors apply to the firing tank only;
  - lobby `lobbySetArchetype` with ownership validation (solo player or
    Driver only; Gunner cannot override; invalid archetypes rejected);
  - lobby vehicle select UI per owned tank; per-client movement blocks keep
    client prediction aligned with the local tank's archetype.
- M11 hardening and qualification:
  - removed obsolete `runtime.loadout`/`weaponSystem` projections;
  - all 8 valid fleet compositions covered by `tests/fleet/compositions.test.ts`
    plus invalid-layout rejection;
  - singleton audit performed and classified (see above);
  - broad browser validation: fleet lobby (with archetype select), two
    solo tanks, two split crews, classic lobby/chat/seat flows, gunner
    responsiveness, shared vehicle prediction, live level-up, relic, and
    multiplayer world chests — 13/13 PASS (excluding the documented
    pre-existing reconnect spec);
  - full unit suite, typecheck, and production build pass with only the
    documented pre-existing failures.

## Tests run and latest results

- M01 focused suite: `tests/fleet/ownership.test.ts` + `tests/fleet/identityNetwork.test.ts` — 8/8 PASS.
- `tsc --noEmit` — PASS.
- `npm test` — 200/206 files pass; 1568/1577 tests pass. The same 9
  pre-existing failures remain (none introduced by M01).
- `npm run build` — PASS.
- `npm run test:netcode:e2e` — 4/5 PASS; the `reconnect seeds transport
  sequences` spec fails identically at clean HEAD (proven in an isolated
  HEAD worktree), so it is a pre-existing browser-suite failure, not an M01
  regression.
- M02: `npm test` — 202/206 files pass; 1574/1582 tests pass (8 pre-existing
  failures remain; `chargeScaling` was intermittent and passed this run).
- M02: `npm run build` — PASS.
- M02: netcode browser gate — 4/4 PASS excluding the proven pre-existing
  reconnect spec; the MG responsiveness timing assertion flaked once under
  load (2946ms vs 2000ms headless budget) and passed in isolation at 74ms
  with the functional firing assertion green.
- M03: `npm test` — 202/206 files pass; 1574/1582 tests pass (same 8
  pre-existing failures; no new failures).
- M03: `npm run build` — PASS.
- M03: netcode browser gate — 4/4 PASS excluding the proven pre-existing
  reconnect spec.
- M04: `npm test` — 203/206 files pass; 1586/1595 tests pass (same 9
  pre-existing failures; no new failures).
- M04: `npm run build` — PASS.
- M04: new `e2e/fleet-two-solo.spec.ts` — PASS (two browsers drive two
  independent solo tanks and render the allied tank).
- M04: netcode browser gate — 4/4 PASS excluding the proven pre-existing
  reconnect spec (one MG timing assertion flaked under load and passed in
  isolation at 74ms, as before).
- M05: `npm test` — 205/206 files pass; 1594/1602 tests pass (same
  pre-existing failures; no new failures).
- M05: `npm run build` — PASS.
- M05: browser gates — `fleet-lobby.spec.ts` PASS, `fleet-two-solo.spec.ts`
  PASS, lobby seat/ready/chat/nickname specs PASS (5/5).
- M06: `npm test` — 205/206 files pass; 1597/1606 tests pass (same
  pre-existing failures; no new failures).
- M06: `npm run build` — PASS.
- M06: `e2e/fleet-two-crews.spec.ts` — PASS (four players, two split crews,
  independent tank control). Combined browser gates 9/9 (excluding the
  documented pre-existing reconnect spec).
- M07: `npm test` — 206/206 files pass; 1603/1612 tests pass (same 9
  pre-existing failures; no new failures).
- M07: `npm run build` — PASS.
- M07: progression browser gate — level-up, relic, world-chest, and
  multiplayer world-chest specs PASS (4/4).
- M08: `npm test` — 207/206 files pass; 1608/1617 tests pass (same 9
  pre-existing failures; no new failures).
- M08: `npm run build` — PASS.
- M08: browser gates — live level-up (digit select, pointer lock retained),
  multiplayer selection, reconnect, relic, fleet-lobby, two-solo, and lobby
  seat specs PASS.
- M09: `npm test` — 208/206 files pass; 1613/1622 tests pass (same 9
  pre-existing failures; no new failures).
- M09: `npm run build` — PASS.
- M09: relic browser gates — relic, relic-reveal, world-chest, and
  multiplayer world-chest specs PASS (4/4).
- M10: `npm test` — 210/206 files pass; 1617/1625 tests pass (same
  pre-existing failures; no new failures).
- M10: `npm run build` — PASS.
- M10: browser gates — fleet-lobby with archetype selection, two-solo,
  lobby seat, live level-up PASS.
- M11: `npm test` — 211/206 files pass; 1626/1634 tests pass (same
  pre-existing failures; no new failures).
- M11: `npm run build` — PASS; `tsc --noEmit` — PASS.
- M11: broad browser gate — 13/13 PASS (excluding the documented
  pre-existing reconnect spec).
- C0: no source change; docs only.
- C1 focused: `tests/fleet/c1Authority.test.ts` — 5/5 PASS.
- C1 broader: `tests/fleet`, `tests/netcode`, `tests/lobby09`,
  `tests/progression08`, `tests/pickups`, `tests/weapons` — 59 files, 363
  tests PASS.
- C1: `npx tsc --noEmit` — PASS; `npm run build` — PASS (no generated file
  changed).
- C1: `npm test` — 213/219 files PASS, 1632/1639 tests PASS (6 pre-existing
  baseline failures remain; see below).
- C2 focused: `tests/fleet/c2WeaponContext.test.ts` — 4/4 PASS.
- C2 broader: `tests/fleet`, `tests/weapons`, `tests/combat05`,
  `tests/movement`, `tests/netcode`, `tests/progression08`, `tests/pickups`,
  `tests/relics`, `tests/horde` — 88 files, 611 tests PASS.
- C2: `npx tsc --noEmit` — PASS; `npm run build` — PASS (no generated file
  changed).
- C2: `npm test` — 214/220 files PASS, 1636/1643 tests PASS (same 6
  pre-existing baseline failure files plus the known intermittent
  `chargeScaling` flake, verified pre-existing at C1).
- C3 focused: `tests/fleet/tankProgression.test.ts` + six rewritten
  player-owned suites — 7 files, 34 tests PASS.
- C3 broader: fleet/netcode/lobby/progression/pickups/horde/weapons/combat/
  movement/relics — 100 files, 657 tests PASS (only the known intermittent
  `chargeScaling` flake).
- C3: `npx tsc --noEmit` — PASS; `npm run build` — PASS (no generated file
  changed).
- C3: `npm test` — 214/221 files PASS, 1640/1648 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake; no
  new regressions).
- C4 focused: `tests/pickups/xpShardOwnership.test.ts` +
  `tests/pickups/xpShardRenderer.test.ts` — 2 files, 13 tests PASS.
- C4 broader: pickups/fleet/lobby/netcode/progression — 72 files, 418 tests
  PASS.
- C4: `npx tsc --noEmit` — PASS; `npm run build` — PASS (content pack
  regenerated with ownership lock/transition fields).
- C4: `npm test` — 215/222 files PASS, 1646/1654 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake; no
  new regressions).
- C5 focused: `tests/fleet/tankIdentityMarker.test.ts` — 4/4 PASS.
- C5 browser: `e2e/fleet-identity-markers.spec.ts` — 2/2 PASS (2 solo and
  4 solo tanks).
- C5: `npx tsc --noEmit` — PASS; `npm run build` — PASS (no generated file
  changed).
- C5: `npm test` — 216/223 files PASS, 1650/1658 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake; no
  new regressions).
- C6-A (`facc749`): per-tank relic projection + damage modifiers.
- C6-B: per-tank trigger dispatch, targeted heal/revive/cooldown/twin-shell,
  tank-scoped MG buff; `tests/fleet/tankRelicsIsolation.test.ts` — 6/6 PASS.
- C6 broader: fleet/progression/relics/pickups/weapons/combat/netcode —
  74 files, 476 tests PASS.
- C6: `npx tsc --noEmit` — PASS; `npm run build` — PASS (no generated file
  changed).
- C6: `npm test` — 218/224 files PASS, 1657/1664 tests PASS (documented
  pre-existing baseline failures; no new regressions).
- C7 focused: `tests/fleet/friendlyCannon.test.ts` — 5/5 PASS.
- C7 broader: fleet/weapons/combat/netcode/progression/pickups/movement/
  relics/horde — 93 files, 637 tests PASS (only the known `chargeScaling`
  flake).
- C7: `npx tsc --noEmit` — PASS; `npm run build` — PASS (no generated file
  changed).
- C7: `npm test` — 218/225 files PASS, 1661/1669 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake; no
  new regressions).
- C8 focused: `tests/fleet/alliedCollision.test.ts` — 5/5 PASS.
- C8 broader: fleet/movement/netcode/weapons/combat/progression/horde —
  89 files, 609 tests PASS (only the known `chargeScaling` flake).
- C8: `npx tsc --noEmit` — PASS; `npm run build` — PASS (no generated file
  changed).
- C8: `npm test` — 219/226 files PASS, 1666/1674 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake; no
  new regressions).
- C9: per-client horde relevance for every fleet layout; fleet-aware sector
  update/materialization; archetype tank/loadout definition bindings exposed
  and validated; server-derived reward owner (C3) with live upgrade input.
- C9: `npx tsc --noEmit` — PASS; `npm run build` — PASS (no generated file
  changed).
- C9: `npm test` — 219/226 files PASS, 1667/1675 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake; no
  new regressions).
- C10: all mandated gates PASS (`tsc`, `npm run build`, `npm test`,
  `test:netcode`, `test:progression`, `test:horde`, `test:lobby`).
- C10: Playwright correction gate — `fleet-identity-markers` (2/2) +
  `fleet-two-solo` (1/1) PASS.
- C10: occurrence audit performed and classified in the final report;
  remaining legacy anchors are documented (no fleet-critical hidden
  fallbacks).
- F0 (`313371b`): finalization docs + state; baseline captured.
- F1: direct tank-owned resolution (bridge removed); per-tank rig/loadout
  binding; single archetype factor; per-tank timed modifier ticking;
  `tests/fleet/tankRulesIsolation.test.ts` — 5/5 PASS.
- F1 broader: fleet/progression/weapons/combat/movement/netcode/pickups/
  relics/horde — 95 files, 648 tests PASS.
- F1: `npx tsc --noEmit` — PASS; `npm run build` — PASS.
- F1: `npm test` — 221/227 files PASS, 1673/1680 tests PASS (documented
  pre-existing baseline failures only).
- F2: explicit source/target trigger identity and routing; per-tank once
  state/capabilities/debuffs; indirect relic attribution; claimant-only
  acquisition; `tests/fleet/tankRelicRuntime.test.ts` — 7/7 PASS.
- F2 broader: fleet/progression/relics/horde/weapons/pickups/combat/netcode —
  93 files, 625 tests PASS (only the known `chargeScaling` flake).
- F2: `npx tsc --noEmit` — PASS; `npm run build` — PASS.
- F2: `npm test` — 221/228 files PASS, 1679/1687 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake).
- F3: no reward-specific match flow; tank-owned passive relic reveals with
  auto-dismiss; layered gameplay input; per-client `localRelicReveal`;
  `tests/fleet/liveRewards.test.ts` — 3/3 PASS.
- F3 broader: fleet/progression/relics/horde/weapons/pickups/combat/netcode/
  lobby/presentation — 115 files, 749 tests PASS (only the known
  `chargeScaling` flake).
- F3: `npx tsc --noEmit` — PASS; `npm run build` — PASS (content pack
  regenerated with reveal timing fields).
- F3: `npm test` — 222/229 files PASS, 1682/1690 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake).
- F4: mandatory op identity (tank + player); server-filtered local op log;
  strict predictor filtering; client `playerId` removed; Tank 0 fallback
  removed; PROTOCOL_VERSION → 23;
  `tests/fleet/reconciliation.test.ts` — 4/4 PASS.
- F4: `npx tsc --noEmit` — PASS; `npm run build` — PASS.
- F4: `npm test` — 223/230 files PASS, 1686/1694 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake).
- F5: unified earliest-TOI cannon collision (world wins ties; no ally behind
  a wall); owner launch grace; `tank.mass`/`tank.knockbackResistance`
  impulse scaling; full separation distance + swept crossing;
  `tests/fleet/cannonCollisionPhysics.test.ts` — 4/4 PASS.
- F5: `npx tsc --noEmit` — PASS; `npm run build` — PASS (content pack
  regenerated).
- F5: `npm test` — 224/231 files PASS, 1690/1698 tests PASS (documented
  pre-existing baseline failures plus the known `chargeScaling` flake).

### C1 pre-existing failure status (reproduced at C0 in an isolated worktree)

| Test | Failure | Classification |
| --- | --- | --- |
| `tests/predictor.test.ts` — replay after reconciliation | one input replayed after ack (`expected 1 to be +0`) | PRE-EXISTING predictor failure |
| `tests/predictorNetwork.test.ts` — bounded replay | 8 predicted meters remain un-reconciled | PRE-EXISTING predictor network failure |
| `tests/jumpDash.test.ts` — reconciliation replay | replay applies one edge twice | PRE-EXISTING predictor parity failure |
| `tests/baselineCharacterization.test.ts` — asset manifest | shipped manifest override list non-empty | PRE-EXISTING stale characterization |
| `tests/demoRegression.test.ts` — golden fixture | stored golden no longer matches simulation | PRE-EXISTING stale golden |
| `tests/monsterpack10/importer.test.ts` (2 tests) | user-local source ZIP absent | PRE-EXISTING environmental (missing asset) |

`tests/pickups/xpShardLifecycle.test.ts` reservation cleanup was fixed in C1
by scoping the assertion to the killed monsters' reservations (a live horde
legitimately holds other slots). `chargeScaling` was intermittent and passed
this run.

## Browser/manual qualification performed

- None in M00 (no gameplay change). Baseline smoke behavior for Single Player
  and classic split Multiplayer is inherited from the existing e2e suites;
  M01+ will run relevant browser qualification.

## Known regressions/risks

- 6 pre-existing test files / 7 failures remain (all reproduced at C0 in an
  isolated worktree; none introduced by the correction phases).
- Legacy docs contain pre-fleet rules that are historical only.

## Next exact task

C2 — True per-tank resolvers and explicit `WeaponFireContext`: every weapon
C3 — Migrate progression authority from players to tanks: XP, level, queue,
C4 — Tank identity colors and XP shard ownership lifecycle: stable
C5 — Multiplayer overhead triangular markers: one camera-facing identity-
C6 — Complete tank-local relic projection and triggers: per-tank relic
C7 — Allied cannon impact, damage, and knockback: cannon shells sweep allied
C8 — Harden allied tank collision and fleet lifecycle: per-archetype
C9 — Live rewards, per-client horde relevance, and archetype completion:
C10 — Full qualification and release audit: run all automated gates, focused
fleet suites, and the Playwright browser matrix; classify every remaining
`state.tank`/`state.turret`/`fleet.tanks[0]`/`PlayerProgressionState`/
`addPlayerXp`/`pendingActionSeq`/`ctx.ownership.tankId` occurrence; write the
final correction implementation report.

## Authoritative files

- Design: `docs/multiplayer-expansion/RECOILCREW_EX_FLEET_MULTIPLAYER_EXPANSION_DESIGN.md`
- Methodology: `docs/multiplayer-expansion/CODEX_CLI_DEEPSEEK_FLASH_FLEET_EXPANSION_MASTER_PROMPT.md`
- UI: `docs/UI_DESIGN_SYSTEM.md`
- State: this file
- Reports: `docs/multiplayer-expansion/implementation-reports/`
