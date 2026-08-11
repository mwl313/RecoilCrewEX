# RecoilCrewEX — Fleet Correction Finalization Design
## Isolated Tank Rules, Tank-Local Relics, Live Reward Controls, Correct Reconciliation, and Release Qualification

**Status:** Binding finalization specification  
**Repository:** `mwl313/RecoilCrewEX`  
**Audited baseline branch:** `codex/ex-fleet-correction-long-horizon`  
**Recommended implementation branch:** `codex/ex-fleet-correction-finalization-long-horizon`  
**Source audit:** `docs/multiplayer-expansion/RECOILCREW_EX_CORRECTION_PROGRESS_AUDIT.md`  
**Active visual authority:** `docs/UI_DESIGN_SYSTEM.md`  

---

# 0. Purpose

The correction branch successfully established the core RecoilCrewEX fleet product:

- one authoritative match containing multiple player tanks;
- Solo and Split-control fleet compositions;
- Tank-owned XP, levels, upgrade queues, completed builds, and relic stacks;
- shared progression for the Driver and Gunner of one Split tank;
- per-tank XP shard ownership, identity colors, and timed neutralization;
- overhead triangular tank markers;
- explicit per-tank weapon firing context;
- per-client horde relevance;
- basic allied cannon damage and knockback;
- improved allied tank separation.

These systems are valuable and must be preserved.

The branch is not merge-ready because several remaining systems still use shared or primary-tank authority underneath the fleet-facing data model. The finalization pass must remove those hidden coupling points without restarting the fleet expansion.

The purpose of this document is to define exactly how to finish the correction safely.

---

# 1. Authority and precedence

When requirements conflict, use this order:

1. This Fleet Correction Finalization Design
2. `RECOILCREW_EX_FLEET_CORRECTION_DESIGN.md`
3. `RECOILCREW_EX_FLEET_CORRECTION_IMPLEMENTATION_PLAN.md`
4. `RECOILCREW_EX_CORRECTION_PROGRESS_AUDIT.md`
5. `RECOILCREW_EX_FLEET_MULTIPLAYER_EXPANSION_DESIGN.md`, except superseded sections
6. `docs/UI_DESIGN_SYSTEM.md` for visual grammar
7. Current code and tests

This document does not reverse the successful tank-owned progression correction.

Binding progression authority remains:

```text
TankId
├── XP
├── level
├── pending level-ups
├── active level transaction
├── completed upgrade build
├── relic inventory
├── relic trigger state
└── Reward Guard
```

Players own identity, connection, station, and contribution statistics. They do not own authoritative XP or builds.

---

# 2. Final product invariants

The final branch must satisfy all of the following:

1. Every tank resolves its own complete movement, weapon, integrity, upgrade, relic, and temporary-effect statistics.
2. A modifier installed for Tank A cannot affect Tank B unless an effect is explicitly authored as fleet-wide.
3. No generic fleet combat path silently falls back to Tank 0.
4. A Split tank's Driver and Gunner always see one shared tank level/build/relic state.
5. Upgrade and relic presentation never stops normal gameplay input.
6. Reward Guard remains short, bounded, server-authoritative, non-stacking, and independent of overlay dismissal.
7. Relic trigger execution is routed by explicit source, target, or fleet scope.
8. Relic capabilities, once-only state, cooldown state, and trigger state are tank-local unless explicitly world-scoped.
9. A local predictor replays only operations belonging to its authenticated controlled tank.
10. Cannon shells cannot hit an allied tank through static world geometry.
11. Allied cannon damage remains 50% of equivalent self-splash before target defenses.
12. Friendly Shield is resolved from the target tank and reduces damage but not knockback.
13. Allied cannon knockback respects the target tank's authored mass/resistance and safety limits.
14. Allied tanks do not remain visibly overlapped after collision resolution.
15. High-speed Dash and cannon-launched tanks cannot tunnel through one another.
16. Tank identity marker height resolves from the selected rig/model rather than one global magic offset.
17. Rematch consent works for every connected fleet player.
18. Protocol/state semantic changes are versioned and tested.
19. Every supported 1–4 player fleet composition has real browser qualification evidence.
20. Existing Single Player and classic one-Split-tank Multiplayer remain supported.

---

# 3. Scope preservation

Do not discard or rewrite the successful systems listed below unless a focused change is required:

- `TankProgressionState` on `TankEntityState`;
- paired Driver/Gunner offers for one Split-tank level-up;
- `sourceTankId` progression attribution;
- owner-locked XP shards and neutralization timing;
- tank identity palette;
- overhead triangle marker design;
- `WeaponFireContext` and correct per-tank muzzle/recoil ownership;
- per-client horde trackers;
- `friendlyCannon` damage source;
- 50% friendly cannon damage coefficient;
- target-side Friendly Shield routing;
- current Reward Guard timing:
  - level-up: 2.0 seconds;
  - relic: 2.5 seconds;
  - rearm: 7 seconds;
- one authoritative match and shared horde/world/stage.

The finalization pass is not permission to recreate the original one-tank architecture.

---

# 4. Current merge blockers

The source audit identified these remaining defects.

## 4.1 Tank rules still compose over the shared resolved value

`TankRulesRuntime.resolve()` currently does:

```ts
const matchBase = this.matchRules.resolver.resolve(statId);
return this.resolver.resolveWithBase(statId, matchBase);
```

This makes tank-local resolution depend on an already-resolved shared value. Shared modifiers can leak into all tanks, and difficulty/archetype/build effects can be applied more than once.

## 4.2 Weapon archetype damage is applied twice

Weapon damage is already resolved through the firing tank's rules. `ProgressionSystem.modifyEnemyDamage()` then multiplies the archetype damage factor again.

## 4.3 Relic trigger dispatch iterates every tank for source-owned events

A Tank B cannon kill can dispatch the same source event through Tank A's relic stack because the dispatcher loops every tank and overwrites the event TankId.

## 4.4 Relic runtime state remains partly global

The current branch still contains global or primary compatibility paths for:

- capability grants;
- `usedOnce` state;
- enemy debuff storage;
- relic acquisition projection;
- some integrity repair;
- roadkill capability/tuning;
- indirect relic damage attribution;
- team relic mirrors.

## 4.5 Reward input remains exclusive instead of layered

`progressionUpgrade` and `progressionRelic` are exclusive input contexts. While active they clear or suppress gameplay movement, aim, and weapon input. Relic reveal also uses global `matchFlow` states and legacy acknowledgements.

## 4.6 Reconciliation operation identity is incomplete

Internal `OpEntry` supports TankId/player identity, but impulse operations are recorded without it and the network protocol strips identity from the op log.

## 4.7 Cannon collision is not one unified earliest-contact query

Allied tank sweep and world collision are not resolved through one common earliest-time-of-impact comparison for player cannon shells.

## 4.8 Allied cannon impulse ignores complete target physics

The current implementation does not fully use target mass, knockback resistance, or tank-local speed caps.

## 4.9 Allied collision deliberately permits overlap

The collision target distance is multiplied by `0.9`, intentionally allowing approximately 10% overlap. The solver also lacks robust high-speed crossing protection.

## 4.10 Mutable compatibility mirrors remain

Player progression, team relic state, and primary-tank reward state continue to exist as mutable compatibility mirrors. They can drift from authoritative tank state.

## 4.11 Fleet UX and qualification are incomplete

- marker anchor height is hardcoded;
- archetype rig/loadout resolution remains incomplete;
- rematch is not a full connected-player vote;
- the eight-layout browser matrix is incomplete.

---

# 5. Final tank-stat architecture

## 5.1 Stat ownership domains

Every stat must belong to one explicit domain.

### Global match domain

Examples:

```text
stage timing
horde population policy
enemy level curve
world gravity policy where intentionally global
map/arena rules
score/result rules
```

These remain on `MatchRules` or match systems.

### Tank domain

Examples:

```text
tank.maxIntegrity
tank.forwardSpeed
tank.accel
tank.steerLow
tank.steerHigh
tank.dashImpulse
tank.dashCooldown
tank.jumpHeight
tank.mass
tank.knockbackResistance
weapon.mgDamage
weapon.mgRate
weapon.mgRange
weapon.cannonDamage
weapon.cannonCooldown
weapon.cannonRadius
weapon.cannonKnockback
weapon.cannonRecoilImpulse
progression.magnetRadius
progression.xpMultiplier
```

These must resolve directly from one tank-owned resolver.

No stat should be ambiguously resolved from both the global and tank resolver.

## 5.2 Tank resolver construction

`MatchRules.createTankResolver()` already creates a resolver from the immutable base block and applies difficulty modifiers. Preserve that seam.

The final `TankRulesRuntime.resolve()` must become:

```ts
resolve(statId: string): number {
  return this.resolver.resolve(statId);
}
```

Do not compose over `matchRules.resolver.resolve(statId)`.

The tank resolver must receive each intended layer exactly once:

```text
base content stat block
→ applicable difficulty/fleet modifiers
→ selected archetype modifiers
→ tank upgrade modifiers
→ tank relic modifiers
→ temporary tank modifiers
→ cap/final resolution
```

## 5.3 Global modifier migration

Audit every modifier currently installed on `MatchRules.resolver`.

For each modifier:

```text
truly global
→ keep on match resolver

tank-specific
→ install on the relevant TankRulesRuntime only

legacy one-tank adapter
→ migrate or isolate behind an explicitly named compatibility function
```

Do not rely on source-name prefixes alone. Verify the destination by effect semantics.

## 5.4 Revision and client projection

Each tank owns independent:

```text
rulesRevision
movementRulesRevision
movement/config snapshot block
```

A modifier change on Tank A must not advance Tank B's revision.

Per-client snapshots should send the local controlled tank's movement block. Remote tanks need only authoritative replicated state unless a UI requires comparison values.

## 5.5 Remove duplicate archetype damage

Once weapon damage is resolved through `TankRulesRuntime`, `modifyEnemyDamage()` must not multiply `archetypeFactorFor()` again.

Correct pipeline:

```text
weapon base profile
→ firing tank resolver, including archetype/build
→ relic conditional outgoing multiplier
→ target debuff/defense
→ final authoritative damage
```

Add tests with asymmetric Scout and Siege tanks proving the factor applies once.

## 5.6 Rig and loadout resolution

`TankRulesRuntime.rig` must resolve from the selected tank definition, not always `matchRules.tank.rig`.

The runtime should own or reference:

```ts
selectedTankDefinition: TankDefinition;
selectedLoadoutDefinition: LoadoutDefinition;
```

The server validates the archetype registry and binds those definitions when constructing each `TankRuntime`.

It is acceptable for several initial archetypes to reuse the same asset, but the architecture and report must describe that truthfully. Do not claim distinct visual tanks if the content still reuses one rig.

---

# 6. Final tank-local relic architecture

## 6.1 Separate immutable recipes from mutable runtime state

The effect-handler registry may remain match-shared if it is immutable and stateless.

Mutable relic state must not live in one global registry.

Create a tank-owned runtime, conceptually:

```ts
interface TankRelicRuntime {
  tankId: TankId;
  inventory: TankRelicState;
  projector: RelicStatProjector;
  damageModifiers: RelicDamageModifiers;
  capabilities: TankCapabilityState;
  triggerState: TankRelicTriggerState;
  onceTokens: Set<string>;
}
```

Possible implementation location:

```text
src/shared/progression/tankRelicRuntime.ts
```

`TankRuntime` or `ProgressionSystem` may own the instances, but ownership must be by TankId.

## 6.2 Trigger event identity

Replace the ambiguous optional `tankId` trigger contract with explicit source/target scope.

Recommended event base:

```ts
interface RelicEventIdentity {
  sourceTankId: TankId | null;
  sourcePlayerId: PlayerId | null;
  targetTankId: TankId | null;
}
```

Examples:

```ts
{ type: 'cannonFired', sourceTankId }
{ type: 'enemyKilled', sourceTankId, sourcePlayerId, enemyId, source }
{ type: 'damageAppliedToEnemy', sourceTankId, enemyId, source }
{ type: 'damageAppliedToTank', sourceTankId, targetTankId, amount, source }
{ type: 'waveCleared', waveId }
{ type: 'tankWipeout', targetTankId }
```

Never take one event and overwrite its TankId while iterating inventories.

## 6.3 Trigger routing table

### Source-tank-only events

Dispatch only to `sourceTankId`:

```text
cannonFired
cannonHit
enemyKilled
dashHit
landed
airborneTick
groundPound
MG-hit relic events
cannon cooldown refunds
kill repairs
kill explosions
```

### Target-tank-only events

Dispatch only to `targetTankId`:

```text
incoming damage reactions
tank wipeout/revive
conditional incoming reduction
Reward Guard-adjacent target effects
```

### Intentional all-tank events

The system may iterate all tanks only for explicitly fleet-wide stage events:

```text
waveCleared
stageCleared
```

Even then, each tank executes only its own inventory and trigger state.

## 6.4 Capabilities

