# RecoilCrewEX Long-Horizon Fleet Expansion — Full Code Audit

**Audit target:** `codex/ex-fleet-expansion-long-horizon`  
**Input:** Complete branch ZIP supplied by the project owner  
**Audit date:** 2026-08-11  
**Audit type:** Static source, protocol, architecture, and test-contract audit  
**Merge verdict:** **DO NOT MERGE INTO `main` YET**

---

# 1. Executive verdict

The long-horizon branch contains a meaningful and reusable fleet foundation, but it does **not** correctly complete the RecoilCrewEX transition.

The most important architectural work that is already present includes:

- stable `PlayerId` / `TankId` / station assignments;
- one authoritative match containing multiple tank entities;
- one `TankRuntime` per tank;
- generic Solo and Split fleet layouts;
- a 1–4 player fleet lobby;
- remote allied-tank rendering;
- enemy `targetTankId`;
- multi-source flow-field support;
- per-tank melee reservation infrastructure;
- projectile attribution carrying both player and tank identity;
- per-tank relic stack records;
- atomic chest claimant `TankId`;
- short tank-scoped Reward Guard state;
- vehicle archetype selection authority.

That work should be preserved.

However, several release-blocking systems still route through the original primary-tank singleton. The branch is therefore closer to:

```text
a strong multi-tank scaffold
+
several working vertical slices
+
a partially migrated one-tank game
```

than to a completed four-player fleet game.

The highest-severity problems are:

1. **XP, level, upgrade queues, and builds are player-owned instead of tank-owned.**
2. **Non-primary tanks can fire from the primary tank’s authoritative muzzle/turret state and can apply recoil/ownership to the wrong tank.**
3. **The supposed per-tank rule layer still delegates to one shared `StatResolver`, allowing upgrades/relics to leak across tanks.**
4. **Input acknowledgements, operation logs, and impulse sequences are match-global, causing prediction cross-talk between players/tanks.**
5. **Tank relic inventories are stored per tank, but most relic effects still project globally or act on `state.tank`.**
6. **The live local upgrade offer can render, but the overlay’s selection path still reads the old team selection.**
7. **The server trusts a client-supplied `playerId` when selecting an upgrade.**
8. **Reconnect, input timeout, progression-role gating, and parts of rematch logic still iterate only legacy `room.driver` / `room.gunner`.**
9. **Allied cannon knockback and cannon-only friendly fire are not implemented.**
10. **The allied tank collision solver has reversed velocity-sign logic and several robustness gaps.**
11. **Tank disable/repair state exists in the data model but is not implemented as a valid state machine.**
12. **Per-client horde relevance is enabled only under a development preset, not arbitrary production fleet layouts.**

The branch’s implementation reports mark the expansion complete, but the source contradicts that conclusion. The state document also reports impossible file counts such as `211/206 files pass`, so those reports should be treated as development notes rather than release evidence.

---

# 2. Audit method and execution limitation

The complete ZIP includes the previously missing critical files:

```text
src/shared/progression/progressionSystem.ts
src/server/room.ts
src/client/main.ts
src/client/app/gameClient.ts
```

This allowed a substantially more complete audit than the earlier GitIngest-only review.

The audit traced:

- authoritative fleet state;
- player/tank ownership;
- Driver/Gunner/Solo input routing;
- operation acknowledgements;
- impulse replication;
- weapon origin, recoil, and projectile ownership;
- damage routing;
- enemy targeting;
- XP and upgrade ownership;
- XP shard collection;
- relic storage and effect projection;
- reward overlay/input behavior;
- lobby/reconnect/timeout behavior;
- allied collision;
- cannon splash and radial impulse behavior;
- horde relevance;
- tank disable/repair logic;
- existing unit/E2E test intent.

## Test execution limitation

The archive does not include `node_modules`. The environment could not restore dependencies from the network, and the required packages were not fully available in the offline npm cache. Therefore:

```text
npm test
npm run build
npx tsc --noEmit
Playwright
```

could not be rerun in this audit environment.

This report is consequently a **static source audit**, not a fresh runtime qualification report.

The code findings below are directly visible in the supplied source. The historical pass/fail claims from the branch’s milestone reports were inspected but not independently reproduced.

---

# 3. Severity summary

| Severity | Finding | Release impact |
|---|---|---|
| P0 | Player-owned progression instead of tank-owned progression | Violates corrected core design |
| P0 | Non-primary weapon origin/recoil/ownership uses primary state | Multi-tank combat authority incorrect |
| P0 | Shared resolver masquerading as per-tank resolver | Build/relic/archetype leakage |
| P0 | Global input/impulse acknowledgements | Prediction state can cross-contaminate |
| P0 | Impulses broadcast/applied without local tank filtering | One tank’s recoil can affect another client predictor |
| P0 | Relic effects remain global/primary | Tank relic isolation not real |
| P0 | Local live-upgrade selection path reads old team offer | Non-primary offers can become unselectable |
| P0 | Client may submit arbitrary `playerId` for upgrade | Authority/security defect |
| P0 | Legacy reconnect/timeout routing for players 3–4 | Four-player session resilience incomplete |
| P0 | Allied cannon interaction absent | Requested core gameplay missing |
| P1 | XP shard owner lifecycle/color/neutralization absent | Requested progression loop missing |
| P1 | `TankId 0` shard ownership bug | First tank’s XP lock can misbehave |
| P1 | Allied collision velocity signs reversed | Jitter/overlap likely |
| P1 | Tank disable/repair state not implemented | Fleet defeat/respawn semantics broken |
| P1 | Per-client horde relevance only in dev preset | Split fleet sees wrong relevance |
| P1 | Solo discrete Gunner actions gated by legacy role | Host Solo cannon clicks may fail |
| P1 | Tower projectile removed after one update | Projectile regression |
| P1 | Non-primary wall crash damages primary tank | Wrong-target integrity mutation |
| P1 | Hidden `tanks[0]` fallbacks | Invalid ownership silently mutates Tank A |
| P1 | Archetypes share one rig/loadout | M10 incomplete relative to product goal |
| P2 | Reports call branch complete despite known failures | Verification process unreliable |

