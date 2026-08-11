# RecoilCrewEX — Fleet Correction Design
## Tank-Owned Progression, Fleet Identity, XP Ownership, Reliable Multi-Tank Combat, and Allied Cannon Interaction

**Status:** Binding corrective design  
**Repository:** `mwl313/RecoilCrewEX`  
**Baseline branch:** `codex/ex-fleet-expansion-long-horizon`  
**Target correction branch:** `codex/ex-fleet-correction-long-horizon`  
**Primary authority:** This document supersedes conflicting progression/ownership sections in the original Fleet Multiplayer Expansion Design.  
**Active visual authority:** `docs/UI_DESIGN_SYSTEM.md` remains active and must not be moved into `docs/legacy/`.

---

# 0. Purpose

The long-horizon fleet branch established a valuable foundation:

- one authoritative match with multiple tanks;
- stable `PlayerId` / `TankId` / station assignments;
- Solo and Split tank layouts;
- a 1–4 player fleet lobby;
- multi-tank rendering and enemy targeting;
- tank claimant IDs for relic chests;
- bounded Reward Guard state;
- archetype selection infrastructure.

The full source audit also found critical architectural and gameplay defects that must be corrected before merge.

This document defines the authoritative repair.

It does not restart the expansion. It completes and corrects the existing fleet foundation.

---

# 1. Corrected product invariants

The corrected RecoilCrewEX fleet model is:

```text
Fleet
├── Tank A
│   ├── one authoritative body/turret/loadout
│   ├── one XP pool
│   ├── one level
│   ├── one level-up queue
│   ├── one shared completed upgrade build
│   ├── one relic inventory
│   ├── one identity color
│   └── one Reward Guard
│
├── Tank B
│   └── completely independent progression/build/relic state
│
└── Players
    ├── own identity, connection, station, statistics, and input authority
    └── do NOT own authoritative XP or builds
```

Binding invariants:

1. XP is **tank-owned**, not fleet-shared and not player-owned.
2. A Split tank’s Driver and Gunner always share:
   - XP;
   - level;
   - level-up queue;
   - completed upgrades;
   - cumulative status;
   - relic inventory.
3. The player who caused the kill remains recorded for statistics, but `sourceTankId` determines progression ownership.
4. XP shards are temporarily locked to the source tank, use that tank’s identity color, then become neutral and collectible by any tank.
5. Each tank has one stable server-assigned identity color used throughout multiplayer presentation.
6. All multiplayer tanks have a downward triangular marker above the rendered model using the same identity color.
7. Each tank has a genuinely isolated stat resolver and relic runtime.
8. Every weapon action uses the firing tank’s body, turret, rules, loadout, attribution, and action sequence.
9. Cannon blasts can knock allied tanks.
10. Cannon is the only player weapon that damages allies.
11. Allied cannon damage equals 50% of the equivalent cannon self-splash damage before target defenses.
12. The target tank’s Friendly Shield reduces friendly cannon damage.
13. Friendly Shield does not suppress allied knockback unless a future effect explicitly says so.
14. The match never globally pauses for personal/tank rewards.
15. Existing Single Player and classic one-Split-tank Multiplayer remain valid fleet layouts.

---

# 2. Authority precedence

When requirements conflict, use this order:

1. This Fleet Correction Design
2. `RECOILCREW_EX_FLEET_CORRECTION_IMPLEMENTATION_PLAN.md`
3. `RECOILCREW_EX_LONG_HORIZON_FULL_CODE_AUDIT.md`
4. Original `RECOILCREW_EX_FLEET_MULTIPLAYER_EXPANSION_DESIGN.md`, except superseded sections
5. `docs/UI_DESIGN_SYSTEM.md` for visual grammar
6. Current code and tests

The following original statement is explicitly superseded:

```text
progression belongs to PlayerProgressionState
```

The replacement is:

```text
progression belongs to TankProgressionState
```

---

# 3. Current branch defects to correct

The supplied branch currently contains these release blockers:

## 3.1 Ownership and progression

- XP, level, queue, active offer, and upgrade summary live on `FleetPlayerMatchState`.
- Split occupants can diverge in level/build.
- shard collection awards `addPlayerXp(...)`.
- tests intentionally assert personal progression.

