# Codex CLI + DeepSeek Flash Prompt — RecoilCrewEX Fleet Correction Finalization

## Mission

Finish the remaining fleet-correction defects on the existing RecoilCrewEX correction branch without discarding the successful work.

The source branch already contains valuable implementations for:

- Tank-owned progression;
- Split shared builds;
- XP shard owner colors and neutralization;
- tank identity colors;
- overhead triangle markers;
- per-tank weapon firing context;
- per-client horde relevance;
- basic friendly cannon damage/knockback;
- improved fleet collision.

Preserve those systems.

Your task is to implement the finalization design and make the branch genuinely merge-ready.

---

# 1. Authoritative files

Before editing, read completely:

```text
docs/multiplayer-expansion/RECOILCREW_EX_FLEET_FINALIZATION_DESIGN.md
docs/multiplayer-expansion/RECOILCREW_EX_CORRECTION_PROGRESS_AUDIT.md
docs/multiplayer-expansion/RECOILCREW_EX_FLEET_CORRECTION_DESIGN.md
docs/multiplayer-expansion/RECOILCREW_EX_FLEET_CORRECTION_IMPLEMENTATION_PLAN.md
docs/multiplayer-expansion/FLEET_EXPANSION_IMPLEMENTATION_STATE.md
docs/UI_DESIGN_SYSTEM.md
```

Also read the current correction implementation report and phase reports.

Authority order:

1. Fleet Finalization Design
2. Fleet Correction Design
3. Fleet Correction Implementation Plan
4. Correction Progress Audit
5. Original Fleet Expansion Design except superseded sections
6. UI Design System for visual grammar
7. Current code/tests

Do not trust prior reports merely because they say COMPLETE. Verify source behavior.

---

# 2. Repository and branch safety

First run:

```bash
git status --short
git branch --show-current
git rev-parse HEAD
git remote -v
```

Verify this is `mwl313/RecoilCrewEX`.

Expected source branch:

```text
codex/ex-fleet-correction-long-horizon
```

Create and use:

```text
codex/ex-fleet-correction-finalization-long-horizon
```

from the latest correction branch if it does not already exist and the working tree is safe.

Binding safety rules:

- Never implement directly on `main`.
- Never modify or add a writable remote for `RecoilCrewDS`.
- Never reset/discard legitimate user work.
- Do not merge into `main`.
- Do not push unless explicitly authorized.
- Leave all work as local commits for review.
- Do not force-push.
- Do not use destructive cleanup to hide conflicts.

If the branch already contains newer finalization work, audit and continue it rather than overwriting it.

---

# 3. Long-horizon execution model

This is one long-horizon finalization program with phases F0–F7.

Work sequentially.

At the end of every phase:

1. run focused tests;
2. run relevant broader regression tests;
3. run TypeScript/build gates where applicable;
4. update `FLEET_EXPANSION_IMPLEMENTATION_STATE.md`;
5. create a phase report under:

```text
docs/multiplayer-expansion/finalization-reports/
```

6. make one coherent local commit;
7. verify the working tree;
8. continue to the next phase only when the current phase is green.

Do not squash all phases into one commit.

Do not mark a phase COMPLETE merely because types compile.

---

# 4. Initial audit requirements

Before F1, inspect at minimum:

```text
src/shared/fleet/tankRules.ts
src/shared/rules/matchRules.ts
src/shared/fleet/archetypes.ts
src/shared/fleet/tankRuntime.ts
src/shared/weapons/weaponBehaviors.ts
src/shared/weapons/weaponSystem.ts
src/shared/progression/progressionSystem.ts
src/shared/progression/relicEffectRegistry.ts
src/shared/progression/relicInventory.ts
src/shared/progression/relicStatProjector.ts
src/shared/fleet/state.ts
src/shared/effects/tankImpulseSystem.ts
src/shared/sim/opLog.ts
src/shared/net/protocol.ts
src/server/room.ts
src/client/input.ts
src/client/progression/progressionInputContext.ts
src/client/progression/progressionOverlay.ts
src/client/app/gameClient.ts
src/client/app/networkStatePresenter.ts
src/client/app/predictionController.ts
src/client/prediction/sharedTankPredictor.ts
src/shared/projectiles/projectileSystem.ts
src/shared/projectiles/projectileCollision.ts
src/shared/fleet/fleetSystem.ts
src/client/presentation/tankIdentityMarker.ts
src/client/presentation/tankIdentityMarkerRegistry.ts
```

Inspect all fleet/progression/relic/netcode/projectile tests and E2E specs before changing contracts.

Record baseline SHA and current test status.

---

# 5. F0 — Authority and recovery state

## Goals