---

# 4. Confirmed corrected requirement: progression belongs to the tank

## 4.1 Current implementation

Current source:

```text
src/shared/fleet/state.ts:32–42
```

defines `TankEntityState` with:

```text
body
turret
disabled
repairRemaining
relics
rewardGuard
```

but no progression state.

At:

```text
src/shared/fleet/state.ts:44–76
```

`FleetPlayerMatchState` owns:

```ts
progression: PlayerProgressionState;
```

and `PlayerProgressionState` owns:

```text
level
currentXp
xpForNextLevel
totalXpCollected
pendingLevelUps
levelUpOffersCompleted
activeUpgradeSelection
upgradeSummary
```

The tests intentionally enforce that model:

```text
tests/fleet/personalXp.test.ts
tests/fleet/liveUpgrades.test.ts
```

The implementation is internally consistent with the original mistaken design document, but it is inconsistent with the corrected product requirement.

## 4.2 Correct authoritative model

Progression should move to `TankEntityState`.

Recommended:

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

interface TankEntityState {
  id: TankId;
  archetypeId: string;
  identityColorId: TankIdentityColorId;
  controlMode: TankControlMode;

  body: TankState;
  turret: TurretState;

  progression: TankProgressionState;
  relics: TankRelicState;
  rewardGuard: RewardGuardState;

  disabled: boolean;
  repairRemaining: number;
}

interface FleetPlayerMatchState {
  playerId: PlayerId;
  connected: boolean;
  assignment: PlayerAssignment;

  // Player-owned telemetry, not build authority:
  kills: number;
  assists: number;
  damageDone: number;
}
```

## 4.3 Attribution semantics

Keep both identities in every combat attribution:

```ts
interface CombatAttribution {
  sourcePlayerId: PlayerId | null;
  sourceTankId: TankId | null;
  sourceStation: TankStation | null;
  // source kind/action...
}
```

Use them differently:

```text
sourcePlayerId
→ kill feed
→ statistics
→ achievements
→ contribution display

sourceTankId
→ XP ownership
→ tank level
→ tank upgrade queue
→ tank relic triggers
→ tank build
```

A Split Driver Dash kill and Split Gunner cannon kill both increase the same tank’s XP.

## 4.4 Split-control build behavior

Both occupants must see:

```text
same current XP
same XP threshold
same level
same pending level-ups
same completed upgrade summary
same relic inventory
same status multipliers
```

Reconnect must restore progression through the tank assignment, not through a private player progression record.

---

# 5. Unresolved product choice: how a Split tank chooses upgrades

The corrected ownership rule determines **who owns the build**, but does not completely define **how two occupants make one tank-level choice**.

## Recommended model: paired role choices

When one Split tank levels:

```text
Tank level increases once

Driver receives:
one Driver-focused 3-card offer

Gunner receives:
one Gunner-focused 3-card offer

both accepted effects:
enter the same Tank build
```

Advantages:

- both players retain agency;
- Driver upgrades do not disappear from Split play;
- Gunner upgrades do not dominate the build;
- both occupants see the same final build.

Balance implication:

```text
one Split tank receives two effects per tank level
```

This can be balanced with:

- somewhat smaller role-specific upgrade ranges;
- a modestly higher XP curve for Split tanks;
- or one alternating-role offer per level.

Alternative:

```text
one shared 3-card offer
→ one designated chooser
→ one effect per level
```

This is mechanically simpler but gives one occupant less agency.

The correction implementation should not proceed past the progression schema without recording this decision.

---

# 6. P0: non-primary tanks use primary tank weapon state

## Evidence

File:

```text
src/shared/weapons/weaponBehaviors.ts
```

### Muzzle origin

At lines 16–26:

```ts
computeWeaponMountWorldPose(
  ctx.state.tank,
  ctx.state.turret,
  ctx.rules.tank.rig,
);
```

This always uses the compatibility primary tank.

### Machine gun

The MG:

- obtains its ray from the primary muzzle;
- resolves stats from the shared resolver;
- emits the Gunner player identity from primary `ctx.ownership`;
- only supplies `ctx.activeTankId` to recoil.

### Cannon

At lines 159–205, cannon logic:

- reads `s.turret`;
- writes `s.turret.cannonFlash`;
- computes muzzle from `s.tank` / `s.turret`;
- applies recoil without `tankId`;
- emits primary Gunner player identity;
- spawns shell with `ownerTankId: ctx.ownership.tankId`;
- spawns shell with primary Gunner player ID.

## Resulting failure mode

Tank B can trigger a weapon action while authority does something equivalent to:

```text
Tank B input
→ muzzle from Tank A
→ Tank A turret flash
→ Tank A recoil
→ shell owner Tank A
→ Tank A Gunner attribution
```

The client may still locally display a Tank B shot, creating a severe authority/presentation mismatch.

## Correct fix

Make weapon context explicit:

```ts
interface WeaponFireContext {
  tankId: TankId;
  entity: TankEntityState;
  rules: TankRulesRuntime;
  ownership: {
    driverPlayerId: PlayerId | null;
    gunnerPlayerId: PlayerId | null;
  };
  actionSeq?: number;
}

