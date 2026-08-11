# Codex CLI Prompt — RecoilCrewEX Fleet Correction Long-Horizon Implementation

Repository:

```text
https://github.com/mwl313/RecoilCrewEX
```

Expected source branch:

```text
codex/ex-fleet-expansion-long-horizon
```

Required correction branch:

```text
codex/ex-fleet-correction-long-horizon
```

## Mission

Repair and complete the long-horizon RecoilCrewEX fleet implementation.

Do not restart the project.

Preserve the useful fleet foundation, but correct the audited ownership, authority, progression, collision, reward, relic, prediction, and cannon-interaction defects.

Implement every correction phase C0 through C10 sequentially, with a local commit and validation checkpoint after every phase.

Do not merge or push.

---

# 1. Read authoritative documents

Before editing, read in full:

```text
docs/multiplayer-expansion/RECOILCREW_EX_FLEET_CORRECTION_DESIGN.md
docs/multiplayer-expansion/RECOILCREW_EX_FLEET_CORRECTION_IMPLEMENTATION_PLAN.md
docs/multiplayer-expansion/RECOILCREW_EX_LONG_HORIZON_FULL_CODE_AUDIT.md
docs/multiplayer-expansion/RECOILCREW_EX_FLEET_MULTIPLAYER_EXPANSION_DESIGN.md
docs/multiplayer-expansion/FLEET_EXPANSION_IMPLEMENTATION_STATE.md
docs/UI_DESIGN_SYSTEM.md
```

Authority order:

```text
Fleet Correction Design
> Correction Implementation Plan
> Full Code Audit
> original Fleet Expansion Design
> UI Design System for visual grammar
```

The correction design supersedes every statement that makes XP, levels, or upgrades player-owned.

`docs/UI_DESIGN_SYSTEM.md` remains active and MUST NOT move into `docs/legacy/`.

---

# 2. Repository and Git safety

Run:

```bash
git status --short
git branch --show-current
git remote -v
git rev-parse HEAD
```

Verify this is `mwl313/RecoilCrewEX`.

Never modify or add a writable remote for RecoilCrewDS.

Never implement on `main`.

If the correction branch does not exist and the worktree is clean:

```bash
git switch codex/ex-fleet-expansion-long-horizon
git switch -c codex/ex-fleet-correction-long-horizon
```

If it already exists, inspect state and continue safely.

Do not:

- force push;
- reset hard;
- discard user changes;
- merge to main;
- push to GitHub;
- rewrite existing long-horizon history.

Create one coherent local commit after each correction phase.

---

# 3. Corrected product contract

## 3.1 Progression owner

Progression belongs to `TankId`.

Each tank has independent:

```text
XP
level
XP threshold
pending level-ups
active level-up transaction
upgrade queue
upgrade summary
completed build
relic inventory
Reward Guard
```

Players do not own authoritative XP or builds.

`sourcePlayerId` remains for statistics.

`sourceTankId` determines progression ownership.

## 3.2 Split tank

Driver and Gunner sharing one tank always have:

```text
same XP
same level
same queue
same completed build
same relic inventory
```

When one Split tank levels:

```text
one Driver-focused 3-card offer
one Gunner-focused 3-card offer
both effects enter the same Tank build
Tank level increments once
```

Solo tank:

```text
one combined 3-card offer
one effect
```

## 3.3 XP shards

Locked XP shard:

```text
belongs to source TankId
uses source tank identity color
only source tank magnetizes/collects
```

After content-configured time:

```text
ownerTankId becomes null
color transitions to original neutral XP color
any tank may collect
collector tank gains XP
```

Initial content:

```text
ownershipLockSeconds = 8
ownershipColorTransitionSeconds = 0.4
neutral XP color = #8FE8FF
```

## 3.4 Tank identity

Server assigns stable semantic identity:

```text
fleet-blue    #3C8DFF
fleet-violet  #B36CFF
fleet-lime    #A4E64D
fleet-magenta #FF5FA2
```

Split occupants share their tank color.

Use the identity for:
- XP shards;
- minimap;
- lobby;
- HUD;
- results;
- triangular world marker.

## 3.5 Triangular marker

Every multiplayer tank has a downward camera-facing triangle above its model.

The triangle uses exactly the same identity color as its locked XP shards.

