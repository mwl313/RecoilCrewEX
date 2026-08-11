# RecoilCrewEX Fleet Correction — Progress Audit

**Audited archive:** `RecoilCrewEX-codex-ex-fleet-correction-long-horizon.zip`  
**Branch represented:** `codex/ex-fleet-correction-long-horizon`  
**Audit type:** Static source-code audit of the supplied complete branch archive  
**Verdict:** Substantial progress, but not merge-ready

## Executive assessment

The correction branch preserves and substantially improves the fleet foundation. The central product correction—tank-owned progression—is now represented in the authoritative state model, XP routing, paired Split offers, XP shard ownership, identity colors, and world markers. Explicit per-tank weapon firing context and basic allied-cannon interaction are also present.

However, several systems remain only partially migrated:

- relic event dispatch can activate every tank's relics for a single tank's event;
- relic acquisition still projects through legacy/global paths;
- relic reveal still uses global match-flow states and blocks local gameplay controls;
- the per-tank rules resolver still composes over the shared match resolver, allowing leakage/double application;
- weapon archetype damage can be multiplied twice;
- impulse reconciliation operations remain insufficiently TankId-scoped;
- allied shell collision ordering can resolve an ally through a wall;
- collision still deliberately permits overlap and lacks robust high-speed sweep;
- the required eight-layout browser matrix was not completed.

The branch's own durable state still says **CORRECTION REQUIRED**, despite marking C0–C10 complete. That status is accurate: do not merge this branch into `main` yet.

## Approximate completion

| Correction phase | Assessment | Approx. confidence/completion |
|---|---|---:|
| C0 Authority/docs | Complete | 100% |
| C1 Identity/protocol authority | Mostly complete; op-log/relic-role issues remain | 80% |
| C2 Per-tank rules and weapons | Weapon context good; resolver architecture incomplete | 65% |
| C3 Tank-owned progression | Core model and transactions implemented | 85% |
| C4 Identity colors and XP shards | Substantially complete | 95% |
| C5 Overhead markers | Implemented; rig-height requirement incomplete | 85% |
| C6 Tank-local relic runtime | Major cross-tank/global leaks remain | 45% |
| C7 Allied cannon | Core feature present; collision/physics details incomplete | 75% |
| C8 Collision and lifecycle | Improved, but high-speed and overlap requirements incomplete | 70% |
| C9 Live rewards/horde/archetypes | Horde fixed; relic flow and archetype binding incomplete | 50% |
| C10 Qualification | Partial test evidence only; required matrix incomplete | 35% |

Overall, the correction program is roughly **two-thirds to three-quarters implemented**, but the remaining work includes P0 authority defects rather than only polish.

---

# Confirmed successful work

## 1. Tank-owned progression exists

`src/shared/fleet/state.ts:33–65`

- `TankEntityState` owns `progression: TankProgressionState`.
- `TankProgressionState` contains level, XP, threshold, pending level-ups, active transaction, upgrade summary, and history.
- Player progression is documented as a compatibility mirror.

`src/shared/progression/progressionSystem.ts:263–315`

- XP grants route through `grantTankXp(tankId, ...)`.
- Assigned players mirror the same tank state for HUD compatibility.

`src/shared/progression/progressionSystem.ts:324–623`

- Level-up transactions are tank-owned.
- Solo tanks receive a Solo offer.
- Split tanks receive paired Driver/Gunner offers.
- Both selections land in one Tank build and the Tank level increments once.

This correctly implements the clarified product requirement at the core progression level.

## 2. XP shard ownership and neutralization are implemented

`src/shared/pickups/xpShardSystem.ts`

- Shards carry `sourceTankId`, `ownerTankId`, `ownershipExpiresAt`, and `neutralizedAt`.
- The owner lock is authoritative.
- Locked shards magnetize/collect only for the owner tank.
- Neutral shards choose an eligible nearby collector.
- XP is awarded through `addTankXp`.
- `TankId 0` is handled with explicit null semantics rather than falsy checks.

`content/xp-pickup-definitions/default.json`

- `ownershipLockSeconds = 8`.
- `ownershipColorTransitionSeconds = 0.4`.

`src/client/pickups/xpShardRenderer.ts`

- Per-instance color uses tank identity while locked.
- Color transitions to the original neutral XP color after neutralization.

## 3. Tank identity colors and overhead triangles are implemented

`src/shared/fleet/tankIdentity.ts`

- Stable semantic identity palette for up to four tanks.

`src/client/presentation/tankIdentityMarker.ts`

- Downward camera-facing triangle.
- Dark outline.
- Visible through world geometry.
- Screen-stable scaling and distance fade.

`src/client/app/gameClient.ts:1222–1255`