interface WeaponBehavior {
  fire(
    ctx: SystemContext,
    weapon: WeaponDefinition,
    runtime: WeaponRuntimeState,
    request: WeaponFireRequest | undefined,
    firing: WeaponFireContext,
  ): void;
}
```

Then every weapon path uses:

```text
firing.entity.body
firing.entity.turret
firing.rules
firing.ownership
firing.tankId
```

Generic weapon code should not read:

```text
ctx.state.tank
ctx.state.turret
ctx.ownership.tankId
ctx.pendingActionSeq
```

---

# 7. P0: the per-tank rules layer still shares one resolver

## Evidence

File:

```text
src/shared/fleet/tankRules.ts:41–50
```

contains:

```ts
get resolver(): StatResolver {
  return this.matchRules.resolver;
}

resolve(statId: string): number {
  const base = this.matchRules.resolver.resolve(statId);
  // archetype factor only
}
```

The wrapper applies archetype factors but does not isolate modifier ownership.

`RelicStatProjector` also writes modifiers into shared `MatchRules`.

Player upgrades use stable player source IDs, but those source IDs still enter the one shared resolver.

## Consequence

A modifier authored for Tank A can be observed by Tank B whenever Tank B resolves the same stat.

This affects:

- movement upgrades;
- max integrity;
- cannon/MG damage;
- cooldown;
- magnet radius;
- XP multiplier;
- Friendly Shield;
- every relic stat modifier;
- tank archetype balance.

## Correct fix

Each `TankRuntime` needs a genuine resolver.

```ts
class TankRulesRuntime {
  readonly resolver: StatResolver;

  constructor(
    readonly tankId: TankId,
    readonly archetypeId: string,
    shared: MatchRules,
  ) {
    this.resolver = new StatResolver(
      buildTankBaseStatBlock(shared, archetypeId),
    );
  }
}
```

Recommended source naming:

```text
archetype:<tankId>:<archetypeId>
tankUpgrade:<tankId>:<offerId>:<effectIndex>
tankRelic:<tankId>:<relicId>:<effectIndex>
tankTemporary:<tankId>:<effectId>
fleetDifficulty:<tankId>
```

`MatchRules.resolver` should own only match/global values.

---

# 8. P0: global input and impulse acknowledgement state

## Evidence

File:

```text
src/shared/sim/opLog.ts
```

contains one match-scoped:

```ts
lastDriverInputSeq
lastGunnerInputSeq
lastImpulseSeq
ops
```

`OpEntry` contains only:

```ts
{o, k, s}
```

No player or tank identity exists.

`TankRuntime.setDriverInput()` and `.setGunnerInput()` mutate the same values for every tank.

`Room.broadcastSnapshot()` sends the same values to every client:

```text
src/server/room.ts:1190–1205
```

The client reconciles its local predictor using those global values:

```text
src/client/app/networkStatePresenter.ts:152–156
```

## Failure scenario

Player A and Player B both start sequence numbers independently.

```text
Tank A processed seq 90
Tank B waiting on seq 20
snapshot says global ack 90
Tank B predictor may retire pending inputs through 90
```

The unified operation log has the same collision problem because it cannot distinguish:

```text
Tank A driver seq 10
Tank B driver seq 10
```

## Correct design

Use per-player local acknowledgement blocks:

```ts
interface LocalAckBlock {
  playerId: PlayerId;
  tankId: TankId;
  driverInputSeq: number;
  gunnerInputSeq: number;
  actionSeq: number;
  impulseSeq: number;
  opLog: LocalOpEntry[];
}

interface LocalOpEntry {
  opSeq: number;
  kind: 'driver' | 'impulse';
  sequence: number;
  tankId: TankId;
  playerId: PlayerId;
}
```

A snapshot sent to one client should include only that client’s acknowledgement state.

Remote tanks do not need to replay another player’s prediction operations.

---

# 9. P0: tank impulses are broadcast globally and applied locally without filtering

## Evidence

`TankImpulseWire` has an optional `tankId`:

```text
src/shared/effects/tankImpulseSystem.ts:13–28
```

but:

- `tankId` is optional;
- impulse sequence is global;
- the protocol’s `TankImpulseMessage` omits `tankId`;
- `Room.broadcastImpulse()` broadcasts every impulse to every client;
- `NetworkStatePresenter.handleTankImpulse()` applies every impulse directly to the local predictor.

Relevant paths:

```text
src/shared/net/protocol.ts:302–314
src/server/room.ts:1282–1284
src/client/app/networkStatePresenter.ts:175–178
```

## Consequence

A recoil/knockback impulse created for Tank A can be applied to Tank B’s local prediction state.

## Correct fix

Make `tankId` required:

```ts
interface TankImpulseWire {
  tankId: TankId;
  // ...
}
```

Then:

```text
local controlled tank impulse
→ apply to local predictor