Replace global `ctx.capabilities` use for vehicle gameplay with per-tank capabilities.

Examples:

```text
cannon.charge
tank.roadkillContact
tank.phaseDash
weapon.twinShell
```

API concept:

```ts
tankRuntime.capabilities.has(id)
tankRuntime.capabilities.grant(id, source)
tankRuntime.capabilities.revokeSource(source)
```

Global capability state may remain only for truly match-wide features.

## 6.5 Once-only state

Phoenix Core and any future one-use relic must consume a token on the owning tank only.

```text
Tank A Phoenix consumed
→ Tank A cannot use it again
→ Tank B's Phoenix remains available
```

No global `usedOnce` set may decide tank-local consumption.

## 6.6 Enemy debuffs

Enemy debuffs are world state caused by a tank-owned relic. Preserve source identity.

Recommended storage:

```ts
Map<EnemyId, Map<RelicDebuffKey, DebuffContribution>>
```

A contribution contains:

```text
sourceTankId
relic/effect ID
magnitude
expiresAt
stacking rule
```

This supports two tanks applying the same debuff without one silently overwriting the other.

The authored description decides whether the debuff benefits all attackers. For current Armor Shred wording—"enemies take +10% damage"—the effect may remain world-visible after Tank A applies it. That is not the same as giving Tank B the relic.

## 6.7 Indirect relic damage attribution

Relic-triggered damage must retain the source tank and player where known.

Examples:

```text
Death Mark explosion
Ground Pound
roadkill
chain reaction initiated by a relic effect
```

This attribution controls:

```text
XP ownership
kill statistics
further source-tank relic triggers
barrel chain ownership
```

Do not call `applyEnemy(..., 'relic')` without attribution when the triggering tank is known.

## 6.8 Acquisition boundary

Relic acquisition must execute through the claimant tank runtime only:

```text
claim chest by Tank B
→ validate Tank B inventory
→ add stack to Tank B
→ install/reproject Tank B modifiers
→ grant Tank B capabilities
→ calculate Tank B max-integrity delta
→ repair Tank B by gained max amount
→ emit Tank B reward state
```

Do not reproject the team mirror first.

Primary/team relic state may be derived for old tests/UI only during migration. It must not remain authoritative.

## 6.9 Relic audit matrix

Audit every relic and record:

```text
owner scope
trigger scope
modifier destination
capability destination
once-state destination
source attribution
world effect behavior
Split-control behavior
```

At minimum verify:

```text
Magnet Core
Heat Sink
Covering Fire
Double Jump
Vampire Rounds
Friendly Shield
Hearty Tank
Dash Refund
Air Master
HE Payload
Roadkill
Aerial Master
Ground Pound
Momentum Shield
Armor Shred
Bullet Time
Twin Shell
Death Mark
Glass Cannon
Safe Haven
Rapid Reload
Iron Will
Last Resort
Phase Dash
XP Surge
Phoenix Core
Unstoppable
Apex Predator
```

---

# 7. Live per-tank reward architecture

## 7.1 No global reward flow lock

Do not represent one tank's reward UI through global:

```text
matchFlow = relicOpening
matchFlow = relicSelection
teamProgression.activeSelection
```

`matchFlow` should continue to describe the shared match state:

```text
playing
clear
gameOver
results
```

Tank rewards live under tank progression/relic state.

## 7.2 Tank reward state

Recommended:

```ts
interface TankRewardState {
  activeUpgrade: TankLevelUpTransaction | null;
  activeRelicReveal: TankRelicRevealState | null;
  queuedRelicReveals: TankRelicRevealState[];
}
```

A Split tank's occupants see the same tank reward transaction, but only their authorized station offer.

Different tanks may have active reward states simultaneously.

## 7.3 Upgrade selection while playing

The current paired-role policy remains:

```text
Split tank levels once
→ Driver gets Driver offer
→ Gunner gets Gunner offer
→ both selected effects enter one tank build
```

Gameplay continues while offers are active.

The selection layer should use direct hotkeys:

```text
1 → card 1
2 → card 2
3 → card 3
```

Do not use WASD or mouse movement for card navigation during active combat.

Mouse movement must continue controlling the camera. Mouse buttons must continue controlling weapons.

## 7.4 Layered input, not exclusive contexts

Replace exclusive `progressionUpgrade/progressionRelic` input ownership with:

```text
GameplayInputLayer
+
RewardHotkeyLayer
```