Requirements:
- one marker per active tank;
- shared texture/material per color;
- dark outline;
- screen-stable size;
- visible through world geometry;
- remote ~26px;
- local ~20px;
- disabled opacity reduced;
- distance fade;
- no marker in Single Player;
- clean rematch/reconnect/rig-swap disposal.

## 3.6 Allied cannon

Only cannon damages allies.

Friendly cannon target damage:

```text
equivalent self-splash damage
× 0.5
then target Friendly Shield/defenses
```

Allied tanks receive full authored radial knockback.

Friendly Shield reduces damage, not knockback.

MG, Dash, ordinary contact, and landing do not damage allies.

Cannon shells collide with allied tanks and explode at the authoritative contact.

---

# 4. Long-horizon phase execution

Execute C0 through C10 exactly in the implementation plan.

Do not skip dependencies.

At the end of each phase:

1. run focused tests;
2. run relevant broader tests;
3. run typecheck/build as appropriate;
4. investigate current-phase failures;
5. update implementation state;
6. write/update phase report;
7. commit locally;
8. continue to next phase only if the current phase is green.

If a phase is too large, subdivide it:

```text
C3-A
C3-B
C3-C
```

Each substep must leave the repository buildable and have a coherent commit.

---

# 5. Required architectural corrections

## 5.1 Remove primary-tank fallbacks

Fleet-critical code must not silently use:

```text
fleet.tanks[0]
state.tank
state.turret
```

for another tank.

Invalid TankId:
- reject or return null;
- assert in development;
- never mutate Tank A.

Compatibility projections may remain only in explicit legacy adapters with removal tracking.

## 5.2 True tank resolver

`TankRulesRuntime.resolver` must be an independent `StatResolver`.

Do not return the match resolver.

Tank-local modifiers use TankId namespaced sources.

## 5.3 Explicit weapon context

Add `WeaponFireContext`.

Every weapon path uses the active TankEntityState and TankRulesRuntime.

Correct:
- muzzle;
- MG ray;
- cannon shell;
- flash;
- recoil;
- cooldown;
- charge;
- action sequence;
- owner IDs;
- self-splash.

## 5.4 Prediction authority

Acks and operation logs are per authenticated client/tank.

Tank impulse messages contain mandatory TankId.

Only local-tank impulses enter local prediction.

## 5.5 Tank-local relic runtime

Each tank has its own:
- relic projector;
- modifiers;
- triggers;
- capabilities;
- once-only state.

No effect handler defaults to primary tank.

## 5.6 Live rewards

Do not globally pause.

Gameplay input and reward selection input coexist.

Clients submit only offer/card/station information.

Server derives authenticated player and assigned tank.

---

# 6. XP shard implementation details

Authoritative fields:

```ts
sourceTankId: TankId | null;
ownerTankId: TankId | null;
ownershipExpiresAt: number | null;
neutralizedAt: number | null;
```

Never use:

```ts
if (!ownerTankId)
```

because TankId 0 is valid.

Use explicit null checks.

Locked:
- owner-only magnet;
- owner-only collection;
- owner tank resolver magnet radius.

Neutral:
- nearest living eligible tank;
- collector tank resolver magnet radius;
- collector tank XP.

Renderer:
- use `InstancedMesh.instanceColor`;
- set per live shard color;
- lerp owner color to neutral after neutralization;
- preserve existing capacity/overflow behavior;
- no per-frame materials.

Aggregation:
- only same owner/compatible expiry.

---

# 7. Marker implementation details

Recommended:

```text
src/client/presentation/tankIdentityMarker.ts
src/client/presentation/tankIdentityMarkerRegistry.ts
```

Use `THREE.Sprite` or equivalent camera-facing plane.

Do not use DOM per tank.

Marker update source:
- local predicted/rendered tank pose;
- remote interpolated `FleetTankView`.

Marker anchor:
- authored rig marker height;
- measured rig bounds;
- fallback.

Marker lifecycle:
- create by TankId;
- update color/pose;
- dispose on removal;
- reset on rematch/reconnect;
- survive rig replacement.

Add unit tests around marker plan/palette and a browser test for 2/4 tanks.

---

# 8. Allied cannon implementation details

## Shell collision

Add swept allied tank hurt-volume tests before ground/obstacle finalization.