- add/read the finalization design and audit;
- update implementation state from misleading completion to:

```text
FINALIZATION REQUIRED
```

- record baseline SHA;
- record known pre-existing/environmental failures;
- create finalization report directory;
- make no gameplay changes in F0.

## Exit criteria

- branch identity safe;
- documentation authority clear;
- baseline build/test evidence recorded;
- exact next phase F1 recorded;
- local F0 commit.

---

# 6. F1 — Truly isolated tank rules and archetype resolution

## Required changes

### 6.1 Direct tank resolution

Replace permanent bridge behavior such as:

```ts
const matchBase = matchRules.resolver.resolve(statId);
return tankResolver.resolveWithBase(statId, matchBase);
```

with direct tank-owned resolution.

Use `MatchRules.createTankResolver()` as the base/difficulty seed, then install:

```text
archetype modifiers
tank upgrade modifiers
tank relic modifiers
temporary tank modifiers
```

on that resolver only.

### 6.2 Stat-domain audit

Classify every resolver read/modifier as:

```text
global match
tank-local
legacy adapter
```

Move tank-local modifiers off the match resolver.

### 6.3 Remove duplicate archetype damage

Delete the second `archetypeFactorFor()` multiplication from progression damage modification.

Weapon damage must contain the archetype factor exactly once.

### 6.4 Rig/loadout binding

Make `TankRulesRuntime.rig` and runtime loadout resolve from the selected archetype's `tankDefinitionId` and `loadoutDefinitionId`.

Do not silently use `matchRules.tank.rig` for every tank.

If content currently reuses one rig, preserve truth in reports while making the architecture correct.

### 6.5 Revision isolation

A Tank A modifier must not invalidate Tank B rules/movement revision.

## Required tests

- Tank A upgrade isolation;
- Tank B relic isolation;
- Scout/Siege factor exactly once;
- independent rules revisions;
- selected tank/loadout/rig resolution;
- existing Single Player and one-Split behavior.

## Exit criteria

No tank stat depends on a shared already-resolved tank/weapon value.

---

# 7. F2 — Tank-local relic runtime and trigger routing

## Required architecture

Create or finalize one tank-owned relic runtime containing:

```text
inventory
projector
damage modifier snapshot
capability state
trigger/once state
```

The handler registry may be shared only if stateless.

## Event contract

Replace ambiguous optional TankId events with explicit source/target identity:

```text
sourceTankId
sourcePlayerId
targetTankId
```

Do not overwrite event identity while iterating tanks.

## Trigger routing

### Source tank only

```text
cannonFired
cannonHit
enemyKilled
dashHit
landed
airborneTick
MG-hit relic triggers
kill repair/explosion
cooldown refunds
```

### Target tank only

```text
incoming tank damage
wipeout/revive
incoming conditional effects
```

### Intentional all-tank

```text
waveCleared
stageCleared, if authored
```

Each all-tank event executes each tank's own inventory exactly once.

## Capabilities

Move vehicle capabilities to the owning tank.

At minimum:

```text
cannon charge
roadkill
phase Dash
Twin Shell
extra jumps/air Dash capability state where applicable
```

## Once state

Phoenix Core consumption must be per tank.

## Debuffs

Store enemy debuff contributions with source TankId/effect identity so two tanks cannot silently overwrite one another.

Preserve authored semantics: a world debuff may affect the enemy for all attackers if its description says the enemy takes more damage.

## Indirect attribution

Every relic-triggered enemy damage path must pass CombatAttribution when source identity is known.

## Acquisition

Claiming tank only:

```text
inventory add
projector update
capability grant
max-integrity repair
reward reveal
```

Do not make the team mirror authoritative.

## Full relic matrix

Audit every relic in `content/relics/` and document scope/result.

## Required tests

- cross-tank trigger isolation;
- Phoenix independence;
- Twin Shell isolation;
- Roadkill/Phase Dash/Magnet isolation;
- Safe Haven per tank;
- indirect relic kill XP ownership;
- claimant-only max-integrity repair.

## Exit criteria

Tank B events cannot execute Tank A relics unless an effect is explicitly authored as a world/fleet event.

---

# 8. F3 — Live per-tank upgrade and relic rewards

## Shared match flow

Remove reward-specific global match-flow dependence.

One tank's reward must not change the shared match out of `playing`.

## Tank reward state

Use tank-owned upgrade/relic reveal state. Different tanks may have rewards concurrently.

## Layered input

Do not switch InputManager into exclusive progression contexts for live rewards.

Implement a reward hotkey layer that observes only direct reward keys while gameplay input continues.

Binding controls:

```text
1 → option 1
2 → option 2
3 → option 3
```