## 3.2 Tank build isolation

- `TankRulesRuntime.resolver` returns the shared match resolver.
- upgrade and relic modifiers can leak between tanks.
- archetype factors are layered on top of a shared modified result.

## 3.3 Weapon authority

Generic weapon behavior still reads primary compatibility state:

```text
ctx.state.tank
ctx.state.turret
ctx.ownership
ctx.pendingActionSeq
```

This can make Tank B fire, recoil, flash, or attribute from Tank A.

## 3.4 Networking/prediction authority

- input acknowledgements remain match-global;
- impulse acknowledgements remain match-global;
- impulse messages may be applied to the wrong local predictor;
- operations are not scoped by `TankId` and authenticated player.

## 3.5 Relic effects

Tank relic stack records exist, but projection, damage modifiers, trigger state, and many effect handlers remain shared or primary-tank based.

## 3.6 XP shard lifecycle

- no timed neutralization;
- one fixed display color;
- `TankId 0` can be treated as false/unowned;
- missing owner falls back to Tank A;
- ownerless collection is not truly nearest-tank;
- magnet radius is shared rather than collector-tank specific.

## 3.7 Allied collision

- velocity sign handling is reversed;
- exact overlap is skipped;
- one global radius is used;
- one pass is insufficient for piles;
- static geometry/bounds are not re-resolved;
- high-speed Dash/cannon motion is not swept/substepped.

## 3.8 Allied cannon

- no cannon collision against allied tank hurt volumes;
- no allied radial tank impulse;
- no `friendlyCannon` damage source;
- self-splash checks only the primary compatibility tank;
- Friendly Shield is not target-tank isolated.

## 3.9 Live reward flow and authority

- private offers can render while selection still reads the old team offer;
- the client may submit a player ID that the server trusts;
- relic flow still contains global match-flow/pause assumptions.

## 3.10 Additional regressions

- non-primary wall crash may damage Tank A;
- invalid IDs can silently fall back to `tanks[0]`;
- events default to primary TankId;
- Solo weapon action authorization still depends on legacy role;
- tower projectiles can be dropped after one update;
- fleet disable/repair state is incomplete;
- horde materialization/relevance still has primary-tank assumptions;
- vehicle archetypes still share one rig/loadout.

---

# 4. Target fleet state model

## 4.1 Tank identity

```ts
export type TankIdentityColorId =
  | 'fleet-blue'
  | 'fleet-violet'
  | 'fleet-lime'
  | 'fleet-magenta';
```

`TankEntityState` owns the identity:

```ts
interface TankEntityState {
  id: TankId;
  identityColorId: TankIdentityColorId;

  archetypeId: string;
  controlMode: TankControlMode;

  body: TankState;
  turret: TurretState;

  progression: TankProgressionState;
  relics: TankRelicState;
  rewardGuard: RewardGuardState;

  disabled: boolean;
  repairRemaining: number;
}
```

The color belongs to the tank slot, not the person.

A player’s current presentation color is derived from their assigned tank.

If a player changes tank assignment in the lobby, their presented color changes with that tank.

For Split control:

```text
Driver and Gunner share the same identity color.
```

They remain individually identifiable by:
- display name;
- station label;
- station icon/shape;
- optional initials.

## 4.2 Tank progression

```ts
interface TankProgressionState {
  tankId: TankId;

  level: number;
  currentXp: number;
  xpForNextLevel: number;
  totalXpCollected: number;

  pendingLevelUps: number;
  levelUpOffersCompleted: number;

  activeLevelUp: TankLevelUpTransaction | null;

  upgradeSummary: LevelUpgradeStatSummary[];
  upgradeHistory: TankUpgradeRecord[];
}
```

## 4.3 Player state

```ts
interface FleetPlayerMatchState {
  playerId: PlayerId;
  connected: boolean;
  assignment: PlayerAssignment;

  stats: PlayerRunStats;
}
```

`PlayerRunStats` may own:
- kills;
- assists;
- damage done;
- damage taken by their controlled station where useful;
- relic/chest interaction statistics;
- ready/reconnect metadata.

It must not own authoritative XP or modifiers.

## 4.4 Compatibility projections