remote tank impulse
→ do not apply to local predictor
→ remote state arrives via authoritative snapshots
→ optional VFX/audio still routed by TankId
```

Impulse sequence and acknowledgement should be tank/player scoped.

---

# 10. P0: Solo discrete Gunner actions are still gated by legacy role

## Evidence

Server:

```text
src/server/room.ts:950–953
```

rejects unless:

```ts
client.role === 'gunner'
```

The later station check correctly accepts:

```text
gunner
solo
```

but is unreachable for a Solo client whose legacy role is `driver`.

Client:

```text
src/client/app/gameClient.ts:1408–1409
```

also requires:

```ts
this.role === 'gunner'
```

## Consequence

A host Solo player can lose the low-latency discrete action path for:

- very short MG clicks;
- cannon press/release;
- Charge Shot timing.

A guest Solo player may behave differently if their inherited legacy role is Gunner.

## Fix

Authorize entirely from assignment:

```text
station === gunner
OR
station === solo
```

Legacy Driver/Gunner role should not determine online fleet weapon capability.

---

# 11. P0: tank relic storage is per tank, but effects are not

## What exists

`ProgressionSystem` has:

```ts
tankInventories: Map<TankId, RelicInventory>
```

and chest claims include `claimingTankId`.

Those are useful foundations.

## What remains global

`RelicStatProjector`:

- accepts `TeamProgressionState`;
- reads `state.relicStacks`;
- removes modifiers globally by `progression:relic:`;
- adds modifiers to shared `MatchRules`;
- stores one global set of damage modifiers.

File:

```text
src/shared/progression/relicStatProjector.ts
```

`ProgressionSystem` copies one tank’s relic stacks into:

```ts
state.teamProgression.relicStacks
```

and triggers iterate the global team stack map.

Many effect handlers still mutate:

```ts
ctx.state.tank
```

## Consequence

The branch can store:

```text
Tank A relic records
Tank B relic records
```

but active behavior remains approximately:

```text
one projected relic build
one primary tank
one shared modifier layer
```

This is not tank relic isolation.

## Correct fix

Each tank needs:

```ts
class TankRelicRuntime {
  readonly inventory: TankRelicState;
  readonly projector: TankRelicProjector;
  readonly damageModifiers: TankRelicDamageModifiers;
  readonly triggerState: TankRelicTriggerState;
  readonly capabilities: TankCapabilityState;
}
```

APIs must be explicit:

```ts
modifyIncomingDamage(targetTankId, ...)
modifyOutgoingDamage(sourceTankId, ...)
notifyCannonKill(sourceTankId, ...)
notifyDashHit(sourceTankId, ...)
notifyWaveClear(tankId, ...)
tryRevive(targetTankId)
```

No effect API should silently use the primary tank.

---

# 12. P0: live upgrade selection is only partly wired

## What works

The server can send a per-client:

```text
localOffer
```

and `ProgressionOverlay.resolveActive()` can render it.

## What breaks

`ProgressionOverlay.handleInput()` reads:

```ts
this.latestState?.teamProgression.activeSelection
```

rather than the resolved local offer.

`chooseUpgrade()` also reads only the old team selection.

File:

```text
src/client/progression/progressionOverlay.ts:136–177
```

Therefore a local offer can appear, while:

```text
1 / 2 / 3
mouse selection
confirm
```

do not submit it unless the old global team selection also happens to exist.

## Authority defect

`Room` accepts:

```ts
const playerId =
  typeof raw.playerId === 'string'
    ? raw.playerId
    : client.playerId;
```

for `selectUpgrade`.

A client must never choose the authoritative progression owner.

The server should always use:

```ts
client.tankId
```

under the corrected tank-owned design.

## Correct fix

- Overlay input always uses `resolveActive()`.
- Server ignores any client-supplied player/tank owner.
- `selectUpgrade` contains only:
  - offer ID;
  - card index;
  - optional role-choice channel if the Split model needs it.
- Authority derives TankId and station from authenticated client assignment.

---

# 13. P0: relic presentation still uses global blocking flow

Current client input logic still enters a progression-exclusive relic context.

During relic opening/reveal it:

- clears Driver edges;
- cancels charge;
- suppresses Gunner action polling;
- can suppress normal input sending.

The server also retains global:

```text
matchFlow = relicOpening / relicSelection
teamProgression.activeSelection
connected Driver/Gunner acknowledgement gate
```

This violates the live reward rule.

## Required target

Relic authority is tank-specific:

```ts
TankRewardState {
  activeRelicReveal: TankRelicReveal | null;
  queuedRelicReveals: TankRelicReveal[];
}
```

The simulation continues.

The local presentation:

- is bounded;
- does not release pointer lock;
- does not stop driving/firing;
- auto-minimizes or resolves presentation independently;
- never requires every fleet member to acknowledge.

---

# 14. P0: four-player reconnect and timeout handling are still two-player

## Reconnect

`Room.rejoin()` finds the player generically, but only resolves a client candidate through:

```text
room.driver
room.gunner
```

Players 3 and 4 are not represented there reliably.

Path:

```text
src/server/room.ts:512–526
```

## Disconnect grace

The tick loop again searches only `room.driver` / `room.gunner`.

Path:

```text
src/server/room.ts:988–1000
```

## Input timeout

Only:

```text
room.driver
room.gunner
```

are checked.

Path:

```text
src/server/room.ts:1051–1055
```

## Rematch/results

Results still expose a fixed:

```text
driver
gunner
```

rematch object.

## Correct fix

Use:

```ts
clientsByPlayerId: Map<PlayerId, Client>
clientsBySessionId: Map<string, Client>
```

All loops iterate every connected room player and inspect station assignment.

Reconnect restores:

```text
PlayerId
TankId
station
tank progression
tank relics
pending tank reward state
input sequences
```

---

# 15. XP shard ownership and neutralization

## Current implementation

`XpShardState` contains:

```text
ownerPlayerId?
ownerTankId?
```

No field exists for:

- lock expiry;
- neutral state;
- owner color;
- neutralization time.

Renderer uses one global color:

```text
#8fe8ff
```

## Confirmed bugs

### Tank 0 falsy bug

Code checks:

```ts
!shard.ownerTankId
```

Tank ID `0` is therefore treated as unowned in one magnet branch.

### Missing/disabled owner falls back to Tank A

When the owner tank is unavailable, targeting falls back to `tanks[0]`.

### Ownerless “nearest” behavior is not nearest

The compatibility path uses Tank A rather than selecting the nearest eligible tank.

### XP goes to player

Collection calls the player XP path, which is wrong under the corrected design.

### Magnet radius is shared

It reads the match resolver instead of the eligible collector tank’s resolver.

## Correct state

```ts
interface XpShardState {
  id: number;
  value: number;