Ignore owner for bounded launch grace.

Other allied tanks are valid collision targets.

## Damage

Add:

```ts
'friendlyCannon'
```

Centralize self-splash resolver.

Friendly damage:

```ts
resolveEquivalentSelfDamage(...) * 0.5
```

Then target tank modifiers.

Do not read shooter Friendly Shield.

## Knockback

Use authoritative TankImpulseSystem.

Apply to allied target tanks using:
- radial direction;
- falloff;
- charge;
- vertical impulse;
- mass/resistance;
- safety cap.

Do not apply additional explosion impulse to owner; owner already has firing recoil.

Shield does not remove knockback.

---

# 9. Allied collision implementation details

Correct relative closing velocity sign.

Handle exact overlap deterministically.

Use:
- per-archetype footprint;
- mass;
- 2–4 iterations;
- world/boundary re-resolution;
- high-speed substep/sweep.

No allied contact damage.

Add stress tests for four-tank piles and cannon launches.

---

# 10. Tests that must be added or rewritten

Rewrite/remove tests that assert player-owned progression.

Required focused suites:

```text
tests/fleet/tankProgression.test.ts
tests/fleet/tankRulesIsolation.test.ts
tests/fleet/weaponAuthority.test.ts
tests/fleet/localAckIsolation.test.ts
tests/fleet/tankRelicsIsolation.test.ts
tests/fleet/tankIdentity.test.ts
tests/fleet/tankIdentityMarker.test.ts
tests/fleet/alliedCollision.test.ts
tests/fleet/friendlyCannon.test.ts
tests/pickups/xpShardOwnership.test.ts
tests/pickups/xpShardRenderer.test.ts
```

Required browser coverage:

```text
2 Solo tanks:
independent weapons/progression/colors

1 Split tank:
shared XP/build, paired offers

Split + Solo:
independent tank builds

2 Split:
two independent shared builds

4 Solo:
identity markers, shards, collisions, cannon launch
```

Do not weaken legitimate old tests unless behavior is intentionally superseded and documented.

---

# 11. Generated content

After schema/content changes run the repository’s actual generation commands, including as applicable:

```bash
npm run generate:content-pack
npm run generate:presentation-content
```

Do not hand-edit generated files without running generators.

---

# 12. Performance

Do not create one global system per tank.

Identity markers:
- max 4 sprites;
- shared palette/textures;
- negligible cost.

XP per-instance color:
- reuse current InstancedMesh;
- no extra draw call per tank color.

Measure four-client:
- server step;
- snapshot size;
- local/remote tank render;
- projectile volume;
- horde relevance;
- frame p95.

---

# 13. Implementation reports

Update:

```text
docs/multiplayer-expansion/FLEET_EXPANSION_IMPLEMENTATION_STATE.md
```

Create phase reports under:

```text
docs/multiplayer-expansion/implementation-reports/correction/
```

Final report:

```text
docs/multiplayer-expansion/RECOILCREW_EX_FLEET_CORRECTION_IMPLEMENTATION_REPORT.md
```

Include every phase commit SHA and validation result.

---

# 14. Hard blocker policy

Do not ask ordinary implementation questions.

Resolve with:
1. correction design;
2. implementation plan;
3. audit;
4. active UI design;
5. safest generalized architecture.

Stop only for:
- wrong repository;
- corrupt/missing source;
- unavailable required credentials;
- irreconcilable authoritative contradiction;
- destructive operation required;
- persistent environment failure preventing safe validation.

If blocked:
- preserve completed commits;
- update state;
- write exact blocker report;
- stop.

---

# 15. Final validation

Before completion:

```bash
npx tsc --noEmit
npm run build
npm test
npm run test:netcode
npm run test:progression
npm run test:horde
npm run test:lobby
```

Run relevant Playwright fleet/progression/netcode tests.

Audit occurrences of:

```text
state.tank
state.turret
fleet.tanks[0]
PlayerProgressionState
addPlayerXp
pendingActionSeq
ctx.ownership.tankId
```

Classify every remaining occurrence.

Final branch:
- local;
- unmerged;
- unpushed;
- clean/intentionally documented.

Do not merge to main.
Do not push.

Definition of done is the full checklist in the Fleet Correction Design.