Legacy team/singleton progression fields may temporarily remain as read-only projections for old HUD/tests.

Rules:

- never write authoritative state through a compatibility projection;
- name every adapter explicitly;
- record its removal phase;
- no silent fallback to Tank A.

---

# 5. Tank-owned XP attribution

## 5.1 Combat attribution

Preserve both identifiers:

```ts
interface CombatAttribution {
  sourcePlayerId: PlayerId | null;
  sourceTankId: TankId | null;
  sourceStation: 'solo' | 'driver' | 'gunner' | null;
  sourceKind: string;
  weaponId?: string;
  relicId?: string;
}
```

Use:

```text
sourcePlayerId
→ statistics and player contribution

sourceTankId
→ XP, upgrades, tank relic triggers, tank build ownership
```

## 5.2 Kill routing

Examples:

```text
Split Driver Dash kill
→ sourcePlayerId = Driver
→ sourceTankId = shared tank
→ shared tank earns XP

Split Gunner cannon kill
→ sourcePlayerId = Gunner
→ same sourceTankId
→ same shared tank earns XP

Solo Tank B MG kill
→ Tank B earns XP
```

No other tank gains XP from the kill unless it later collects a neutral shard.

## 5.3 Indirect attribution

Ownership must propagate through:

- cannon shells;
- MG ray damage;
- Dash/roadkill;
- barrel ignition;
- barrel chain reactions;
- cannon-kill relic explosions;
- damage-over-time effects;
- future tank abilities.

A barrel chain must preserve the original trigger attribution.

Environment-only kills with no valid tank attribution award no locked XP unless content explicitly defines neutral XP.

## 5.4 Direct XP awards

Leader/boss/direct awards use:

```ts
addTankXp(sourceTankId, value, ...)
```

They must never use `addPlayerXp`.

---

# 6. Split-tank level-up behavior

This correction adopts the following binding policy.

## 6.1 One tank level event

A Tank XP threshold crossing:

```text
increments the Tank level once
consumes one pending Tank level-up
creates one TankLevelUpTransaction
```

## 6.2 Solo tank

A Solo tank receives:

```text
one combined 3-card offer
one selected effect
```

## 6.3 Split tank

A Split tank receives a paired role transaction:

```text
one Driver-focused 3-card offer
one Gunner-focused 3-card offer
```

Each occupied station selects one card.

Both selected effects are applied to the **same tank resolver** and recorded in the same Tank build.

Therefore both occupants see:

```text
same level
same completed Driver effect
same completed Gunner effect
same total build
same tactical status
```

The tank level increments only once.

This preserves the original Driver/Gunner agency and role specialization.

## 6.4 Disconnect/timeout

If a required station is disconnected:

- its selection remains server-owned;
- after the bounded timeout, the server auto-picks deterministically;
- the connected occupant does not impersonate the other station unless a future explicit fallback policy allows it.

No tank level transaction can remain unresolved forever.

## 6.5 Live gameplay

The match does not pause.

Reward Guard is:
- tank-scoped;
- server-authoritative;
- short;
- non-stacking;
- non-extending;
- independent of how long the overlay remains open.

The guard begins once when the transaction first becomes visible.

---

# 7. True per-tank rules and modifiers

## 7.1 Separate resolver

Every `TankRuntime` must own a real `StatResolver`.

The base block is composed from:

```text
match base tank/weapon values
+ selected archetype base/factors
+ selected loadout base
```

Then tank-local modifiers are installed.

Recommended source namespaces:

```text
archetype:<tankId>:<archetypeId>
tankUpgrade:<tankId>:<offerId>:<station>:<effectIndex>
tankRelic:<tankId>:<relicId>:<effectIndex>
tankTemporary:<tankId>:<effectId>
```

## 7.2 Global resolver scope

The match resolver remains authoritative for truly global values:

- stage;
- horde;
- enemy scaling;
- arena;
- fleet difficulty;
- global objective/scoring.

It must not own individual tank builds.

## 7.3 Rules updates

Each tank resolver:
- ticks timed modifiers;
- emits a tank-local revision;
- invalidates only that tank’s projections;
- produces movement and weapon blocks for that tank.

## 7.4 Max-integrity reward repair

Preserve the approved rule per tank:

```text
resolved max before reward
→ apply reward
→ resolved max after reward
→ current integrity += positive difference
```

Apply once at acquisition, never during generic re-projection.

---

# 8. Explicit weapon firing context

## 8.1 Required context

```ts
interface WeaponFireContext {
  tankId: TankId;
  entity: TankEntityState;
  rules: TankRulesRuntime;
  loadout: LoadoutRuntime;

  ownership: {
    driverPlayerId: PlayerId | null;
    gunnerPlayerId: PlayerId | null;
  };

  actionSeq?: number;
}
```

## 8.2 All weapon paths must use it

Use:

```text
firing.entity.body
firing.entity.turret
firing.rules
firing.loadout
firing.tankId
firing.ownership
```

Never use primary compatibility state in generic weapon logic.

## 8.3 Effects that must target the correct tank

- muzzle pose;
- MG ray origin;
- cannon shell origin;
- turret flash;
- recoil;
- cooldown;
- charge state;
- action sequence;
- shell attribution;
- local/remote event attribution;
- self-splash owner;
- relic triggers.

## 8.4 Solo action authority

Server and client authorize weapon actions based on station:

```text
station === 'gunner'
OR
station === 'solo'
```

Legacy Driver/Gunner role fields must not gate Fleet weapon authority.

---

# 9. Per-client acknowledgements and impulses

## 9.1 Local acknowledgement block

Each snapshot should provide only the local client’s prediction acknowledgements:

```ts
interface LocalAckBlock {
  playerId: PlayerId;
  tankId: TankId;

  driverInputSeq: number;
  gunnerInputSeq: number;
  actionSeq: number;
  impulseSeq: number;

  ops: LocalOpEntry[];
}
```

`LocalOpEntry` includes:

```text
playerId
tankId
station
kind
sequence
operation sequence
```

## 9.2 Tank impulse messages

Every impulse message must contain mandatory:

```ts
tankId: TankId;
```

Client handling:

```text
impulse.tankId === local assigned tank
→ feed local predictor

impulse belongs to another tank
→ do not apply to local predictor
→ remote tank presentation follows authoritative snapshots
```

## 9.3 No global pending action sequence

Action sequence is owned by the relevant `TankRuntime`/station input channel or passed explicitly into `WeaponFireContext`.

---

# 10. Tank-local relic runtime

Each TankRuntime owns:

```ts
class TankRelicRuntime {
  readonly inventory: TankRelicState;
  readonly projector: TankRelicProjector;
  readonly damageModifiers: TankRelicDamageModifiers;
  readonly triggerState: TankRelicTriggerState;
  readonly capabilities: TankCapabilityState;
}
```

Every effect receives explicit source/target context.

Examples:

```ts
modifyIncomingDamage(targetTankId, ...)
modifyOutgoingDamage(sourceTankId, ...)
notifyCannonKill(sourceTankId, ...)
notifyDashHit(sourceTankId, ...)
notifyWaveClear(targetTankId)
tryRevive(targetTankId)
```

No relic handler may silently target `state.tank`.

Non-stackable eligibility is per tank.

Tank A owning a relic does not remove it from Tank B’s pool.

---

# 11. Tank identity color system

## 11.1 Semantic palette

Use semantic IDs rather than arbitrary client RGB.

Binding initial palette:

| Fleet tank | Semantic ID | Color |
|---|---|---|
| Tank A | `fleet-blue` | `#3C8DFF` |
| Tank B | `fleet-violet` | `#B36CFF` |
| Tank C | `fleet-lime` | `#A4E64D` |
| Tank D | `fleet-magenta` | `#FF5FA2` |

Neutral XP remains:

```text
#8FE8FF
```

## 11.2 Server assignment

The server assigns one unique `identityColorId` to every active tank slot.

The client cannot submit arbitrary colors.

Identity survives:
- readiness changes;
- match start;
- reconnect;
- rematch;
- snapshot interpolation.

## 11.3 Shared palette module

Create a dependency-free shared palette module, for example:

```text
src/shared/fleet/tankIdentity.ts
```

It exports:
- semantic IDs;
- stable slot order;
- validated palette;
- neutral XP color;
- lookup helpers.

No Three.js dependency belongs in shared code.

## 11.4 Consumers