Do not use mouse movement, WASD, or weapon clicks for card selection during combat.

Camera, movement, MG, cannon, Dash, and jump continue.

Do not clear held gameplay state when an offer appears.

## Upgrade selection

Preserve tank-owned transactions:

```text
Solo → one Solo offer
Split → Driver offer + Gunner offer
both effects → same tank build
```

Server derives TankId/station from authenticated connection.

Remove obsolete `playerId` from the select message and remove the legacy role fallback after protocol migration.

## Relic reveal

Current relic reward is automatic single-result. Make it a passive bounded reveal:

```text
open animation
→ authoritative acquisition
→ minimum readable reveal
→ automatic dismissal
```

Recommended:

```text
minimum display: ~0.75s
maximum display: ~3.0s
```

No required Driver/Gunner acknowledgement.

Split occupants see the same tank reveal.

## Reward Guard

Preserve:

```text
2.0s level-up
2.5s relic
7.0s rearm
```

No stacking or extension.

## Required tests

- driving while choosing;
- aiming/firing while choosing;
- direct 1/2/3 selection;
- Split station authorization;
- two tanks with concurrent offers;
- relic auto-dismiss;
- guard expiry independent of UI;
- reconnect does not restart deadlines.

## Exit criteria

No reward presentation suppresses normal gameplay input or globally serializes unrelated tanks.

---

# 9. F4 — Netcode identity and protocol hardening

## Operation log

Make TankId identity mandatory on Driver and impulse operations.

Record impulse identity in `TankImpulseSystem.apply()`.

## Protocol

Do not serialize op log as only `{o,k,s}`.

Send a server-filtered local op log in the client's LocalAck block or equivalent.

## Predictor filtering

Reject every operation that is not for the local authenticated controlled tank.

Do not accept identity-less operations as local under the new protocol.

## Remove authority fallbacks

- remove optional client `playerId` from upgrade selection;
- remove unsafe `assignment?.tankId ?? 0` paths;
- make missing/invalid TankId reject or return null;
- remove role-based relic acknowledgement;
- review optional TankId fields on network input/action and make them mandatory where the new protocol requires.

## Protocol version

Deliberately bump `PROTOCOL_VERSION` if semantics are incompatible.

Update all protocol tests and verification scripts.

## Required tests

- simultaneous two-tank recoil;
- allied knockback to one tank while another fires;
- two Split crews input in one tick;
- reconnect with pending impulses;
- wrong-tank op rejection;
- old client clear incompatibility rejection.

## Exit criteria

No client predictor can replay another tank's operation.

---

# 10. F5 — Cannon collision and allied tank physics hardening

## Unified earliest TOI

For cannon shells, compare world/ground/allied-tank collision candidates by earliest time of impact.

World wins an equal-time tie.

An ally behind a wall must not be hit.

## Owner launch grace

Exclude the owner only during deterministic launch grace/owner-volume exit. Other tanks are valid immediately.

## Damage

Preserve:

```text
friendly damage = equivalent self-splash × 0.5
```

Then target Friendly Shield/defenses.

## Knockback

Use target tank physics:

```text
mass
knockback resistance
hard speed cap
```

Add explicit tank stats/content defaults if needed. Do not use max integrity as permanent mass.

Friendly Shield reduces damage only.

## Friendly Shield copy

Update English/Korean content/localization as appropriate to mention self and allied cannon blast damage, while not promising knockback reduction.

## Allied collision

- remove `* 0.9` persistent-overlap target;
- use full radii minus tiny numerical skin;
- preserve tangential motion;
- use inverse mass;
- use deterministic iterations;
- add substeps/swept detection for high-speed crossings;
- re-resolve world/bounds;
- no allied contact damage.

## Required tests

- ally behind/in front of wall;
- TOI tie rule;
- target shield damage math;
- zero damage but full knockback at shield cap;
- Scout/Vanguard/Siege knockback response;
- exact overlap;
- four-tank pile;
- Dash crossing;
- cannon-launch crossing near wall;
- no NaN/tunneling/persistent overlap.

## Exit criteria

Allied cannon and collision behavior are authoritative, geometry-correct, and stable under high speed.

---

# 11. F6 — Compatibility removal and fleet UX finishing

## Progression DTO

Remove mutable player progression authority/mirror.

Derive local progression view from the assigned TankProgressionState when serializing.

## Team relic mirror

Remove team relic state as authority. Keep only an explicitly named derived adapter if a remaining legacy test/UI requires it.

## Marker anchor

Add authored rig marker height or derive from loaded model bounds, with fallback only last.

## Archetypes

Resolve declared tank/loadout definitions per tank. Verify architecture supports distinct rigs/loadouts.