- Local marker follows predicted/rendered local tank pose.
- Remote markers follow remote tank views.
- Local/remote sizes differ.
- Disabled opacity is reduced.
- Hidden in Single Player and when only one tank exists.

## 4. Explicit per-tank weapon firing context is present

`src/shared/weapons/weaponBehaviors.ts`

- Muzzle pose uses the firing tank's body, turret, and rig.
- Recoil is applied with the firing `tankId`.
- Shell ownership uses firing `tankId` and player attribution.
- MG and cannon events carry explicit tank identity.

This corrects one of the most severe defects in the first long-horizon branch.

## 5. Per-client horde relevance is implemented

`src/server/room.ts:1147–1284`

- Fleet clients receive horde relevance centered on their assigned tank.
- Local acknowledgements are assembled per client/tank.

`src/shared/sim/matchRuntime.ts:631–643`

- Horde sector materialization considers all living tanks rather than only the primary tank.

## 6. Basic allied cannon damage and knockback are implemented

`src/shared/projectiles/projectileSystem.ts:200–227, 373–447`

- Cannon shells test allied tank hurt volumes.
- Allied targets receive `friendlyCannon` damage.
- Friendly pre-defense damage uses 50% of equivalent self-splash.
- Target-side damage modification is invoked.
- Allied tanks receive a tank impulse.
- The owner retains normal rocket-jump self-damage/recoil behavior.

## 7. Collision solver is materially improved

`src/shared/fleet/fleetSystem.ts:46–117`

- Multiple iterative passes.
- Deterministic exact-overlap recovery.
- Corrected closing-velocity direction compared with the old branch.
- Inverse-mass positional split.
- Static-world resolution after pair separation.
- No allied contact damage.

---

# Merge-blocking findings

## P0 — Relic reveal still blocks the local player's gameplay

The design requires live, non-modal reward selection. The current relic path still uses legacy global flow states.

Evidence:

- `src/shared/progression/progressionSystem.ts:638–656`
  - `relicOpening` is a global `matchFlow`.
  - Relic reveal has **no normal deadline** and waits for acknowledgement.
- `src/shared/progression/progressionSystem.ts:875–887`
  - Any opening/revealing chest globally serializes all chest claims.
  - Global `teamProgression.activeSelection` blocks another claim.
- `src/shared/progression/progressionSystem.ts:890–1027`
  - Claiming a chest sets global `matchFlow = 'relicOpening'` and later `relicSelection`.
- `src/client/app/gameClient.ts:1258–1260`
  - Input sending returns early whenever `progressionInput.active()`.
- `src/client/app/gameClient.ts:1661–1681`
  - Relic opening/selection activates the exclusive progression input context, cancels charge, clears fire state, and clears Driver edges.

Result:

```text
world simulation continues
but the selecting player's driving/aiming/firing is stopped
```

This is not the required live reward behavior.

Required correction:

- store relic reward/reveal state per tank;
- do not use global `matchFlow` to represent a tank's reward UI;
- retain gameplay input while a bounded relic overlay is visible;
- add a finite auto-dismiss/acknowledgement policy;
- allow different tanks to resolve separate chests concurrently where world-claim rules permit.

## P0 — Relic trigger dispatch can activate the wrong tanks' relics

`src/shared/progression/progressionSystem.ts:1289–1329`

For every trigger event, the system loops every fleet tank and dispatches every tank's relic stacks. It then overwrites/attaches that iterated tank's `tankId` to the same event.

A Tank B cannon kill can therefore cause Tank A's cannon-kill relic to execute against Tank A, even though Tank A did not cause the event.

The comment claims “Tank A never receives Tank B's relic triggers,” but the loop implements the opposite for source-scoped events.

Required correction:

- source-scoped events (`cannonFired`, `cannonHit`, `enemyKilled`, `dashHit`, `landed`, `airborneTick`, `wipeout`) must dispatch only to the event's owning TankId;
- genuinely fleet-wide events such as wave clear may intentionally iterate tanks;
- target-scoped events must use target TankId;
- preserve source/target distinction rather than replacing event identity during iteration.

## P0 — Relic acquisition still uses global/primary projection paths

`src/shared/progression/progressionSystem.ts:169–179`

- Per-tank inventories grant capabilities into global `ctx.capabilities`.

`src/shared/progression/progressionSystem.ts:947–999`

- Relic acquisition uses global max-integrity resolution/repair paths.
- Primary/team relic mirrors and the global projector remain involved.
- Claiming tank's projector is not the sole authoritative acquisition boundary.

`src/shared/progression/progressionSystem.ts:1533–1545`

- A tank projector exists, but falls back to `ctx.rules` when tank rules are unavailable.