  x: number;
  y: number;
  z: number;

  age: number;
  collected: boolean;

  ownerTankId: TankId | null;
  ownershipExpiresAt: number | null;
  neutralizedAt: number | null;
}
```

`ownerPlayerId` may remain only for telemetry, but should not control XP authority.

## Recommended data-driven timing

Initial values:

```text
ownershipLockSeconds: 8.0
neutralColorTransitionSeconds: 0.4
```

These should be content values.

## Locked phase

```text
only owner tank can magnetize
only owner tank can collect
XP is added to owner tank
visual color = owner tank identity color
```

## Neutral phase

When authoritative simulation time reaches expiry:

```ts
ownerTankId = null;
neutralizedAt = state.time;
```

Then:

```text
any living tank can collect
nearest eligible tank attracts it
collector tank receives XP
visual transitions to original #8fe8ff
```

## Additional rules

- Disabled owner does not instantly lose ownership; lock timer continues.
- Permanently removed tank may neutralize its shards immediately.
- Magnets cannot steal locked shards.
- Shard aggregation may merge only compatible ownership/expiry groups.
- A shard awards XP exactly once.
- Reconnect reproduces owner and remaining lock from authority.

---

# 16. Tank identity color system

No fleet identity color system is currently present.

## Authority

The server assigns a stable semantic identifier:

```ts
type TankIdentityColorId =
  | 'fleet-azure'
  | 'fleet-violet'
  | 'fleet-lime'
  | 'fleet-coral';
```

`TankEntityState` stores:

```ts
identityColorId: TankIdentityColorId;
```

Clients map semantic IDs to actual colors.

## Recommended first palette

| Slot | Semantic ID | Suggested color |
|---|---|---|
| Tank A | `fleet-azure` | `#3C8DFF` |
| Tank B | `fleet-violet` | `#B36CFF` |
| Tank C | `fleet-lime` | `#A4E64D` |
| Tank D | `fleet-coral` | `#FF6B5F` |

Neutral XP remains:

```text
#8FE8FF
```

The owner color and neutral XP color must be sufficiently distinct in brightness/saturation.

## Consumers

Use the tank identity color for:

- locked XP shards;
- minimap tank marker;
- teammate world marker;
- tank HUD/integrity row;
- fleet lobby slot;
- reward overlay accent;
- results row;
- remote tank nameplate;
- subtle remote muzzle accent if desired.

For a Split tank:

```text
both occupants share the tank color
```

Players are individually distinguished by:

```text
display name
Driver/Gunner station label
seat icon/shape
```

Color should not be the only identifier.

---

# 17. Allied tank collision audit

## Current solver

File:

```text
src/shared/fleet/fleetSystem.ts:46–82
```

## Defects

### Reversed velocity sign

Normal points from A to B.

Tank A approaching B has:

```text
dot(A velocity, normal) > 0
```

but code modifies A only when it is `< 0`.

Tank B approaching A has a negative component, but code modifies B only when it is `> 0`.

The solver therefore tends to:

```text
preserve closing velocity
damp separating velocity
```

which is the opposite of the stated intention.

### Exact overlap ignored

```ts
if (d <= 1e-6) continue;
```

Two tanks at exactly the same position remain overlapping.

### Intentional overlap

```ts
minDistance = radius * 2 * 0.9;
```

allows roughly ten percent overlap.

### Universal radius

All archetypes use one arena tank radius, even though future rigs/footprints may differ.

### Single iteration

One pairwise pass is inadequate for three/four-tank piles.

### Static geometry not re-resolved

After positional separation, only Y is updated.

A tank can be pushed:

- into a building;
- through an arena boundary;
- over an invalid cliff transition.

### No high-speed sweep

Dash and cannon impulse can cross another tank between frames.

## Correct solver

Use:

- per-tank collision radius or authored footprint;
- deterministic fallback normal from TankIds for exact overlap;
- 2–4 stable iterative passes;
- inverse-mass positional split;
- correct relative closing velocity removal;
- preserved tangential velocity;
- world/bounds/cliff re-resolution;
- substeps or swept pair collision for high-speed movement;
- no allied contact damage.

Conceptual closing test:

```ts
const relativeNormalSpeed =
  (a.vx - b.vx) * nx +
  (a.vz - b.vz) * nz;

if (relativeNormalSpeed > 0) {
  // Closing. Remove the closing component.
}
```

---

# 18. Allied cannon knockback and cannon-only friendly fire