Do not invent missing art.

## Rematch vote

Require all connected players to vote/ready for rematch. One client cannot reset the room.

## Reconnect

Restore active tank offers/reveal deadlines, guard time, relic state, and shard ownership without restarting timers.

## Required tests

- no mirror drift;
- marker height across rigs/fallback;
- selected loadout/rig resolution;
- 3/4 player rematch votes;
- disconnect during vote;
- reconnect during upgrade/relic reveal.

## Exit criteria

Compatibility projections are derived and explicit, not hidden mutable authority.

---

# 12. F7 — Full qualification and release audit

## Automated gates

Run at minimum:

```bash
npm ci
npx tsc --noEmit
npm run build
npm test
npm run test:progression
npm run test:netcode
npm run test:horde
npm run test:lobby
```

Run focused fleet/relic/projectile/pickup suites after each relevant phase.

Run content generation/validation when content schemas or JSON change.

## Browser matrix

Qualify:

```text
1 Solo
1 Split
2 Solo
Split + Solo
3 Solo
2 Split
Split + 2 Solo
4 Solo
```

Use real multi-page/multi-context clients, not only unit fixtures.

## Browser scenario requirements

Verify:

- shared Split tank progression;
- independent tank progression;
- simultaneous reward selection while fighting;
- tank-local relic effects;
- XP ownership-to-neutral collection;
- identity marker consistency;
- allied cannon launch and Friendly Shield;
- high-speed tank collision;
- reconnect during reward state;
- full rematch voting;
- four-client horde/cannon/reward soak.

## Final audits

Search/classify remaining:

```text
state.tank
state.turret
tanks[0]
teamProgression.activeSelection
teamProgression.relicStacks
ctx.capabilities
resolveWithBase
archetypeFactorFor
recordOp(... 'i'
progressionUpgrade
progressionRelic
```

Every remaining occurrence must be either:

```text
legitimate local client projection
explicitly named legacy adapter with documented removal
truly global semantic
```

## Final report

Create:

```text
docs/multiplayer-expansion/RECOILCREW_EX_FLEET_FINALIZATION_IMPLEMENTATION_REPORT.md
```

Include:

- start/end SHA;
- phase commit ledger;
- architecture changes;
- compatibility adapters removed/remaining;
- protocol version;
- full test results;
- browser matrix evidence;
- performance data;
- known limitations;
- merge recommendation.

Update implementation state accurately. Mark COMPLETE only if all binding gates pass.

Leave branch unmerged and unpushed.

---

# 13. Failure policy

When a test fails:

1. determine whether it is caused by current work;
2. fix the implementation;
3. rerun the focused test;
4. rerun the broader relevant gate.

Do not weaken legitimate tests to make the branch green.

Tests may change only when the authoritative behavior intentionally changed, and the report must explain why.

Do not use arbitrary sleeps to hide races.

Do not skip browser qualification simply because unit tests pass.

---

# 14. Hard blockers

Do not ask the user ordinary implementation questions during the long-horizon run.

Resolve ambiguity using:

1. finalization design;
2. correction design;
3. audit;
4. UI design system;
5. current architecture/tests;
6. safest generalized implementation.

Stop only for a genuine blocker such as:

- wrong repository/branch identity;
- missing/corrupt source;
- unavailable required credentials;
- irreconcilable contradictory authority;
- environment cannot install/run required tooling and no existing alternative can validate safely;
- continuing requires destructive Git operations.

If blocked:

- preserve completed phase commits;
- update implementation state;
- write a blocker report;
- stop on the safe branch.

---

# 15. Forbidden shortcuts

Do not:

- restart from main;
- discard the correction branch;
- work directly on main;
- push or merge automatically;
- preserve shared-resolver composition as final architecture;
- route one source event through every tank's relics;
- keep global capability/once state for tank relics;
- use exclusive reward input contexts;
- require relic acknowledgement to resume control;
- trust client ownership fields;
- filter wrong-tank operations only on the client while still sending an ambiguous log;
- allow allied cannon through walls;
- use max integrity as mass;
- keep 10% tank overlap;
- claim qualification without the full browser matrix;
- claim distinct vehicle art when content reuses the same rig.

---

# 16. Final stopping condition

Stop successfully only when F0–F7 are complete, locally committed, and evidenced.

The branch must end with:

```text
isolated tank stats
correct tank-local relic runtime
live non-blocking rewards
strict tank-scoped reconciliation
geometry-correct allied cannon
stable high-speed tank collision
derived compatibility DTOs
complete rematch/reconnect behavior
full eight-layout browser evidence
accurate final report
```

Do not merge to `main`.
Do not push.
Leave the finalization branch ready for user review.