The reward layer listens only for reward-specific key edges and does not clear gameplay-held state.

Conceptually:

```ts
interface RewardHotkeyFrame {
  directIndex: 0 | 1 | 2 | null;
  dismiss: boolean;
}
```

The InputManager remains in gameplay context while a live reward is visible.

Do not call `clearAll()` merely because a reward appeared.

## 7.5 Relic reveal behavior

Current relic chests resolve one predetermined relic rather than presenting three choices. Therefore the reveal should not require an acknowledgement that blocks progression.

Recommended flow:

```text
chest claims to Tank B
→ opening animation ~0.65s
→ relic applied authoritatively
→ Tank B reveal panel appears
→ minimum readable time ~0.75s
→ auto-dismiss by ~3.0s
```

The player may optionally dismiss after the minimum readable time, but no acknowledgement is required for game authority.

The reveal is presentation, not a match state.

If future relic choices are introduced, they use the same live hotkey layer and finite server deadline.

## 7.6 Reward Guard

Preserve the existing server-authoritative guard:

```text
level-up: 2.0s
relic: 2.5s
rearm: 7.0s
```

Guard does not:

- extend while the overlay remains open;
- stack from both Split occupants;
- restart from repeated UI messages;
- depend on client acknowledgement;
- block allied cannon knockback unless normal damage invulnerability policy intentionally does so.

## 7.7 Server authority

Upgrade selection messages contain only:

```text
offerId
cardIndex
```

The server derives:

```text
authenticated player
assigned TankId
station
eligible active offer
```

Remove the obsolete optional client `playerId` field and the legacy role fallback after the protocol bump.

Relic reveal messages should not need Driver/Gunner role acknowledgement.

---

# 8. Netcode identity and reconciliation finalization

## 8.1 Operation identity must be mandatory

Every Driver operation and impulse operation must contain:

```ts
interface OpEntry {
  o: number;
  k: 'd' | 'i';
  s: number;
  tankId: TankId;
  playerId: PlayerId | null;
}
```

For server-generated allied cannon impulses, `playerId` may identify the impulse source player if useful, while `tankId` identifies the target tank whose predictor may replay it. If one field cannot represent both, add explicit `sourcePlayerId` and `targetTankId` rather than overloading meaning.

## 8.2 Record impulse identity

`TankImpulseSystem.apply()` must call `recordOp()` with TankId identity.

```ts
recordOp(opState, 'i', impulseSeq, {
  tankId: spec.tankId,
  playerId: controlledPlayerForTank(spec.tankId) ?? undefined,
});
```

## 8.3 Protocol representation

The snapshot protocol must preserve operation identity. Do not narrow op-log entries back to `{o,k,s}`.

Prefer sending an already-filtered local operation log in `LocalAckBlock`:

```ts
interface LocalAckBlock {
  playerId: PlayerId;
  tankId: TankId;
  driverInputSeq: number;
  gunnerInputSeq: number;
  actionSeq: number;
  impulseSeq: number;
  opLog: OpEntry[];
}
```

Server-side filtering is safer than asking every client to filter a shared log.

## 8.4 Local replay

The predictor rejects every operation whose target TankId differs from the authenticated local assignment.

Legacy identity-less entries may be accepted only under an explicit protocol-version compatibility path. They must not be treated as local by default in the final protocol.

## 8.5 Simultaneous-operation tests

Test:

```text
Tank A fires cannon while Tank B receives allied knockback
Tank A and Tank B both Dash/recoil in one tick
Two Split crews generate Driver operations simultaneously
reconnect during unacknowledged impulse
```

Each predictor must replay only its own tank's ordered operations.

---

# 9. Cannon collision and allied impulse finalization

## 9.1 Unified earliest contact

For each cannon movement segment, build collision candidates with time of impact:

```ts
interface ProjectileImpactCandidate {
  toi: number;
  kind: 'world' | 'allyTank' | 'enemy' | 'ground';
  targetId?: number;
  point: Vec3;
}
```

Choose the smallest TOI.

Tie rule:

```text
world/ground wins an equal-time tie
```

This prevents damage through a wall face.

Do not perform allied sweep as an unconditional early branch before world comparison.

## 9.2 Owner launch grace

The firing tank is excluded only until the shell has exited its owner hurt volume or a short deterministic launch grace has elapsed.

Other allied tanks are valid cannon collision targets immediately.

## 9.3 Friendly damage

Preserve:

```text
friendly pre-defense damage
= equivalent self-splash damage × 0.5
```

Then:

```text
target Friendly Shield
→ target incoming defenses
→ integrity loss
```

MG, Dash, normal collision, and landing do not damage allied tanks.

## 9.4 Friendly Shield copy

Update the player-facing description to state that it reduces self and allied cannon blast damage.

It must not imply that it reduces knockback.

## 9.5 Target mass and resistance

Do not use maximum integrity as a hidden proxy for mass.

Introduce or resolve explicit tank physics values, for example:

```text
tank.mass
tank.knockbackResistance
tank.hardHorizontalSpeedCap
```

Provide safe defaults matching current Striker behavior.

Allied impulse magnitude:

```text
authored radial impulse
× distance falloff
× target knockback response
÷ target mass normalization
```

The final value is applied through `TankImpulseSystem` to preserve authoritative reconciliation.

Friendly Shield does not change impulse magnitude.

## 9.6 Owner behavior

The firing tank continues using its current cannon recoil and self-splash model.

Do not add a second allied-blast impulse to the firing tank unless the product design is explicitly changed later.

---

# 10. Allied tank collision finalization

## 10.1 Separation distance

Use:

```text
radiusA + radiusB - tiny numerical skin
```

A skin of a few centimeters is acceptable. A 10% overlap factor is not.

## 10.2 Relative velocity

Resolve the pair's relative normal closing velocity once, distributing the correction by inverse mass.

Preserve tangential velocity.

Do not separately damp each tank with inconsistent signs.

## 10.3 Iterative solve

Use deterministic stable TankId order and 2–4 iterations for piles.

After each pair correction:

- enforce arena bounds;
- resolve static world collision;
- restore valid terrain height/ground state;
- verify no NaN/Infinity.

## 10.4 High-speed crossing

Dash and allied cannon impulse can move a tank farther than its collision radius in one step.

Use one of:

- bounded movement substeps based on maximum relative displacement;
- swept circle/capsule pair tests;
- both, when needed.

The solver must detect tanks crossing between endpoints, not only endpoint overlap.

## 10.5 No allied contact damage

Collision response remains physical separation/velocity response only.

No integrity damage from:

```text
normal allied contact
Dash into ally
cannon-launched ally hitting another ally
```

unless a future explicit modifier changes that rule.

---

# 11. Compatibility-state removal

## 11.1 Player progression mirror

Remove mutable authoritative-looking progression from `FleetPlayerMatchState`.

Player state should contain:

```text
identity
assignment
connection
ready state
statistics
```

When serializing to a client, derive a local DTO from the assigned tank:

```ts
interface LocalTankProgressionView {
  tankId: TankId;
  level: number;
  currentXp: number;
  xpForNextLevel: number;
  pendingLevelUps: number;
  upgradeSummary: ...;
  localStationOffer: ...;
}
```

## 11.2 Team relic mirror

Remove `teamProgression.relicStacks` as a runtime authority.

If legacy presentation/tests require a primary-tank projection temporarily, expose it through an explicitly named derived adapter and list its removal criteria.

## 11.3 Tank 0 fallbacks

Fleet-critical APIs return null/reject/throw for missing TankId.

Forbidden:

```ts
return assignment?.tankId ?? 0;
```

Compatibility fallback to Tank 0 may exist only in a function explicitly named as a legacy single-tank adapter and never in network authority or multi-tank combat.

---

# 12. Identity marker and archetype finishing

## 12.1 Marker anchor

Resolve marker vertical anchor in this order:

1. authored rig field such as `identityMarkerHeight`;
2. measured loaded model bounds plus margin;
3. fallback constant.

Recommended rig addition:

```ts
identityMarkerHeight?: number;
```

The marker follows the rendered local/remote pose exactly as it does now.

## 12.2 Archetype content truth

The architecture must resolve each archetype's declared tank definition and loadout.

If current assets are reused, state that clearly. Do not fabricate visual differentiation.

At minimum, prove different archetypes can bind distinct loadouts and rigs without changing code.

## 12.3 Identity consistency

The same semantic TankIdentityColorId remains the source for:

```text
overhead triangle
locked XP shards
minimap marker
fleet lobby slot
HUD row
results row
reward accent
```

---

# 13. Rematch and reconnect

## 13.1 Rematch vote

One player's rematch request must not unilaterally reset the entire fleet.

Track:

```ts
Set<PlayerId> rematchVotes;
```

Required votes are all currently connected non-spectator players.

On disconnect, recalculate the required set safely.

Any change from results back to lobby clears votes.

## 13.2 Reconnect during rewards

Reconnect restores:

- TankId and station;
- tank progression;
- active station offer if unresolved;
- active relic reveal and remaining display time;
- Reward Guard authoritative remaining time;
- relic inventory and once-state;
- XP shard ownership deadlines.

The client cannot restart a guard or reward deadline by reconnecting.

---

# 14. Protocol versioning

The finalization changes:

- op-log identity;
- reward state representation;
- local progression DTO;
- relic acknowledgement/removal;
- possibly tank physics fields.

Review compatibility and deliberately bump `PROTOCOL_VERSION` if old correction clients cannot interpret the new state.

Update protocol tests, full-round verification scripts, and clear rejection messaging.

Do not silently reinterpret old fields.

---

# 15. Required automated tests

## 15.1 Tank rules isolation

```text
Tank A upgrade changes Tank A only
Tank B relic changes Tank B only
Scout/Siege damage factor applies exactly once
Tank A revision changes; Tank B revision does not
```

## 15.2 Relic trigger routing

```text
Tank B cannon kill does not trigger Tank A Vampire Rounds
Tank B cannon hit does not trigger Tank A Rapid Reload
Tank A Dash hit does not trigger Tank B Dash Refund
wave clear triggers each tank's own Safe Haven once
Tank A Phoenix consumption does not consume Tank B Phoenix
```

## 15.3 Relic capability isolation

```text
Tank A Twin Shell does not add shells to Tank B
Tank A Roadkill capability does not enable Tank B roadkill
Tank A Phase Dash does not protect Tank B
Tank A Magnet Core does not alter Tank B magnet radius
```

## 15.4 Indirect attribution

```text
Tank A Death Mark explosion kill → Tank A XP
Tank A Ground Pound kill → Tank A XP
Tank A relic-triggered barrel chain → Tank A XP
```

## 15.5 Live rewards

```text
upgrade visible while Driver movement continues
upgrade visible while Gunner aim/fire continues
relic reveal visible while movement/fire continues
1/2/3 selects without clearing gameplay keys
relic reveal auto-dismisses
Reward Guard does not extend with overlay
Tank A and Tank B may hold reward states concurrently
```

## 15.6 Reconciliation

```text
simultaneous Tank A/B recoil
allied cannon knockback to Tank B while Tank A fires
identity preserved in op log and protocol
wrong-tank op never enters predictor replay
```

## 15.7 Cannon/world collision

```text
ally behind wall is not hit
ally in front of wall is hit
world wins equal-time tie
direct allied hit explodes at contact
Friendly Shield reduces damage only
knockback persists at zero shielded damage
```

## 15.8 Allied collision

```text
head-on driving
side scrape
exact overlap recovery
four-tank pile
Dash crossing
cannon-launched crossing
wall-adjacent collision
no persistent overlap
no NaN
no allied damage
```

## 15.9 Marker/archetype/rematch

```text
marker height follows rig metadata
identity color is consistent across world/minimap/shards
archetype definition/loadout resolves per tank
all connected players required for rematch
```

---

# 16. Browser qualification matrix

Run full browser qualification for:

```text
1 player  / 1 Solo tank
2 players / 1 Split tank
2 players / 2 Solo tanks
3 players / 1 Split + 1 Solo
3 players / 3 Solo tanks
4 players / 2 Split tanks
4 players / 1 Split + 2 Solo tanks
4 players / 4 Solo tanks
```

For each applicable layout verify:

- lobby assignment and vehicle choice;
- correct local camera/prediction;
- correct remote tank rendering/marker;
- independent XP/builds between tanks;
- shared build within one Split tank;
- weapon origin and ownership;
- reward input while moving/firing;
- relic isolation;
- XP shard ownership and neutralization;
- allied cannon damage/knockback;
- collision stability;
- reconnect;
- results/rematch.

Also run a four-client horde/cannon/reward soak.

---

# 17. Performance requirements

Measure before/after finalization:

```text
server step p50/p95/p99
snapshot bytes/client
op-log bytes/client
client frame interval
render submit
active projectiles
active reward UI count
audio/VFX duplication
```

The finalization must not:

- create one relic system per player when one per tank is sufficient;
- duplicate the horde per tank;
- broadcast unfiltered operation logs to every client;
- allocate reward DOM every frame;
- rebuild tank rules on every resolve;
- run unlimited collision substeps.

---

# 18. Migration phases

Implement in this dependency order.

## F0 — Authority and baseline

- add this design and audit to repository;
- change implementation state from misleading COMPLETE to FINALIZATION REQUIRED;
- capture baseline SHA/test status;
- create finalization branch;
- no gameplay changes.

## F1 — Tank rules and archetype damage

- direct isolated resolver;
- global/tank stat-domain audit;
- remove duplicate archetype factor;
- per-tank rig/loadout resolution;
- modifier/revision isolation tests.

## F2 — Tank-local relic runtime

- explicit source/target events;
- correct dispatch routing;
- per-tank capabilities/once-state/projector;
- source-tagged world debuffs;
- indirect attribution;
- full relic matrix.

## F3 — Live per-tank rewards

- tank reward state;
- remove global reward matchFlow dependency;
- layered input/hotkeys;
- auto-dismiss relic reveal;
- no role-based acknowledgement;
- concurrent tank reward tests.

## F4 — Reconciliation and protocol identity

- identity-required op entries;
- impulse record identity;
- server-filtered local op log;
- remove client playerId from selection;
- reject Tank 0 fallback;
- protocol bump/tests.

## F5 — Cannon and collision hardening

- unified earliest TOI;
- target mass/resistance;
- Friendly Shield copy;
- full separation distance;
- high-speed tank sweeps/substeps;
- physics tests.

## F6 — Compatibility, marker, rematch, archetype finishing

- derived progression DTO;
- remove mutable team/player mirrors;
- rig-derived marker height;
- per-archetype content binding;
- connected-player rematch vote;
- reconnect reward restoration.

## F7 — Full qualification

- all automated gates;
- eight-layout browser matrix;
- four-client soak;
- singleton/fallback audit;
- final report and clean state.

---

# 19. Forbidden shortcuts

Do not:

- restart the fleet expansion from `main`;
- discard successful correction work;
- keep `resolveWithBase(matchRules.resolver.resolve(...))` as a permanent bridge;
- solve relic isolation only by renaming global maps;
- iterate every tank for source-owned relic events;
- pause or suppress gameplay input for reward selection;
- tie Reward Guard duration to overlay duration;
- trust a client-supplied player/tank owner;
- accept identity-less impulse operations as local by default;
- let allied tank sweep beat an earlier wall collision;
- use max integrity as the permanent mass model;
- retain 10% visual tank overlap;
- hide failures by weakening tests;
- claim all vehicle archetypes have distinct assets when they do not;
- merge or push automatically.

---

# 20. Definition of done

The finalization is complete only when:

- [ ] Tank A modifiers cannot affect Tank B.
- [ ] Archetype weapon factors apply once.
- [ ] Every relic trigger routes to the correct source/target/fleet scope.
- [ ] Capabilities and once-state are tank-local.
- [ ] Indirect relic kills preserve TankId attribution.
- [ ] Upgrade and relic overlays never suppress normal gameplay controls.
- [ ] Relic reveals have finite automatic completion.
- [ ] Different tanks can hold reward states concurrently.
- [ ] Reward Guard remains bounded and exploit-resistant.
- [ ] Op-log and impulse reconciliation are strictly tank-scoped.
- [ ] No fleet-critical authority path silently falls back to Tank 0.
- [ ] Cannon uses earliest authoritative collision contact.
- [ ] Allied cannon damage and target Friendly Shield remain correct.
- [ ] Allied cannon knockback uses target physics.
- [ ] Allied tanks do not persistently overlap or tunnel at high speed.
- [ ] Marker height resolves from rig/model data.
- [ ] Rematch requires all connected fleet players.
- [ ] Protocol semantics are versioned.
- [ ] All eight fleet layouts pass browser qualification.
- [ ] Four-client soak passes without wrong-tank prediction or authority leaks.
- [ ] Existing Single Player and classic Split Multiplayer still pass.
- [ ] Implementation state and final report accurately describe remaining limitations.
- [ ] Work is committed locally on the dedicated finalization branch and left unmerged/unpushed.

Final invariant:

> Every gameplay effect in RecoilCrewEX must have an unambiguous authoritative owner and target. A tank's build, relics, prediction operations, rewards, damage, and physics may interact with other tanks only through explicit fleet rules—not through shared singleton state or compatibility fallbacks.