## Current behavior

The requested feature is not implemented.

Current cannon explosion:

- damages enemies;
- triggers barrels;
- checks self-splash against only `state.tank`;
- calls radial impulse with `affectsTank: false`.

`RadialImpulseEffect` explicitly discards `affectsTank`.

There is no `friendlyCannon` damage source.

## Existing severe wrong-target behavior

Because self-splash checks only the primary compatibility tank:

```text
Tank B fires cannon
→ blast may self-damage Tank A
→ Tank B may receive no self-splash
```

## Correct cannon routing

### Direct shell collision

Cannon shells should collide with allied tank hurt volumes.

Rules:

```text
owner tank:
brief launch grace / ignored until shell exits owner volume

other allied tank:
valid swept collision target
→ shell explodes at earliest authoritative impact
```

### Self damage

Firing tank keeps the existing rocket-jump self-damage baseline.

Current baseline:

```ts
5 + 7 * chargeRatio
```

subject to existing self-damage modifiers.

### Friendly damage

For every other allied tank in the blast:

```ts
equivalentSelfDamage =
  resolveSelfSplashDamage(shell, targetGeometry);

friendlyPreDefense =
  equivalentSelfDamage * 0.5;
```

Then apply the **target tank’s** defenses:

```ts
finalFriendlyDamage =
  targetTank.relicRuntime.modifyIncomingDamage(
    friendlyPreDefense,
    {
      source: 'friendlyCannon',
      sourceTankId: shell.ownerTankId,
      targetTankId,
    },
  );
```

### Damage source

Add:

```ts
'friendlyCannon'
```

Do not label it:

```text
enemy
splash
cannon self-damage
```

### Knockback

Recommended:

```text
other allied tanks receive full authored radial knockback
Friendly Shield reduces damage only
Friendly Shield does not reduce knockback
```

This preserves cooperative launches.

The owner tank should not receive a second explosion impulse on top of its existing recoil-based rocket jump.

### Other friendly interactions

Remain non-damaging:

```text
MG
Dash
ordinary collision
jump/landing
recoil
```

---

# 19. Friendly Shield interaction

Current relic copy:

```text
Reduce Cannon self-damage by 50% per stack.
```

Current effect only classifies one global cannon-self percentage.

## Correct target semantics

Friendly Shield belongs to the target tank’s relic runtime.

Recommended effect:

```text
Reduce Cannon blast damage from yourself and allied tanks
by 50% per stack.

At two stacks, Cannon blast damage is completely negated.
```

Order:

```text
equivalent self-splash
→ 0.5 friendly-fire coefficient
→ target Friendly Shield
→ other target defenses
→ integrity loss
```

Examples:

```text
Equivalent self-damage 12
No shield:
12 × 0.5 = 6

One Friendly Shield stack on target:
12 × 0.5 × 0.5 = 3

Two stacks:
0
```

The shooter’s Friendly Shield does not reduce damage received by the target.

Knockback remains unless a future relic explicitly reduces impulse.

---

# 20. Tank disable/repair state is not operational

The model contains:

```text
disabled
repairRemaining
```

but these are only initialized.

`TankRuntime` decrements legacy `deadT`, then calls `onTankDestroyed()` after the timer reaches zero.

`FleetSystem.livingTanks()` defines living as:

```text
deadT <= 0
```

Therefore when the callback runs, the destroyed tank has just returned to `deadT <= 0` and can be counted as living.

This can prevent fleet defeat and allow simulation to continue at zero integrity.

## Correct state machine

```text
ACTIVE
→ integrity reaches 0
→ DISABLED immediately
→ controls neutral
→ enemy targeting disabled
→ repair timer starts

if at least one allied tank remains active:
→ timer expires
→ safe repair return
→ ACTIVE

if all tanks disabled:
→ fleet defeat
```

Do not use `deadT <= 0` as both “alive” and “respawn timer completed.”

Use explicit status.

---

# 21. Horde relevance remains partially primary-tank based

## Per-client replication

`Room` creates per-client horde trackers only when:

```text
FLEET_DEV_PRESET === two-solo
```

A normal custom fleet can fall back to one shared horde block.

## Sector/materialization center

`MatchRuntime` updates/materializes horde sectors around:

```ts
state.tank.x
state.tank.z
```

not the full fleet.

## Consequence

When tanks split across the map:

- Tank A can receive correct near data;
- Tank B may receive inappropriate far/aggregate data;
- materialization pressure can remain centered on Tank A.

## Correct fix

Per-client horde relevance should be used whenever:

```text
active fleet has more than one spatially distinct tank
```

Sector/materialization logic must be fleet-aware, potentially using:

- multi-center materialization;
- player-near union;
- bounded priority by nearest tank;
- persistent elite/boss exemption.

---

# 22. Additional confirmed defects

## 22.1 Wall collision damages the primary tank

`TankRuntime` calls:

```ts
ctx.damage.applyTank(4, 'crash');
```

without its `tankId`.

A non-primary tank hitting a wall can damage Tank A.

## 22.2 Event ownership defaults to the primary tank

`pushEvent()` assigns:

```ts
tankId: ctx.ownership.tankId
```

unless every caller overrides it.

During Tank B’s simulation, events may still be labeled Tank A.

Immediate hardening:

```ts
tankId: ctx.activeTankId ?? ctx.ownership.tankId
```

Long-term: explicit source/target event context.

## 22.3 Dangerous fallback to `tanks[0]`

`tankBodyById()` silently returns the first tank when the ID is absent or invalid.