Use the same identity system for:

- locked XP shards;
- triangular world markers;
- minimap player tank markers;
- lobby fleet slots;
- HUD/integrity rows;
- reward overlay accents;
- results rows;
- teammate labels/nameplates.

Do not use color as the only identifier.

Pair it with tank slot labels or station text where space allows.

---

# 12. XP shard ownership and neutralization

## 12.1 Authoritative state

```ts
interface XpShardState {
  id: number;
  value: number;

  x: number;
  y: number;
  z: number;

  vx: number;
  vy: number;
  vz: number;

  age: number;
  collected: boolean;

  sourceTankId: TankId | null;
  ownerTankId: TankId | null;

  ownershipExpiresAt: number | null;
  neutralizedAt: number | null;
}
```

`sourceTankId` is immutable and supports color interpolation/history.

`ownerTankId` is mutable and becomes `null` when neutral.

Do not use truthiness for numeric Tank IDs.

## 12.2 Content-driven timing

Extend XP pickup content:

```json
{
  "ownershipLockSeconds": 8,
  "ownershipColorTransitionSeconds": 0.4
}
```

Initial values:

```text
lock = 8 seconds
color transition = 0.4 seconds
```

## 12.3 Locked phase

Before the deadline:

```text
only owner tank can attract
only owner tank can collect
owner tank gains XP
shard uses exact owner identity color
```

## 12.4 Neutral phase

At authoritative simulation time deadline:

```ts
shard.ownerTankId = null;
shard.neutralizedAt = state.time;
```

Then:

```text
any living tank can attract
nearest eligible tank attracts
collector tank gains XP
shard becomes original neutral XP color
```

## 12.5 Visual color transition

For the first `ownershipColorTransitionSeconds` after neutralization:

```text
lerp(source tank identity color → neutral XP color)
```

Afterward use exact neutral color.

The renderer must support per-instance color through `InstancedMesh.instanceColor`.

## 12.6 Disabled/removed tank behavior

- disabled owner: lock timer continues;
- disconnected occupant: no ownership change because ownership is tank-based;
- tank temporarily empty: lock remains;
- tank permanently removed from fleet: its shards may neutralize immediately.

## 12.7 Magnet and aggregation

- locked shard uses owner tank’s magnet radius/resolver;
- neutral shard chooses nearest living eligible tank and uses that tank’s magnet radius;
- Tank A’s magnet relic cannot steal Tank B’s locked shard;
- aggregation may combine only compatible owner/expiry groups;
- award exactly once.

## 12.8 Replication

Snapshot/delta state must preserve:
- `sourceTankId`;
- `ownerTankId`;
- ownership deadline;
- neutralization time.

Reconnect must reconstruct the remaining lock accurately.

---

# 13. Multiplayer triangular tank marker

## 13.1 Purpose

Every multiplayer tank must be immediately identifiable in the 3D world.

The marker is a downward-pointing triangle floating above the tank model.

Its fill color is exactly the tank’s identity color, which is also used by that tank’s locked XP shards.

## 13.2 Presentation behavior

Required:

- one triangle per active player tank;
- points downward toward the tank;
- camera-facing at all times;
- dark outline for readability;
- stable screen-space size;
- no heavy glow;
- no casino/reward animation;
- visible through world geometry for cooperative awareness;
- distance fade at extreme range;
- reduced opacity when the tank is disabled;
- hidden outside Multiplayer or when only one tank exists.

Recommended initial values:

```text
remote marker size: ~26 px
local marker size:  ~20 px
remote opacity:     0.95
local opacity:      0.70
vertical gap:       rig visual top + ~0.7m
far fade starts:    ~120m
fully faded:        ~180m
```

## 13.3 Implementation

Recommended modules:

```text
src/client/presentation/tankIdentityMarker.ts
src/client/presentation/tankIdentityMarkerRegistry.ts
```

Use:
- one `THREE.Sprite` or camera-facing plane per tank;
- one reusable CanvasTexture/material per identity color;
- `depthTest: false`;
- `depthWrite: false`;
- high render order;
- no per-frame texture creation.

The marker registry is keyed by `TankId`.

It updates from the same interpolated/predicted tank view used for the rendered rig.