`src/shared/progression/relicEffectRegistry.ts`

- Registry-level `usedOnce` and enemy-debuff state are shared globally.
- Several indirect relic damage applications omit fleet attribution.

`src/shared/combat/tankContactCombat.ts`

- Roadkill capability and tuning still use global capability/resolver access rather than the active tank's complete relic runtime.

Result: relic stack storage is per tank, but capability, trigger, once-state, and some effect execution are not reliably isolated.

## P0 — Per-tank stat resolution is not truly independent

`src/shared/fleet/tankRules.ts:100–108`

```ts
const matchBase = this.matchRules.resolver.resolve(statId);
return this.resolver.resolveWithBase(statId, matchBase);
```

The tank resolver composes over the already-resolved shared match value.

Consequences:

- match-global modifiers can leak into all tanks;
- difficulty/global modifiers can be applied twice depending on how base/modifiers were seeded;
- tank resolver cache invalidation does not necessarily track later shared-resolver changes;
- this contradicts the required “genuinely isolated StatResolver per tank.”

Required correction:

- make tank rules own the complete authoritative tank stat base and tank modifiers;
- copy/apply intended difficulty/fleet modifiers exactly once;
- resolve tank stats directly from the tank resolver;
- keep match resolver only for truly global stage/enemy/match values.

## P0 — Weapon damage archetype factors are applied twice

Weapon profiles already resolve damage through the per-tank rules context.

`src/shared/progression/progressionSystem.ts:1381–1398` multiplies the archetype damage factor again inside `modifyEnemyDamage`.

This produces squared factors, for example:

```text
Scout 0.92 → approximately 0.8464
Siege 1.28 → approximately 1.6384
```

Remove the second archetype multiplier. Damage modification should apply relic/conditional effects to an amount that already contains the tank's resolved archetype/build value.

## P0/P1 — Impulse op-log reconciliation is not fully TankId-scoped

`src/shared/effects/tankImpulseSystem.ts:95–105`

The live wire contains mandatory `tankId`, and per-tank impulse sequence is tracked. However:

```ts
recordOp(opState, 'i', impulseSeq)
```

records the operation without TankId/player identity.

If the client reconcile path accepts identity-less impulse operations as local-compatible, another tank's historical impulse can enter the local predictor replay even though live impulse messages are filtered correctly.

Required correction:

- include TankId and relevant player/station identity in impulse op-log entries;
- filter local op replay strictly to the authenticated client's assigned tank;
- add a two-tank simultaneous recoil/knockback reconciliation test.

---

# Significant incomplete work

## P1 — Allied cannon collision order can hit a tank through a wall

In `projectileSystem.ts`, allied tank sweep is evaluated before ground/static obstacle collision, without comparing earliest time-of-impact against a swept world hit.

A fast shell can choose an allied tank behind a wall before the later obstacle test.

Required:

- compute earliest authoritative TOI among static world, allied tank, and other applicable collision targets;
- explode at the earliest contact;
- retain owner launch grace/exit-volume semantics.

## P1 — Allied knockback does not fully use target archetype physics

The allied impulse path does not clearly apply the target tank's authored mass/knockback resistance. `TankImpulseSystem` uses the shared hard horizontal cap.

Required:

- target mass and knockback-resistance scaling;
- per-tank hard cap where archetypes differ;
- validate full knockback remains when Friendly Shield reduces damage to zero.

## P1 — Friendly Shield presentation copy is outdated

`content/relics/friendly_shield.json` still says:

```text
Reduce Cannon self-damage...
```

It should explicitly include self and allied cannon blast damage. The current content is mechanically ambiguous to players.

## P1 — Allied collision deliberately permits persistent overlap

`src/shared/fleet/fleetSystem.ts:71`

```ts
minDistance = (ra + rb) * 0.9
```

This intentionally permits about ten percent overlap, while the correction design required no persistent overlap.

The solver also lacks robust swept/high-speed pair collision for tanks crossing between frames during Dash or strong cannon launch.

Required:

- use full authored separation distance or a clearly justified tiny skin;
- add swept/substep handling for high-speed crossings;
- add wall-adjacent and head-on Dash tests.

## P1 — Player progression remains a mutable duplicated mirror

`FleetPlayerMatchState.progression` remains a full mutable object and is still serialized/used for `localOffer`.

It is documented as non-authoritative, but duplicated mutable state can drift.

Safer final architecture:

- remove the stored player progression mirror;
- project assigned tank progression into a per-client DTO at serialization/HUD boundaries;
- retain only player statistics on player state.

## P1 — Invalid player ownership still silently falls back to Tank 0

`src/shared/progression/progressionSystem.ts:317–322`