Invalid authoritative ownership should not mutate Tank A.

Fleet-critical APIs should:

```text
require valid TankId
or
return null/error
```

Fallback belongs only in explicitly named legacy adapters.

## 22.4 `pendingActionSeq` is match-global

Multiple tanks can overwrite the same pending action sequence before weapon fire consumes it.

Move it into `TankRuntime` or pass it directly with `WeaponFireContext`.

## 22.5 Tower projectile disappears after one update

In `ProjectileSystem`, the tower branch always executes `continue` without placing an unhit shell into `keep`.

An unhit tower projectile is therefore removed at the end of its first update.

## 22.6 Archetypes do not yet provide distinct rigs/loadouts

Striker, Scout, Vanguard, and Siege currently all reference:

```text
tank.default
loadout.default
```

They are stat-factor variants, not complete vehicle archetypes with differing rigs/loadouts.

This is an acceptable prototype seam, but M10 should not be considered complete relative to the requested multiple-tank-selection vision.

## 22.7 Legacy singleton usage remains widespread

A static search found primary-tank reads across many shared systems.

Some are compatibility projections and may be legitimate temporarily, but the branch’s claim that fleet-critical singleton assumptions were eliminated is not supported.

Each occurrence should be classified:

```text
legitimate local projection
legacy compatibility adapter
release blocker
```

---

# 23. Verification/reporting concerns

The implementation-state document reports counts such as:

```text
M08: 207/206 files pass
M10: 210/206 files pass
M11: 211/206 files pass
```

Those counts are internally impossible.

It also marks the project complete while documenting nine failing tests.

This does not prove the tests were fabricated; the denominator may have been copied from an earlier suite size. It does prove that the final report was not adequately normalized or reviewed.

Future acceptance should record:

```text
test files total at that commit
test files passed
tests total
tests passed
exact failing tests
whether failure reproduces from baseline
```

A milestone should not claim “green” while carrying unexplained failures.

---

# 24. Work that should be preserved

Do not discard the branch.

Keep and repair:

- ownership types;
- fleet layout and composition validation;
- lobby fleet slots/presets;
- TankId on normal input;
- one-match/multi-tank model;
- TankRuntime collection;
- local tank projection per client;
- remote allied tank rigs;
- Driver relay TankId filtering;
- enemy target TankId and hysteresis;
- multi-source navigation;
- attribution captured at damage creation;
- chest claimant TankId;
- per-tank relic storage records;
- Reward Guard state;
- archetype authority and comparison UI;
- four-player broadcast iteration where already generic.

---

# 25. Recommended correction program

Create a dedicated branch from the long-horizon branch:

```text
codex/ex-fleet-correction
```

Do not restart from `main`.

## C00 — Correct authority documents

Create:

```text
docs/multiplayer-expansion/
TANK_OWNED_PROGRESSION_IDENTITY_AND_FRIENDLY_CANNON_AMENDMENT.md
```

It supersedes every personal-progression statement.

Change implementation state from:

```text
COMPLETE
```

to:

```text
CORRECTION REQUIRED
```

Record the Split level-up choice model.

## C01 — Ownership and protocol hygiene

- make TankId mandatory in fleet-critical APIs;
- remove silent Tank A fallbacks;
- fix `pushEvent()` source TankId;
- move pending action sequence into TankRuntime;
- make input/action/impulse acknowledgements local;
- add TankId to op log and impulse protocol;
- filter local impulse application;
- derive upgrade owner from authenticated client;
- generic reconnect/timeout/rematch loops.

## C02 — Correct per-tank rules and weapons

- real resolver per tank;
- explicit WeaponFireContext;
- correct body/turret/muzzle;
- correct recoil target;
- correct shell owner;
- correct event owner;
- correct self-splash owner;
- correct wall crash target;
- tests for Tank A/B independent MG/cannon behavior.

## C03 — Tank-owned progression migration

- move XP/level/queue/build to tank;
- preserve player stats separately;
- sourceTankId owns XP;
- Split occupants share progression;
- local HUD projects assigned tank;
- reconnect restores assigned tank progression;
- replace personal-XP tests.

## C04 — Tank identity and XP shard lifecycle

- stable identity color IDs;
- locked shard owner color;
- authoritative lock timer;
- neutral transition;
- nearest eligible neutral collector;
- XP to collector tank;
- owner-aware magnet/resolver;
- aggregation compatibility.

## C05 — Tank-local relic runtime

- projector per tank;
- damage modifiers per tank;
- trigger state per tank;
- capabilities per tank;
- audit all 28 relics;
- target-aware Friendly Shield.

## C06 — Allied cannon interaction

- swept allied-tank projectile collision;
- owner launch grace;
- correct explosion target iteration;
- half equivalent self-damage;
- target Friendly Shield;
- full allied knockback;
- cannon-only friendly damage.

## C07 — Collision and disable/repair

- corrected collision velocity signs;
- exact-overlap recovery;
- iterative solve;
- per-archetype size/mass;
- world/bounds re-resolution;
- high-speed sweep;
- explicit disabled/repair/fleet-defeat state.

## C08 — Horde/spawn fleet completion

- per-client relevance for arbitrary layouts;
- multi-tank materialization;
- spawn safety against all tanks;
- pressure distribution;
- persistent elite/boss handling.

## C09 — Live tank reward UX

- non-modal tank-owned offer state;
- Split choice contract;
- overlay selection uses local offer;
- gameplay remains active;
- pointer lock retained;
- Reward Guard bounded;
- relic reveal no global gate.