## 13.4 Rig/archetype height

Do not hardcode one Y offset for every future tank.

Resolve marker anchor from:
1. authored archetype/rig marker height if available;
2. measured rig bounds;
3. safe fallback.

## 13.5 Local and remote tanks

- remote tanks use interpolated pose;
- local tank uses predicted/rendered pose;
- marker identity must never follow array index;
- marker survives rig replacement and archetype swap;
- remove/dispose marker when tank disappears;
- reset cleanly on rematch/reconnect.

## 13.6 Accessibility

The triangle color is the primary quick cue.

Elsewhere, reinforce identity with:
- Tank A/B/C/D label;
- player names;
- Driver/Gunner station labels.

The overhead marker may remain a pure triangle to stay compact.

---

# 14. Allied cannon collision, damage, and knockback

## 14.1 Cannon-only friendly interaction

Player-friendly rules:

| Source | Allied damage | Allied knockback |
|---|---:|---:|
| MG | No | No |
| Dash/roadkill | No | Physical collision only |
| normal tank collision | No | Collision separation only |
| cannon blast | Yes | Yes |
| cannon direct shell contact | causes blast | causes blast knockback |

## 14.2 Shell ownership

Every player cannon shell has mandatory:

```ts
ownerTankId: TankId;
ownerPlayerId?: PlayerId; // statistics only
```

## 14.3 Allied shell collision

Cannon projectile collision tests all living allied tank hurt volumes.

Rules:

- ignore owner tank for a bounded launch grace or until the shell exits owner volume;
- other allied tanks are valid earliest swept collision targets;
- on hit, explode at authoritative contact point;
- do not pass through the allied tank and explode behind it.

## 14.4 Equivalent self-damage baseline

Centralize:

```ts
resolveCannonSelfSplashDamage(shell, targetTank, distance): number
```

It reproduces the exact current self-rocket-jump damage semantics.

Owner self-damage remains 100% of this value, modified by owner defenses/relics.

Friendly target pre-defense damage is:

```ts
equivalentSelfDamage * 0.5
```

## 14.5 Damage source

Add:

```ts
'friendlyCannon'
```

Do not label friendly damage as ordinary self-splash or enemy damage.

Use it for:
- target relic filtering;
- telemetry;
- HUD/audio feedback;
- future settings.

## 14.6 Friendly Shield

Damage order:

```text
equivalent self-damage
→ × 0.5 friendly coefficient
→ target tank Friendly Shield
→ remaining target defenses
→ integrity loss
```

The shooter’s Friendly Shield never protects the target.

Initial semantics:

```text
one Friendly Shield stack:
50% reduction of self and friendly cannon blast damage

two stacks:
100% reduction
```

Update content copy accordingly.

## 14.7 Knockback

Allied tanks receive the full authored radial cannon impulse with:
- distance falloff;
- charge scaling;
- vertical impulse;
- target mass/knockback resistance;
- hard safety velocity cap.

Friendly Shield reduces damage only, not impulse.

The firing tank keeps its normal recoil-driven rocket jump.

Do not also add explosion impulse to the firing tank unless a future design explicitly replaces recoil.

## 14.8 Multiple targets

One blast resolves independently for every allied tank in radius.

No shared mutable scratch state may cause one target’s defense to affect another.

## 14.9 Disable/friendly wipeout

Friendly cannon can disable an allied tank.

It does not:
- grant XP;
- grant enemy kill score;
- trigger enemy-death rewards.

Record friendly-fire telemetry if useful.

---

# 15. Correct allied tank collision

## 15.1 Geometry

Use per-tank collision footprint/radius from the selected archetype or tank definition.

## 15.2 Solver

Use deterministic pair ordering and 2–4 iterative passes.

For exact overlap:
- derive a fallback normal from stable Tank IDs;
- never skip resolution.

Position correction uses inverse mass.

Velocity correction removes only closing normal velocity while preserving tangential motion.

## 15.3 Static world after pair solve

After pair correction, each tank must be revalidated against:
- arena bounds;
- static obstacles;
- terrain step/cliff constraints;
- ground height.

## 15.4 High-speed motion

Dash and cannon knockback require:
- movement substeps;
- swept tank-pair tests;
or an equivalent robust high-speed solution.