```ts
return assignment?.tankId ?? 0;
```

An invalid/missing player can be routed to Tank A through a legacy adapter. Fleet-critical paths should return null/reject, never silently choose Tank 0.

## P1 — Relic acknowledgement remains fixed Driver/Gunner based

`src/server/room.ts:194–198, 785–793`

- Connected relic acknowledgers are represented as one legacy Driver and one legacy Gunner.
- It cannot correctly represent two Drivers/two Gunners across multiple Split tanks.

This must become authenticated player/tank/station acknowledgement—or be removed in favor of a bounded automatic live reveal.

## P1 — Rematch consent is not four-player voting

`src/server/room.ts:796–801`

One client's rematch request returns the whole room to lobby immediately. The original fleet design expected every connected player to participate in rematch readiness/consent.

## P1 — Marker anchor height is hardcoded

`src/client/app/gameClient.ts:1233–1251`

Every marker uses `body.y + 2.3`, despite the design requiring authored rig marker height, measured bounds, then fallback.

This is acceptable while all archetypes use one rig, but it will break visually once true distinct tank models arrive.

## P1 — Tank archetypes are still mostly stat presets

The current archetypes expose tank/loadout definition IDs, but presently bind the same default tank and default loadout. `TankRulesRuntime.rig` also returns the shared mode tank rig.

The system has a selection seam, but not yet distinct vehicle rigs/loadouts as requested.

## P1 — Protocol version was not visibly advanced for the correction contract

The correction changes snapshot/state semantics and adds/changes fleet authority behavior. Protocol compatibility should be explicitly reviewed and version-bumped if old expansion clients are not compatible. The active docs required explicit protocol changes rather than silent reinterpretation.

---

# Qualification gap

The branch report claims C0–C10 complete, but also admits:

- classic relic reveal still uses legacy acknowledgement;
- the eight-layout browser matrix is only partially covered.

Executed browser evidence in the report is limited to:

- two Solo tanks;
- identity marker checks, including four Solo markers.

The following full browser/runtime matrix remains unproven:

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

It also lacks complete browser evidence for:

- Split shared progression and paired offers;
- concurrent tank reward overlays;
- tank-local relic effects across two tanks;
- XP lock → neutral collection between real clients;
- allied cannon launch + Friendly Shield;
- reconnect during reward/relic state;
- high-speed allied collision near static geometry.

I could not rerun `npm ci`, TypeScript, Vitest, or Playwright in the audit container because dependencies were not present and external package access was unavailable. Therefore reported test results were reviewed as documentation, while the merge verdict is based on direct source analysis.

---

# Recommended next repair order

## R1 — Finish truly isolated TankRulesRuntime

- remove shared-resolver composition;
- apply global difficulty/fleet factors exactly once;
- remove duplicate archetype damage factor;
- resolve per-tank rig/loadout correctly;
- add direct Tank A/B modifier isolation tests.

## R2 — Correct tank-local relic execution

- dispatch source events only to source tank;
- dispatch target events only to target tank;
- iterate all tanks only for intentional fleet-wide events;
- make capabilities, once-state, debuffs, projectors, damage modifiers, and trigger state tank-local;
- make acquisition project immediately into claimant tank only;
- audit indirect relic damage attribution.

## R3 — Replace global relic flow with live per-tank reward state

- no global `relicOpening/relicSelection` input lock;
- bounded per-tank reveal/selection state;
- finite auto-resolution/close deadline;
- gameplay input remains live;
- multiple tanks can hold independent reward states;
- Reward Guard remains bounded/server-authoritative.

## R4 — Finish netcode identity hardening

- TankId in every impulse op-log entry;
- strict local op filtering;
- remove Tank 0 ownership fallbacks;
- remove client `playerId` field from upgrade submit wire;
- replace legacy Driver/Gunner relic acknowledgement.

## R5 — Harden cannon/world collision and tank physics

- earliest TOI across world/allied tanks;
- target mass/resistance for knockback;
- full authored tank separation;
- high-speed sweeps/substeps;
- wall-adjacent collision qualification;
- update Friendly Shield copy.

## R6 — Complete fleet UX and qualification

- rig-derived marker heights;
- real archetype rigs/loadouts or explicitly defer them;
- four-player rematch consent;
- protocol version review;
- full eight-layout browser matrix;
- reconnect/reward/collision/cannon soak.

---

# Merge recommendation

**Do not merge into `main`.**

Continue from this correction branch or create a narrowly scoped follow-up branch such as:

```text
codex/ex-fleet-correction-finalization
```

The completed work is valuable and should be preserved. The next pass should not restart the fleet expansion; it should close the P0 authority gaps above and then execute the full browser matrix.