## C10 — Archetypes and release hardening

- actual tank/loadout/rig variants where desired;
- all fleet compositions;
- reconnect/rematch;
- four-client soak;
- prediction/impulse isolation;
- performance;
- complete singleton classification;
- accurate reports.

---

# 26. Required test matrix

## 26.1 Tank progression

```text
Split Driver Dash kill
→ Tank A XP increases

Split Gunner cannon kill
→ same Tank A XP increases

both occupants
→ same level
→ same pending queue
→ same build
→ same relic inventory

Tank B
→ unchanged
```

## 26.2 XP shards

```text
Tank A locked shard
→ A attracts/collects
→ B cannot attract/collect

after lock expiry
→ shard becomes neutral
→ original XP color
→ nearest living tank attracts
→ collector tank gains XP

TankId 0
→ lock remains valid
```

Test:

- owner disabled;
- owner reconnect;
- permanent owner removal;
- magnet relic;
- aggregation;
- simultaneous contact.

## 26.3 Weapons

```text
Tank B MG
→ muzzle Tank B
→ ray Tank B
→ recoil Tank B
→ attribution Tank B

Tank B cannon
→ shell Tank B
→ flash Tank B
→ recoil Tank B
→ ownerTankId B
→ self-splash B
```

Tank A must remain unchanged unless physically affected by the blast.

## 26.4 Friendly cannon

```text
MG at ally
→ no friendly damage
→ no MG knockback

cannon direct/near ally
→ shell explodes
→ ally receives radial knockback
→ ally receives 50% equivalent self-damage

Friendly Shield on target
→ damage reduced

Friendly Shield on shooter
→ target damage unchanged

two allies in radius
→ each independently resolved
```

## 26.5 Allied collision

```text
head-on
side scrape
exact overlap
three-tank pile
four-tank pile
Dash into ally
cannon-launched ally into wall
collision beside building
collision at arena boundary
```

No:

- NaN;
- integrity damage;
- permanent overlap;
- repeated jitter;
- wall penetration;
- wrong-tank correction.

## 26.6 Netcode

```text
Tank A seq 100
Tank B seq 10
→ B does not acknowledge through 100

Tank A impulse
→ A predictor applies
→ B predictor ignores

two Split crews
→ Driver relay remains tank-local
```

## 26.7 Reconnect

Every one of four players:

- disconnects;
- retains PlayerId;
- retains TankId/station;
- restores assigned tank;
- sees same tank progression;
- preserves pending reward;
- receives local acknowledgement baseline.

## 26.8 Reward flow

- simultaneous offers on different tanks;
- simultaneous Split role choices on one tank;
- one player timeout;
- gameplay continues;
- Reward Guard does not stack/extend;
- relic reveal does not stop input;
- no client owner spoofing.

---

# 27. Merge acceptance criteria

Do not merge until all of the following are true:

- [ ] Progression is authoritative on TankId.
- [ ] Split occupants share one XP/level/build.
- [ ] Every TankRuntime owns a real stat resolver.
- [ ] Non-primary MG/cannon originate from the correct tank.
- [ ] Recoil and self-splash target the firing tank.
- [ ] Per-client acknowledgements cannot cross tanks.
- [ ] Impulses are TankId-scoped and locally filtered.
- [ ] Relic effects are tank-local.
- [ ] XP shards lock, colorize, neutralize, and award correctly.
- [ ] Tank identity colors are replicated semantically.
- [ ] Allied collision is stable.
- [ ] Cannon-only friendly damage is half equivalent self-damage.
- [ ] Target Friendly Shield reduces friendly cannon damage.
- [ ] Allied cannon knockback is authoritative and full-strength.
- [ ] Reconnect works for players 1–4.
- [ ] Arbitrary fleet layouts use per-client horde relevance.
- [ ] Tank disable/repair/fleet defeat works.
- [ ] Local live offers can always be selected.
- [ ] Reward UI never globally pauses the match.
- [ ] Existing Single Player and classic Split Control remain valid.
- [ ] All test reports use accurate denominators and exact failures.
- [ ] Unit, build, focused E2E, and four-client soak gates pass.

---

# 28. Final assessment

The overnight run was not wasted.

It successfully transformed many of the outer contracts:

```text
two roles
→ generic stations

one tank state
→ fleet collection

two-player lobby
→ configurable fleet lobby

one target
→ target TankId

one view
→ multiple tank views
```

But the deepest gameplay authority remains only partially migrated:

```text
weapon authority
stat resolution
netcode acknowledgement
relic effects
progression ownership
reward flow
damage/impulse routing
fleet lifecycle
```

Those systems are exactly where hidden one-tank assumptions are most dangerous.

The correct next move is **not another full M00–M11 rewrite**. It is a controlled correction program on top of the valuable fleet scaffold, beginning with explicit tank-owned progression and explicit per-tank combat/rules context.

---

# 29. Product decision required before C03/C09

Choose one Split-tank level-up model:

## Option A — one shared choice

```text
one Tank level-up
→ one 3-card offer
→ one designated occupant selects
→ one upgrade enters shared build
```

## Option B — paired role choices (recommended)

```text
one Tank level-up
→ Driver gets Driver-focused offer
→ Gunner gets Gunner-focused offer
→ both upgrades enter same shared Tank build
→ Tank level increments once
```

Option B preserves both players’ agency but requires deliberate balance because Split tanks gain two effects per level.