## 15.5 No contact damage

Allied body collision never directly reduces integrity.

---

# 16. Tank-local damage and events

## 16.1 Mandatory target TankId

Fleet-critical tank damage APIs require explicit target TankId.

Invalid IDs:
- reject;
- assert in development;
- never silently fall back to Tank A.

## 16.2 Event TankId

`pushEvent()` should use explicit event TankId.

A temporary default may use `ctx.activeTankId`, but generic fleet code should pass it explicitly.

## 16.3 Wall collision

A tank’s wall crash applies damage, event, and audio to that same tank only.

## 16.4 Reward Guard

Damage checks use the target tank’s Reward Guard.

---

# 17. Live tank-owned reward flow

## 17.1 No global pause

During upgrade/relic presentation:
- enemies continue;
- projectiles continue;
- all tanks continue;
- stage timers continue;
- local controls continue.

## 17.2 Server-selected authority

Clients submit only:

```text
offerId
station
cardIndex
```

The server derives:
- authenticated player;
- assigned tank;
- permitted station;
- active transaction.

The client never supplies the authoritative owner TankId or PlayerId.

## 17.3 Input layering

Use:

```text
GameplayInputLayer
+
RewardSelectionHotkeyLayer
```

Do not suppress driving/aiming/firing just because the live reward panel exists.

Selection uses dedicated keys such as `1/2/3`.

## 17.4 Relic reveal

Relic reveal is tank-owned and live.

Both occupants of a Split tank may see the tank’s relic result, but it never pauses the world.

---

# 18. Fleet lifecycle and horde relevance

## 18.1 Disable/repair

One tank disabled:
- match continues if another tank is active;
- disabled tank enters bounded repair/return flow;
- all tanks disabled simultaneously triggers fleet defeat.

Do not rely only on legacy `deadT`.

## 18.2 Horde relevance

Per-client horde relevance must be active for every fleet layout, not only a development preset.

Relevance center is the local client’s assigned tank.

Sector materialization and pressure logic must consider the full fleet rather than only the primary compatibility tank.

---

# 19. Vehicle archetype completion

An archetype must bind:

```text
tank definition
loadout
rig/model
camera anchors
collision footprint
mass/knockback resistance
movement stats
weapon stats
power rating
lobby presentation
```

Striker/Scout/Vanguard/Siege must not remain cosmetic factor sets that all use the same rig and loadout unless intentionally documented as a temporary milestone.

---

# 20. Additional regression fixes

The correction scope includes:

- tower projectiles remain alive until impact/lifetime;
- Solo station supports reliable discrete MG/cannon actions;
- primary compatibility fallbacks are isolated and removed from fleet-critical paths;
- match-global pending action sequence becomes tank/station scoped;
- remote tank VFX/audio/events carry correct TankId;
- per-client acknowledgement state cannot cross-contaminate another tank.

---

# 21. Testing requirements

## 21.1 Progression

- Split Driver kill and Split Gunner kill add XP to same tank.
- both occupants see identical XP/level/build.
- Tank B remains unchanged.
- Solo tank progression remains independent.
- reconnect restores tank build through assignment.
- paired Driver/Gunner selections enter one build.
- timeout auto-pick resolves missing station.

## 21.2 XP shards

- locked shard can be collected only by owner tank;
- TankId 0 remains correctly locked;
- lock expires at configured authoritative time;
- color transitions from owner color to neutral;
- neutral shard is collected by nearest eligible tank;
- collector tank receives XP;
- magnet relic cannot steal locked shard;
- incompatible owners are not aggregated;
- reconnect preserves lock.

## 21.3 Identity and marker

- all active tanks have unique semantic color IDs;
- locked shard and overhead marker use exact same color;
- split occupants share color;
- marker follows predicted/interpolated tank;
- marker survives rig swap/rematch;
- marker cleans up on despawn;
- disabled marker fades;
- no marker in Single Player.

## 21.4 Weapons

- Tank B MG/cannon origin at Tank B;
- recoil affects Tank B;
- shell owner is Tank B;
- Tank A unchanged unless actually hit;
- Solo station discrete actions work;
- action/impulse acks are locally scoped.

## 21.5 Relics

- Tank A relic does not alter Tank B;
- Tank B may roll non-stackable relic owned by A;
- source/target relic triggers use correct tank;
- Friendly Shield uses target inventory.

## 21.6 Friendly cannon

- MG at ally: no damage/no weapon impulse;
- cannon direct hit: explodes on ally;
- allied knockback occurs;
- friendly damage is half equivalent self-damage;
- target shield reduces damage;
- shooter shield does not;
- two shield stacks reduce damage to zero;
- knockback remains;
- multiple allies resolve independently.

## 21.7 Collision

- head-on;
- side scrape;
- exact overlap;
- Dash collision;
- cannon-launched collision;
- four-tank pile;
- wall-adjacent pile;
- no damage, NaN, permanent overlap, wall penetration, or oscillation.

## 21.8 Full configurations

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

---

# 22. Performance and network budgets

The correction must not duplicate global systems per tank.

Measure:
- server tick p50/p95/p99;
- per-client snapshot bytes;
- local/remote tank rendering;
- XP shard color instancing;
- marker draw calls/material count;
- active projectile count;
- four-client browser frame time;
- prediction corrections;
- horde relevance queues.

Identity markers should cost:
- one lightweight sprite per tank;
- at most four;
- shared textures/materials by color;
- negligible update time.

---

# 23. Forbidden shortcuts

Do not:

- keep progression on players and mirror it to tanks;
- create separate XP pools for Split Driver and Gunner;
- silently use Tank A for invalid IDs;
- continue using the shared match resolver for tank upgrades/relics;
- let clients choose the authoritative reward owner;
- use client-only XP neutralization timers;
- derive identity from array position;
- create arbitrary client RGB colors;
- color all XP shards with one material color;
- let allied cannon pass through tanks;
- use a flat friendly damage number unrelated to self-splash;
- let shooter Friendly Shield protect target;
- remove allied knockback when damage reaches zero;
- apply every impulse message to every client predictor;
- reintroduce a global reward pause;
- implement markers as DOM elements per frame;
- create new marker textures every frame;
- merge directly into main;
- push without explicit authorization.

---

# 24. Definition of done

The correction is complete only when:

- [ ] TankEntityState owns progression.
- [ ] Player state no longer owns authoritative XP/build.
- [ ] Split occupants always share XP/level/queue/build.
- [ ] Paired role selections write to one tank build.
- [ ] Every tank owns an isolated StatResolver.
- [ ] Every tank owns an isolated relic runtime.
- [ ] Weapon origin/recoil/ownership uses explicit firing tank context.
- [ ] Input/action/impulse acknowledgements are local tank/player scoped.
- [ ] Solo station discrete weapon actions are reliable.
- [ ] XP shards lock to source tank for content-configured duration.
- [ ] Locked shards use exact tank identity color.
- [ ] Neutralized shards transition to original neutral XP color.
- [ ] Neutral shards are collectible by any tank.
- [ ] Collector tank receives neutral XP.
- [ ] Every multiplayer tank has a downward identity-color triangle above it.
- [ ] Identity color is stable across lobby/match/reconnect/rematch.
- [ ] Allied tank collision is stable and non-damaging.
- [ ] Cannon shells collide with allied tanks.
- [ ] Cannon blast knocks allied tanks.
- [ ] Allied cannon damage is 50% of equivalent self-splash.
- [ ] Target Friendly Shield reduces friendly cannon damage.
- [ ] Friendly Shield does not reduce knockback.
- [ ] MG/Dash/normal collision do not damage allies.
- [ ] Tank-local reward selection never globally pauses gameplay.
- [ ] Fleet disable/repair/defeat behavior is correct.
- [ ] Per-client horde relevance works for arbitrary layouts.
- [ ] Tower projectile and wrong-target wall damage regressions are fixed.
- [ ] All supported fleet configurations pass automated and browser qualification.
- [ ] No fleet-critical hidden `tanks[0]` fallback remains.

Final invariant:

> RecoilCrewEX has one shared battle, but every tank is a complete independent progression/combat identity. Split occupants share their tank’s build, XP shards visibly belong to a tank before becoming neutral, allied tanks are easy to identify, and cannon blasts create deliberate cooperative chaos through real knockback and bounded friendly damage.
