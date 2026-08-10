# RecoilCrewEX — Fleet Multiplayer Expansion Design
## 1–4 players, 1–4 tanks, solo/split control, personal progression, tank-owned relics, and uninterrupted live rewards

**Document status:** Authoritative transition design  
**Project:** RecoilCrewEX  
**Target repository:** `mwl313/RecoilCrewEX`  
**Intended location:** `docs/multiplayer-expansion/RECOILCREW_EX_FLEET_MULTIPLAYER_EXPANSION_DESIGN.md`  
**Legacy documentation location:** `docs/legacy/`  
**Implementation strategy:** Staged migration; do not attempt as one monolithic rewrite  
**Primary technical model:** One server-authoritative match containing a fleet of tank entities  
**Maximum initial room size:** Four connected players  
**Maximum initial fleet size:** Four tanks

---

# 0. Document authority

This document defines the intended direction of RecoilCrewEX.

Older Recoil Crew design documents and Codex prompts describe a one-tank architecture and may contain rules that are no longer valid for RecoilCrewEX. Those documents remain useful historical references, but they are not authoritative for the fleet expansion.

When documents disagree, use this order:

1. Direct product decisions in this document.
2. Later approved documents inside `docs/multiplayer-expansion/`.
3. `docs/UI_DESIGN_SYSTEM.md` for active visual grammar and UI consistency, except where a newer expansion document deliberately overrides a specific interaction/layout requirement.
4. Current RecoilCrewEX implementation reports.
5. Current code and tests, where not contradicted by an approved design.
6. Files under `docs/legacy/`.

All superseded legacy design documents and implementation prompts should be moved under:

```text
docs/legacy/
```

while preserving enough of their previous directory structure to make them discoverable.

The following active design system is **not legacy** and must remain at its current root-level documentation path:

```text
docs/UI_DESIGN_SYSTEM.md
```

`docs/UI_DESIGN_SYSTEM.md` remains the authoritative visual grammar for all new RecoilCrewEX UI, including the fleet lobby, teammate HUD, live reward overlays, tank-selection UI, results, and reconnect states. It must not be moved into `docs/legacy/`.

Do not delete valuable historical reasoning. Clearly mark superseded material as legacy.

---

# 1. Executive summary

RecoilCrewEX expands the original game from:

```text
one shared tank
one Driver
one Gunner
maximum two players
one team progression inventory
global reward pauses
```

into:

```text
one shared battlefield
one to four players
one to four tanks
solo or split control for every tank
multiple selectable tank archetypes
personal XP and level-up progression
tank-owned relic inventories
live reward presentation while the match continues
```

Examples of valid fleet composition include:

```text
2 players:
- one split-control tank
- two solo-control tanks

3 players:
- one split-control tank + one solo-control tank
- three solo-control tanks

4 players:
- two split-control tanks
- one split-control tank + two solo-control tanks
- four solo-control tanks
```

The architecture must not special-case every composition. Every composition is produced by the same generic model:

```text
fleet
→ tank slots
→ control mode per tank
→ stations
→ one player assigned to every required station
```

The shared match still owns:

- the arena;
- stage progression;
- horde director;
- enemies;
- bosses;
- world chests;
- projectiles;
- score;
- victory and defeat.

Progression changes fundamentally:

- **Kill XP belongs exclusively to the player credited with the kill.**
- **Every player has an independent level and upgrade build.**
- **Relics belong to the tank that claims the relic chest.**
- **A split Driver and Gunner share their tank’s relic effects.**
- **The match never pauses for an upgrade selection or relic reveal.**
- **Reward overlays become non-modal live-combat interfaces.**
- **A short, server-authoritative, non-stackable Reward Guard protects a tank while a reward first appears, rather than granting unlimited invulnerability until the user eventually chooses.**

---

# 2. Binding product decisions

The following decisions are binding unless explicitly superseded later.

## 2.1 Fleet composition

- Multiplayer supports one to four connected players.
- A fleet contains one to four tanks.
- Every tank is either `solo` or `split`.
- A solo tank requires one `solo` station.
- A split tank requires one `driver` and one `gunner` station.
- Every connected player occupies exactly one station.
- Every configured station must be occupied before a match can start.
- The fleet layout is chosen in the Multiplayer lobby.
- The host controls the fleet structure.
- Players claim stations inside that structure.

## 2.2 Vehicle selection

- RecoilCrewEX supports multiple tank archetypes.
- A solo player chooses the archetype for their solo tank.
- The Driver chooses the archetype for a split-control tank.
- The Gunner can inspect, but not override, the selected split-tank archetype.
- The server validates all archetype selections.
- Tank archetypes are intended to be sidegrades, not a vertical power ladder.

## 2.3 Match model

- One room runs one authoritative match.
- All tanks exist inside that match.
- Do not create one `Match` instance per tank.
- Enemies, bosses, chests, stage state, and the world are shared.
- Each tank has independent body, turret, integrity, loadout, input, modifiers, relics, and disabled/repair state.

## 2.4 XP and upgrades

- XP is not shared.
- Enemy kill XP is credited to the player who owns the killing damage.
- Final blow ownership is authoritative.
- Other players cannot steal or collect that XP.
- Each player has independent:
  - XP;
  - level;
  - pending level-ups;
  - upgrade offers;
  - selected upgrade modifiers;
  - upgrade history/summary.
- A Driver’s upgrades affect the Driver-controlled/tank-body scope.
- A Gunner’s upgrades affect the Gunner/weapon scope.
- A solo player can receive combined tank-and-weapon upgrades.
- Upgrade choices are never shared across the fleet.

## 2.5 Relics

- Relics are not fleet-shared.
- A relic chest is claimed by one tank.
- The resulting relic belongs to that tank.
- Both occupants of a split tank benefit from the tank’s relic inventory.
- Non-stackable relic eligibility is evaluated independently per tank.
- Different tanks may own the same non-stackable relic.
- Stackable relics stack independently per tank.
- There is no non-stackable duplicate-to-XP conversion.
- A tank cannot roll one of its already-owned non-stackable relics again.

## 2.6 Reward flow

- Upgrade and relic presentation does not pause the match.
- Global simulation, enemies, other tanks, timers, projectiles, and stage progression continue.
- The local player’s gameplay view remains visible.
- Upgrade selection is designed around direct hotkeys, primarily `1`, `2`, and `3`.
- Pointer lock remains active.
- The standard live-reward path does not require a mouse cursor.
- Upgrade selection auto-resolves after a bounded deadline.
- Relic results apply authoritatively without waiting for a dismiss acknowledgement.
- Local presentation dismissal never gates simulation.

## 2.7 Reward protection

Unlimited invulnerability until a player chooses is forbidden because it is exploitable.

RecoilCrewEX instead uses a short **Reward Guard**:

- applied to the tank associated with the reward;
- server-authoritative;
- content-configured;
- full incoming-damage immunity for a short initial duration;
- ends when its maximum duration expires;
- may end early when the relevant selection resolves;
- does not stack;
- does not extend when another reward arrives during the active guard;
- has a tank-level rearm/cooldown window;
- does not stop collision or world movement;
- is visibly communicated with a brief shield effect.

Initial tuning targets:

```text
level-up Reward Guard:
2.0 seconds maximum

relic/chest Reward Guard:
2.5 seconds maximum

guard rearm window:
approximately 6–8 seconds per tank

upgrade auto-pick deadline:
approximately 8 seconds
```

These values are tuning constants, not hardcoded architectural assumptions.

---

# 3. Current baseline and why a real transition is required

The completed Recoil Crew baseline is highly reusable, but its core ownership model is singular.

Known baseline assumptions include:

```text
MatchState.tank
MatchState.turret

Room.driver
Room.gunner

one DriverInput state
one GunnerInput state

one loadout
one WeaponSystem

one tank rules resolver
one team progression state
one relic inventory
one global reward flow
one horde relevance center
one client tank rig
```

The current one-tank architecture is not a failure. It was appropriate for the original game.

However, adding extra tanks as exceptions around the singleton would create permanent technical debt.

Do not implement Fleet mode as:

```text
state.tank
state.extraTank1
state.extraTank2
```

or:

```text
one real tank
plus allied-tank special entities
```

or:

```text
one Match instance for every tank
```

The transition must promote tanks, players, stations, progression, and rules into proper collections and ownership records.

Before implementation begins, Codex/DeepSeek must re-audit the exact current RecoilCrewEX file paths and update this document’s path references if the copied baseline has already changed.

---

# 4. Goals

## 4.1 Player-facing goals

- Make every party size from one to four enjoyable.
- Preserve the original split-control identity.
- Allow players to choose teamwork intensity.
- Make fleet composition a meaningful pre-match decision.
- Support distinct vehicle playstyles.
- Let every player create a personal build.
- Let each tank develop a distinct relic identity.
- Avoid stopping three other players because one person leveled.
- Keep reward moments satisfying during active combat.
- Create emergent fleet tactics:
  - formation;
  - specialization;
  - rescue;
  - pressure splitting;
  - tank synergies.

## 4.2 Technical goals

- Retain server authority.
- Retain deterministic content-driven simulation.
- Preserve current Driver and Gunner responsiveness.
- Preserve Single Player as a one-player/one-solo-tank fleet.
- Preserve original Multiplayer as a two-player/one-split-tank fleet.
- Keep fleet entities data-driven.
- Keep progression and relic ownership explicit.
- Make kill attribution reliable across projectiles, Dash, barrels, chain reactions, relics, and delayed effects.
- Keep per-client network relevance scalable.
- Support staged migration with working builds at every major phase.

---

# 5. Non-goals for the first fleet release

The first complete fleet release does not require:

- more than four players;
- more than four tanks;
- PvP;
- allied friendly-fire damage;
- mid-match public matchmaking;
- replacing disconnected players with bots;
- entering a running match as a brand-new replacement player;
- players moving between tanks during a match;
- boarding or dismounting;
- manual teammate repair gameplay;
- towing;
- voice chat;
- separate maps for every fleet composition;
- one flow field per tank;
- per-enemy HRTF audio;
- fully different progression systems for every archetype;
- arbitrary modded vehicles from unvalidated client data.

These can be future expansions after the fleet architecture is stable.

---

# 6. Terminology

## Player

A connected or reconnectable human identity.

```ts
type PlayerId = string;
```

A player owns:

- personal XP;
- personal level;
- personal upgrade history;
- one station assignment.

## Tank

An authoritative vehicle entity in the fleet.

```ts
type TankId = number;
```

A tank owns:

- body state;
- turret state;
- integrity;
- selected archetype;
- resolved rules;
- loadout;
- relic inventory;
- Reward Guard state;
- disabled/repair state.

## Control mode

```ts
type TankControlMode = 'solo' | 'split';
```

## Station

```ts
type TankStation = 'solo' | 'driver' | 'gunner';
```

## Assignment

An authoritative binding between a player and one station on one tank.

```ts
interface PlayerAssignment {
  playerId: PlayerId;
  tankId: TankId;
  station: TankStation;
}
```

## Fleet

The set of configured tanks and assignments in one match.

## Personal progression

XP, level, and upgrades owned by one player.

## Tank progression

Relic ownership and tank-scoped reward state.

## Attribution

The authoritative record identifying which player/tank/action owns damage or a kill.

## Live reward

A reward interface that appears while simulation continues.

---

# 7. Fleet composition model

## 7.1 Lobby fleet layout

Recommended lobby model:

```ts
interface FleetLayout {
  revision: number;
  tanks: FleetTankSlot[];
}

interface FleetTankSlot {
  tankId: TankId;
  controlMode: TankControlMode;
  archetypeId: string;
  stations: FleetStationSlot[];
}

interface FleetStationSlot {
  station: TankStation;
  playerId: PlayerId | null;
}
```

Rules:

```text
solo tank:
stations = [solo]

split tank:
stations = [driver, gunner]
```

The fleet layout must not permit:

- `solo` plus `driver` on the same tank;
- two Drivers on one tank;
- two Gunners on one tank;
- one player assigned to two stations;
- a tank with an invalid archetype;
- a split tank without both seats filled at start.

## 7.2 Valid composition equation

A layout is valid when:

```text
sum(required station count for every tank)
=
connected assigned player count
```

and every required station is occupied exactly once.

## 7.3 Presets

Recommended UX presets:

```text
SHARED CREW
1 split tank

DUAL ASSAULT
2 solo tanks

MIXED CREW
1 split tank + 1 solo tank

TWO CREWS
2 split tanks

FULL SQUADRON
4 solo tanks

CUSTOM
editable configuration
```

Presets only create layout data.

No gameplay logic should branch on preset names.

## 7.4 Fleet layout authority

The server owns:

- layout revision;
- tank slot IDs;
- station availability;
- player assignments;
- archetype validity;
- Ready invalidation;
- countdown eligibility.

The client submits requests.

It does not submit a trusted final fleet.

## 7.5 Ready invalidation

Reset all Ready states when any of these changes:

- tank added/removed;
- control mode changed;
- archetype changed;
- player joins/leaves/disconnects;
- station assignment changes;
- station swap requested/accepted;
- host changes a fleet-affecting setting.

---

# 8. Lobby and station UX

## 8.1 Generic station ownership

Replace the current global role idea with station ownership.

The lobby card for each tank should show:

```text
TANK A
VANGUARD
SPLIT CONTROL

DRIVER     Player One
GUNNER     Player Two
```

or:

```text
TANK B
SCOUT
SOLO CONTROL

PILOT      Player Three
```

## 8.2 Claiming stations

A player may:

- claim an empty station;
- vacate their station;
- request a swap with an occupied station;
- accept/reject a swap;
- inspect tank information.

A player cannot:

- claim two stations;
- change another player’s station without authority;
- change a split tank’s archetype unless they are its Driver;
- change a solo tank’s archetype unless they are its solo player.

## 8.3 Host powers

The host may:

- choose a preset;
- add/remove tank slots;
- switch a tank between solo and split;
- kick a disconnected/invalid player if that feature exists;
- reset the layout.

The host should not be able to silently reassign a connected player without confirmation, except when a layout change invalidates the station.

## 8.4 Countdown eligibility

The server starts the match only when:

- player count is one to four;
- every connected player is assigned once;
- every required station is filled;
- every tank has a valid archetype;
- no station swap is pending;
- all players are Ready;
- required assets are available/preloaded;
- protocol/content versions match.

---

# 9. Tank archetypes

## 9.1 Vehicle archetype definition

Add a complete lobby-selectable archetype.

```ts
interface VehicleArchetypeDefinition {
  id: string;
  label: string;
  description: string;
  iconAssetId: string;

  tankDefinitionId: string;
  loadoutDefinitionId: string;

  allowedControlModes: TankControlMode[];
  powerRating: number;

  comparisonStats: {
    integrity: number;
    mobility: number;
    firepower: number;
    handling: number;
  };
}
```

## 9.2 Archetype ownership

An archetype binds:

- tank stats;
- physical footprint;
- rig/model;
- camera anchor;
- turret geometry;
- loadout;
- weapon stat blocks;
- selection visuals;
- balancing power rating.

Do not make the client combine arbitrary tank and loadout IDs.

## 9.3 Sidegrade philosophy

Initial conceptual archetypes:

| Archetype | Strength | Weakness |
|---|---|---|
| Striker | Balanced | No extreme specialization |
| Scout | Speed, steering, Dash | Lower integrity and lighter firepower |
| Vanguard | Integrity, stability | Slow acceleration and steering |
| Siege | Cannon power and splash | Long reload and poor mobility |

These are design directions, not binding numbers.

## 9.4 Selection ownership

```text
solo tank:
solo player selects archetype

split tank:
Driver selects archetype
```

If the Driver changes, selection authority follows the new Driver.

The selected archetype itself remains attached to the tank slot.

---

# 10. Authoritative match data model

## 10.1 Fleet match state

Recommended high-level structure:

```ts
interface MatchState {
  matchId: string;
  time: number;
  phase: MatchPhase;

  fleet: FleetMatchState;

  enemies: EnemyState[];
  shells: ShellState[];
  barrels: BarrelState[];
  chests: TreasureChestState[];
  xpShards: XpShardState[];

  stage: StageState;
  score: ScoreState;
  results: MatchResultsState | null;
}

interface FleetMatchState {
  tanks: TankEntityState[];
  players: PlayerMatchState[];
  assignments: PlayerAssignment[];
}
```

## 10.2 Tank entity state

```ts
interface TankEntityState {
  id: TankId;
  archetypeId: string;
  controlMode: TankControlMode;

  body: TankBodyState;
  turret: TurretState;

  disabled: boolean;
  repairRemaining: number;

  relics: TankRelicState;
  rewardGuard: RewardGuardState;
}
```

The existing `TankState` can become `TankBodyState` or remain named `TankState` inside `TankEntityState`.

## 10.3 Player match state

```ts
interface PlayerMatchState {
  playerId: PlayerId;
  connected: boolean;
  assignment: PlayerAssignment;
  progression: PlayerProgressionState;
  stats: PlayerRunStats;
}
```

## 10.4 Compatibility

The existing modes become:

```text
Single Player:
1 player
1 solo tank

Classic split Multiplayer:
2 players
1 split tank
```

Do not preserve singleton architecture internally merely to make these modes work.

They should be ordinary fleet layouts.

---

# 11. Runtime architecture

## 11.1 FleetSystem

Introduce a match-scoped fleet owner.

```ts
class FleetSystem {
  readonly tanks: Map<TankId, TankRuntime>;

  step(dt: number): void;
  livingTanks(): TankRuntime[];
  getTank(id: TankId): TankRuntime;
  nearestLivingTank(x: number, z: number): TankRuntime | null;
}
```

## 11.2 TankRuntime

Each tank runtime owns:

```text
body state
turret state
resolved TankRulesRuntime
loadout runtime
weapon system
Driver input
Gunner input
input edge latches
local tank effects
tank relic projection
Reward Guard
repair/disabled flow
```

## 11.3 Shared systems

Remain match-level:

```text
arena world
stage director
horde director
enemy system
projectile collection
barrels
world chests
score
results
fleet progression coordinator
```

## 11.4 Do not create one Match per tank

Multiple Match instances would duplicate:

- world state;
- enemies;
- stage timers;
- boss state;
- chest state;
- collision;
- results.

They would be impossible to reconcile cleanly.

One match with multiple tank runtimes is binding.

---

# 12. Rules and stat resolution

The current one-resolver model must become layered per tank.

## 12.1 Shared rules

`MatchRules` or a renamed fleet-level rules object should still own:

- content pack;
- mode;
- difficulty;
- arena;
- enemy definitions;
- stage/horde content;
- archetype definitions;
- upgrade/relic definitions.

## 12.2 TankRulesRuntime

Every tank has a separate resolver.

```ts
class TankRulesRuntime {
  readonly tankId: TankId;
  readonly archetypeId: string;
  readonly resolver: StatResolver;

  movementBlock(): MovementRulesBlock;
  weaponBlock(): WeaponRulesBlock;
}
```

Modifier sources include:

```text
base archetype
difficulty/fleet scaling
player upgrade source(s)
tank relic source
temporary tank effects
```

## 12.3 Player upgrade sources

Use stable IDs:

```text
playerUpgrade:<playerId>:<offerId>:<effectIndex>
```

Driver and Gunner modifiers on the same split tank coexist in the tank’s resolver, but ownership remains attached to the player.

## 12.4 Scope metadata

Every upgrade stat/effect needs a scope.

```ts
type UpgradeEffectScope =
  | 'driver'
  | 'gunner'
  | 'solo'
  | 'tankBody'
  | 'tankWeapon'
  | 'tankAll';
```

The offer generator chooses only effects valid for the player’s station.

## 12.5 Max-integrity behavior

Preserve the approved integrity rule:

```text
if a newly acquired upgrade or relic increases max integrity,
current integrity increases by the exact resolved max-integrity gain
```

This is evaluated per tank.

Do not perform the repair inside a generic resolver re-projection method.

Apply it exactly once at successful reward acquisition.

---

# 13. Input routing and authority

## 13.1 Assignment-derived control

The server derives what a player may control from the authoritative assignment.

It never trusts a client-provided role.

## 13.2 Input messages

Recommended:

```ts
interface TankInputMessage {
  t: 'input';
  seq: number;
  tankId: TankId;
  driver?: DriverInput;
  gunner?: GunnerInput;
}
```

## 13.3 Solo input

A solo player sends both sections for their assigned tank.

## 13.4 Split input

A Driver may send only `driver`.

A Gunner may send only `gunner` and discrete weapon actions.

## 13.5 Discrete actions

```ts
interface TankActionMessage {
  t: 'action';
  tankId: TankId;
  actionSeq: number;
  action: GunnerActionType;
  aimYaw?: number;
  aimPitch?: number;
}
```

## 13.6 Validation

Reject:

- wrong tank ID;
- wrong station action;
- stale sequences;
- input for a disabled tank;
- action during invalid match phase;
- weapon action from Driver;
- movement input from Gunner;
- any control input from an unassigned client.

---

# 14. Prediction model

Each client predicts only the tank it controls.

## 14.1 Solo

Predict:

- chassis;
- Dash/jump;
- turret;
- weapon presentation;
- local recoil.

## 14.2 Split Driver

Predict:

- chassis;
- Dash;
- jump;
- Driver camera.

Present the remote Gunner’s turret through interpolation.

## 14.3 Split Gunner

Predict:

- local turret;
- local weapon presentation;
- shared chassis from sanitized Driver relay for that tank.

## 14.4 Other tanks

Other tanks use remote interpolation.

## 14.5 Prediction identity

All pending input, action, and impulse records must be keyed by:

```text
tankId
+
sequence
```

Do not assume global Driver/Gunner sequence spaces.

---

# 15. Client tank rendering

Replace the singleton tank rig with:

```ts
class TankViewRegistry {
  readonly views: Map<TankId, TankView>;
}
```

Each `TankView` owns:

- chassis;
- turret;
- barrel;
- shield;
- archetype/rig revision;
- local/remote presentation mode;
- engine audio emitter;
- teammate marker;
- disabled/repair presentation.

The active camera follows the client’s assigned tank.

Remote tanks receive world-space:

- engine audio;
- cannon/MG SFX;
- muzzle VFX;
- Dash/jump/landing VFX;
- shield/guard VFX;
- disable/repair VFX.

---

# 16. Networking and replication

## 16.1 Shared and private data

Separate snapshot content into:

### Shared match block

- fleet tank states;
- enemies/projectiles/chests;
- stage;
- score;
- public player levels/status;
- tank relic inventories;
- world state.

### Client-private block

- assignment;
- input/action acknowledgements;
- local pending offer cards;
- local progression details;
- player-specific horde relevance;
- local prediction metadata.

## 16.2 Per-client horde relevance

The original shared tank allowed one room-wide relevance center.

Fleet mode requires one relevance center per connected player/tank.

```ts
Map<PlayerId, HordeReplicationTracker>
```

Two occupants of one split tank may share the same relevance result internally, but the server can optimize that later.

Correctness comes first.

## 16.3 Snapshot serialization

A room can no longer always serialize one identical snapshot string for all clients.

Recommended:

1. Build one shared snapshot base.
2. Build/cache horde blocks per unique controlled tank.
3. Append client-private ack/progression data.
4. Serialize/send per client.

With four clients this is feasible but must be benchmarked.

---

# 17. Combat attribution

Personal XP requires authoritative attribution across every damage path.

## 17.1 Attribution record

```ts
interface CombatAttribution {
  sourcePlayerId: PlayerId | null;
  sourceTankId: TankId | null;
  sourceStation: TankStation | null;

  sourceKind:
    | 'mg'
    | 'cannon'
    | 'dash'
    | 'contact'
    | 'barrel'
    | 'relic'
    | 'environment';

  sourceActionSeq?: number;
  sourceWeaponId?: string;
  sourceRelicId?: string;
}
```

## 17.2 Damage contract

Every player-originated damage request carries attribution.

Do not infer the player at kill time from the current tank occupant if a projectile may have been fired earlier.

## 17.3 Attribution examples

```text
MG kill:
Gunner or Solo player

Cannon kill:
Gunner or Solo player

Dash/Roadkill:
Driver or Solo player

Barrel triggered by cannon:
firing Gunner/Solo player

Barrel chain:
inherit original triggering attribution

Relic effect triggered by a weapon:
weapon owner player

Relic effect triggered by Dash:
Driver/Solo player

Pure environment:
no player kill XP
```

## 17.4 Final blow

The damage application that reduces HP to zero owns the kill.

No automatic split kill XP.

Assists may exist as score/stat events later, but they do not take XP away from the killer.

## 17.5 Delayed damage

Projectiles, chain reactions, and delayed relic effects retain the attribution captured when created.

Do not look up “who currently controls this tank” as a substitute.

---

# 18. Personal XP

## 18.1 Player progression state

```ts
interface PlayerProgressionState {
  playerId: PlayerId;

  level: number;
  currentXp: number;
  xpForNextLevel: number;
  totalXpCollected: number;

  pendingLevelUps: number;
  levelUpOffersCompleted: number;

  activeUpgradeSelection: PlayerUpgradeSelection | null;
  upgradeSummary: LevelUpgradeStatSummary[];
}
```

## 18.2 XP awarding

On enemy death:

```text
resolve killing CombatAttribution
→ resolve sourcePlayerId
→ create personal XP entitlement/shard
→ only that player can receive the XP
```

## 18.3 Owner-locked XP shards

Preserve physical XP-shard gameplay with explicit ownership.

```ts
interface XpShardState {
  id: number;
  value: number;

  ownerPlayerId: PlayerId;
  ownerTankId: TankId;

  // position/velocity/lifetime...
}
```

Rules:

- only the owner’s assigned tank can magnetize/collect the shard;
- another tank cannot steal it;
- a split tank can collect shards belonging to either occupant;
- collection awards the shard to `ownerPlayerId`, not generically to the tank;
- other players may see a muted presentation, but cannot collect;
- tank relic magnet effects apply to owner-locked shards for occupants of that tank.

The initial release may preserve current expiry/missed-XP behavior. If guaranteed XP is desired later, add explicit expiry banking rather than accidentally allowing theft.

## 18.4 Disconnect behavior

If a credited player is reconnecting within grace:

- their player progression state remains;
- attributed delayed kills may still credit them;
- their owner-locked shards remain tied to them.

If the player permanently leaves and the tank becomes abandoned/disabled, uncollected XP may expire under normal rules.

## 18.5 Driver progression parity

Kill XP remains exclusive.

However, split Drivers may naturally obtain fewer kills than Gunners.

The architecture should support non-shared personal XP from explicitly Driver-owned skill events, for example:

- successful Dash impacts;
- roadkill kills;
- high-risk dodges;
- objective-driving contributions.

These must be separately authored `ProgressionXpSource` values.

They must not silently siphon part of the Gunner’s kill XP.

Initial balancing should measure:

```text
Driver levels per minute
Gunner levels per minute
Solo levels per minute
```

before selecting multipliers or alternative Driver XP sources.

---

# 19. Personal level-up upgrades

## 19.1 Independent offers

Every player has an independent selection state.

Multiple players may have active upgrade offers simultaneously.

A player sees only their own cards.

Teammates may see a small public status such as:

```text
Player Two — LEVELING
```

but never need the private card contents.

## 19.2 Offer pools

```text
split Driver:
movement, integrity, Dash, jump, grip, chassis effects

split Gunner:
MG, cannon, charge, splash, recoil, turret effects

Solo:
combined valid pool
```

## 19.3 Application

An accepted upgrade:

1. is owned by the player;
2. is recorded in that player’s summary;
3. installs a stable modifier into the assigned tank’s resolver;
4. affects only its valid scope;
5. does not alter another tank;
6. does not alter another player’s progression.

## 19.4 Queueing

A player can continue earning XP while an offer is active.

Use:

```text
one active offer
+
pendingLevelUps count
```

After selection:

```text
brief presentation settle
→ next personal offer starts
```

No reward queue owned by one player may pause or overwrite another player’s offer.

---

# 20. Live upgrade overlay

The existing full-screen reward presentation must be adapted for live combat.

## 20.1 Placement

Recommended:

```text
right-side live reward panel
approximately 300–380px wide
no full-screen scrim
center reticle unobstructed
left tactical drawer unobstructed
```

At introduction:

```text
small explosive level-up hit
→ cards punch in
→ composition docks to the right side
```

The presentation can remain flashy inside its bounded area.

Do not darken or cover the whole battlefield.

## 20.2 Controls

Primary binding:

```text
1 → card 1
2 → card 2
3 → card 3
```

While an offer is active, these keys belong to the reward layer.

Gameplay movement, aiming, firing, and camera continue.

Do not release pointer lock.

Do not require Escape.

Do not require a DOM cursor.

## 20.3 Input architecture

Do not use the old progression context as a complete gameplay-ownership boundary.

Replace it with a layered input model:

```text
GameplayInputLayer
+
LiveRewardHotkeyLayer
```

The reward layer consumes only its reserved selection keys.

The gameplay layer continues processing:

- WASD;
- mouse aim;
- fire;
- Dash;
- jump.

## 20.4 Deadline

Recommended first-pass deadline:

```text
8 seconds
```

On timeout:

- server chooses deterministically;
- applies the upgrade;
- closes the offer;
- continues the pending queue.

Do not let a player retain an unresolved offer forever.

## 20.5 Auto-pick

Auto-pick must be deterministic from:

```text
match seed
playerId
offer sequence
```

Do not trust a client random choice.

---

# 21. Reward Guard

## 21.1 Purpose

A live reward can temporarily divide the player’s attention.

Reward Guard provides a short fairness window without turning delayed selection into an invulnerability exploit.

## 21.2 State

```ts
interface RewardGuardState {
  active: boolean;
  startedAt: number;
  expiresAt: number;
  rearmAt: number;
  source: 'levelUp' | 'relic';
}
```

## 21.3 Level-up rule

When a player’s first readable upgrade offer appears:

- attempt to start guard on their assigned tank;
- maximum approximately 2.0 seconds;
- end early when that offer resolves, if desired;
- do not extend if guard is already active;
- do not start if tank guard rearm has not elapsed.

## 21.4 Split tank behavior

If Driver and Gunner level at nearly the same time:

- the tank receives one guard;
- the second offer does not stack or extend it;
- both personal offers remain independent.

## 21.5 Relic rule

When a tank successfully claims a chest:

- attempt to start approximately 2.5 seconds of guard;
- one guard for the tank;
- no stacking from another simultaneous reward.

## 21.6 Damage behavior

While active:

```text
incoming HP/integrity damage = blocked
```

Still allow:

- movement;
- collisions;
- aiming;
- firing;
- stage progression;
- status timers.

Blocked hits may produce a small shield-impact effect.

Do not credit fake damage events.

## 21.7 Anti-exploit constraints

- no client-controlled guard duration;
- no extension from repeated UI open/close;
- no extension from queued level-ups;
- no extension from both split occupants triggering;
- no indefinite guard tied to user dismissal;
- no stack multiplicity;
- server authority only.

---

# 22. Tank-owned relics

## 22.1 Tank relic state

```ts
interface TankRelicState {
  stacks: Record<string, number>;
  acquisitionOrder: string[];
  acquisitionSequence: number;
}
```

## 22.2 Eligibility

For a particular tank:

```text
stackable relic:
eligible after acquisition

non-stackable relic:
eligible only while not owned by that tank
```

Different tanks have separate eligibility.

## 22.3 Modifier projection

Relic modifiers install only into the claiming tank’s resolver/effect runtime.

Do not maintain one fleet-global relic projector.

## 22.4 Split tank

Driver and Gunner share:

- integrity effects;
- movement effects;
- weapon effects;
- capabilities;
- triggers

according to the relic’s defined tank scope.

The relic is not duplicated into two player inventories.

---

# 23. Relic scope model

Every relic effect requires explicit scope.

```ts
type RelicEffectScope =
  | 'tank'
  | 'tankBody'
  | 'tankWeapon'
  | 'driverAction'
  | 'gunnerAction'
  | 'sourcePlayer'
  | 'targetTank';
```

Examples:

```text
HEARTY TANK:
tank

TWIN SHELL:
tankWeapon

PHASE DASH:
driverAction/tankBody

VAMPIRE ROUNDS:
source weapon heals source tank

SAFE HAVEN:
owner tank on wave clear

PHOENIX CORE:
one revive charge per tank

MAGNET CORE:
owner tank attracts owner-locked XP shards
for both occupants
```

Relics that previously applied global enemy debuffs require an explicit redesign:

- debuff enemies hit by the owner tank;
- create an owner-tank aura;
- or remain intentionally fleet-wide only if a later design approves it.

Do not preserve accidental global scope.

---

# 24. Relic chest claim

## 24.1 Shared world entity

Relic chests remain shared world objects.

## 24.2 Atomic claim

Add:

```ts
claimingTankId: TankId | null;
```

The server resolves claim candidates in one simulation step.

Recommended deterministic tie-break:

1. eligible living tanks inside radius;
2. shortest squared distance;
3. lowest stable `tankId`.

## 24.3 Claim lock

Once claimed:

- other tanks cannot claim it;
- opening animation belongs to the claiming tank;
- reward RNG uses the claiming tank’s relic state;
- result is applied only to claiming tank.

## 24.4 Destroyed/disabled tank

If a tank claims a chest and becomes disabled during opening:

- claim remains with that tank;
- relic applies to that tank;
- reveal is queued for its occupants;
- no other tank steals the claimed chest.

---

# 25. Live relic reveal

## 25.1 Authority

The relic result is authoritative and applied when the chest finishes opening.

It does not wait for:

- local click;
- Driver acknowledgement;
- Gunner acknowledgement;
- all-player acknowledgement.

## 25.2 Presentation

Solo tank:

- one local reveal.

Split tank:

- both occupants receive the same tank relic reveal.

Each client dismisses or auto-dismisses presentation locally.

One occupant cannot hold the simulation or the other occupant’s UI hostage.

## 25.3 Layout

Use a non-modal right-side or upper-right reveal.

It may have:

- chest-to-card energy transfer;
- rarity roulette;
- strong lock;
- stack-up treatment.

It must not:

- use a full-screen opaque overlay;
- disable the whole match;
- require both occupants to acknowledge;
- hide the central combat view for an unbounded period.

## 25.4 Dismissal

Recommended:

```text
auto-minimize after approximately 4 seconds
optional local dismiss input
```

The relic stays in the tank inventory regardless of presentation.

## 25.5 Future relic choices

If RecoilCrewEX later changes relic chests from random reveal to multi-choice:

```text
solo tank:
solo player chooses

split tank:
Driver chooses by default
Gunner sees the options/result
```

That future choice must still use a bounded timeout and no global pause.

---

# 26. Reward presentation concurrency

A client may receive:

- a personal level-up offer;
- a tank relic reveal;
- combat warnings;
- teammate status.

Use a local `RewardPresentationQueue`.

Priority recommendation:

1. active personal upgrade cards remain selectable;
2. relic reveal appears as a compact notification above/beside them;
3. queued relic animations play sequentially;
4. no reward notification blocks input for another.

Authority never waits for presentation queue completion.

---

# 27. Enemy targeting

## 27.1 Runtime target

Every enemy has:

```ts
targetTankId: TankId | null;
```

Prefer runtime-only storage unless replication is needed for presentation.

## 27.2 Selection factors

- target alive/disabled state;
- reachability;
- distance;
- recent player/tank threat;
- current target hysteresis;
- local pressure.

## 27.3 Hysteresis

Do not retarget every tick to the mathematically closest tank.

Keep current target unless:

- disabled;
- unreachable;
- substantially farther than a candidate;
- threat difference passes a threshold.

## 27.4 Ranged aim and melee

All attack behaviors use the selected target tank for:

- aim;
- contact;
- charge;
- projectile destination;
- melee reservation.

Remove direct assumptions about one global tank.

---

# 28. Navigation

## 28.1 Multi-source flow field

Use one horde flow field seeded by all active tank positions.

This guides ordinary distant enemies toward the nearest reachable active tank.

Do not create four full flow fields initially.

## 28.2 Near-field target behavior

Near engagement range:

- explicit `targetTankId` controls final movement;
- melee reservation manager is selected by target tank;
- ranged hold/attack geometry uses target tank.

---

# 29. Per-tank attack concurrency

Create:

```ts
Map<TankId, MeleeReservationManager>
```

Each tank can have its own melee attacker cap.

Ranged/specialist concurrency may similarly be budgeted per target tank.

This prevents all enemies in the arena from selecting one tank’s attack window simultaneously.

---

# 30. Spawn pressure across the fleet

## 30.1 Spawn safety

A candidate spawn must respect minimum visibility/distance constraints relative to every living player tank.

## 30.2 Pressure assignment

The horde director can select a target pressure zone using:

- nearby enemy count per tank;
- recent damage taken;
- isolation;
- time since last reinforcement;
- tank power/archetype;
- stage intent.

## 30.3 Goal

Avoid persistent extremes:

```text
Tank A receives all enemies
Tank B sees no combat
```

Temporary unequal pressure remains valid and interesting.

---

# 31. Allied tank collision

At four tanks, pairwise checks are cheap.

Rules:

- tanks cannot occupy the same space;
- no allied collision damage;
- use forgiving separation;
- preserve tangential movement;
- limit impulse griefing;
- server authority wins.

Remote tanks may be prediction-side collision proxies.

---

# 32. Friendly fire

Initial binding rule:

```text
allied weapon damage:
off

allied collision damage:
off

firing tank self-splash:
retain current intended behavior
```

Projectiles carry:

```ts
ownerTankId: TankId;
ownerPlayerId: PlayerId | null;
```

This enables correct self/allied distinction and attribution.

Friendly fire can become a later difficulty modifier.

---

# 33. Tank disable, repair, and fleet defeat

## 33.1 Tank disable

When integrity reaches zero:

- that tank becomes disabled;
- its controls stop;
- it is removed from enemy target eligibility;
- its occupants remain in the match;
- other tanks continue.

## 33.2 Repair return

Initial Fleet V1 recommendation:

```text
if at least one allied tank remains active,
disabled tank returns after a repair timer
```

Spawn/repair location must be safe and deterministic.

## 33.3 Game over

```text
all tanks disabled simultaneously
→ fleet defeat
```

## 33.4 Future systems

Manual teammate repair, towing, and revive interactions are future features.

---

# 34. Progression balance implications

## 34.1 Solo versus split

A solo tank concentrates kills and XP into one player.

A split tank distributes action ownership between Driver and Gunner.

This creates different personal progression curves.

That difference can be interesting, but it must be measured.

## 34.2 No forced XP sharing

Do not “fix” balance by redistributing a killer’s XP.

Permitted tuning levers:

- role-specific level curves;
- personal XP multipliers;
- additional Driver-only skill XP sources;
- archetype power ratings;
- fleet difficulty;
- enemy density.

## 34.3 Fleet power

Difficulty should use fleet power rather than raw player count.

```ts
fleetPower = sum(activeTankArchetype.powerRating);
```

Possible scaling inputs:

- number of active tanks;
- archetype ratings;
- total weapon output;
- total integrity;
- control composition.

Do not use only:

```text
enemy HP × number of players
```

---

# 35. HUD and minimap

## 35.1 Local HUD

Show:

- local tank integrity;
- local station role;
- local player level/XP;
- local upgrades;
- local tank relic inventory;
- local weapon/movement state.

## 35.2 Teammate HUD

Compact fleet rows:

```text
Tank A  78%  Driver/Gunner
Tank B  41%  Solo
Tank C  DISABLED
```

Do not show every teammate’s private upgrade cards.

## 35.3 Minimap

Show friendly tanks with:

- distinct friendly color;
- chassis-facing triangle;
- tank label or short letter;
- disabled state.

The triangle points in vehicle direction, not camera direction.

## 35.4 Reward status

Teammates may have subtle indicators:

```text
LEVELING
RELIC ACQUIRED
DISCONNECTED
REPAIRING
```

These indicators must not obscure threat markers.

---

# 36. Results

Results should include:

## Fleet

- victory/defeat;
- total score;
- boss outcome;
- fleet composition;
- tank archetypes;
- total run time.

## Per tank

- damage;
- kills;
- integrity lost;
- disabled count;
- relic inventory;
- tank contribution.

## Per player

- station;
- kills;
- XP collected;
- final level;
- upgrades selected;
- Driver/Gunner contribution metrics.

Do not collapse personal progression back into one team level.

---

# 37. Reconnect and disconnect

## 37.1 Reconnect grace

Preserve:

- player ID;
- assignment;
- personal progression;
- pending offer;
- upgrade modifiers;
- tank archetype;
- tank relic state.

## 37.2 During disconnection

- station input becomes neutral;
- tank behavior depends on remaining station:
  - missing Driver: tank stops/holds position;
  - missing Gunner: turret ceases firing;
  - missing Solo: tank becomes inactive/parked;
- reconnect restores the same assignment.

## 37.3 Grace expiry

Initial recommendation:

- do not allow a brand-new replacement player mid-match;
- mark station permanently vacant;
- disable/abandon tank if it no longer has a valid control configuration;
- match continues if other tanks remain.

More advanced station reassignment can be designed later.

---

# 38. Determinism and RNG

Namespace deterministic streams by ownership.

Examples:

```text
upgrade offer:
matchId + playerId + offerSequence

upgrade values:
matchId + playerId + offerSequence

relic roll:
matchId + tankId + acquisitionSequence

chest claim tie:
simulation state + distance + tankId

auto-pick:
matchId + playerId + offerSequence
```

Do not use client RNG for authoritative choices.

---

# 39. Protocol transition

Protocol changes include:

- generic player identity;
- fleet layout;
- station assignments;
- tank IDs on inputs/actions/impulses;
- tank arrays in snapshots;
- projectile owner tank/player;
- personal progression blocks;
- tank relic blocks;
- private local offer block;
- per-client horde relevance;
- generic Ready/rematch state.

Use a deliberate protocol version bump.

Reject old clients clearly.

Do not attempt permissive mixed old/new match participation.

---

# 40. Content schema transition

Expected content additions:

```text
vehicle archetypes
allowed fleet presets
allowed archetypes per mode
fleet scaling policy
Reward Guard policy
personal progression policies
relic effect scope
upgrade effect scope
repair/disable policy
```

Possible definitions:

```text
content/vehicles/
content/fleet/
content/progression/player/
content/progression/tank-relics/
```

Follow existing content generation/validation conventions.

Do not edit generated content by hand.

---

# 41. Documentation reorganization

## 41.1 Active documentation locations

The authoritative expansion folder is:

```text
docs/multiplayer-expansion/
```

The active cross-project UI design system remains:

```text
docs/UI_DESIGN_SYSTEM.md
```

Do not move `docs/UI_DESIGN_SYSTEM.md` into the legacy tree. New fleet-facing UI must consult both the relevant expansion design and this active design system. When exact legacy UI component rules conflict with the usability requirements of the expansion, preserve Recoil Crew's design language while prioritizing the newer expansion requirement and actual in-game readability.

Recommended initial expansion contents:

```text
RECOILCREW_EX_FLEET_MULTIPLAYER_EXPANSION_DESIGN.md
```

Later documents may include:

```text
FLEET_PROTOCOL_DESIGN.md
PERSONAL_PROGRESSION_DESIGN.md
TANK_ARCHETYPE_AUTHORING_GUIDE.md
FLEET_LOBBY_UI_DESIGN.md
FLEET_IMPLEMENTATION_REPORT.md
```

## 41.2 Legacy folder

Move legacy design documents and prompts to:

```text
docs/legacy/
```

Preserve their previous relative paths where practical:

```text
docs/legacy/progression08/...
docs/legacy/netcode/...
docs/legacy/audio/...
```

Use `git mv` so history remains available.

## 41.3 Legacy banner

Add a short banner to legacy index/readme:

> These documents describe the pre-RecoilCrewEX one-tank architecture. They are retained for historical reference and do not override documents in `docs/multiplayer-expansion/`.

## 41.4 Index

Update `docs/README.md` so the new authoritative expansion documents appear first.

Fix moved relative links.

---

# 42. Migration roadmap

This transition must be split into reviewable milestones.

## Milestone 0 — Baseline and documentation

- move legacy design docs/prompts;
- add this design;
- record baseline tests;
- record current single-player and split-control qualification;
- add feature flags if needed.

Exit condition:

```text
no gameplay change
all existing tests pass
```

## Milestone 1 — IDs and generic ownership, still one tank

Introduce:

- `PlayerId`;
- `TankId`;
- generic assignment;
- tank ID on events/projectiles/inputs internally;
- compatibility layout with one split tank.

Do not enable multiple tanks yet.

Exit:

```text
classic one-tank Multiplayer unchanged
Single Player unchanged
```

## Milestone 2 — Fleet state with one tank

Replace singular state with:

```text
fleet.tanks[0]
fleet.players
assignments
```

Add temporary compatibility getters only where necessary.

Remove them before final fleet release.

Exit:

```text
one-tank behavior identical
```

## Milestone 3 — Per-tank runtime and rules

Create:

- `FleetSystem`;
- `TankRuntime`;
- per-tank resolver;
- per-tank weapon system;
- projectile owner IDs;
- tank-view registry.

Still one tank.

Exit:

```text
all singleton simulation behavior expressed through tank collection
```

## Milestone 4 — Two online solo tanks vertical slice

Implement:

- two tank entities;
- solo network input;
- remote allied tank rendering;
- enemy target selection;
- tank collision;
- fleet defeat;
- per-client horde relevance.

No arbitrary lobby yet; use a development preset.

Exit:

```text
two players can complete a match in two solo tanks
```

## Milestone 5 — Generic 1–4 player fleet lobby

Implement:

- max four players;
- generic stations;
- fleet presets/custom;
- Ready invalidation;
- per-player asset readiness;
- reconnect assignments;
- generic rematch votes.

Exit:

```text
valid solo-tank layouts launch
```

## Milestone 6 — Multiple split-control tanks

Generalize:

- Driver relay by tank ID;
- Gunner action by tank ID;
- split tank prediction;
- two split crews;
- mixed split/solo composition.

Exit:

```text
all valid 1–4 player compositions launch and control correctly
```

## Milestone 7 — Personal kill attribution and XP

Implement:

- CombatAttribution;
- owner-locked XP;
- PlayerProgressionState;
- per-player level curves;
- per-player HUD;
- personal stats.

Exit:

```text
killer receives XP
no other player receives/steals it
```

## Milestone 8 — Live personal upgrades

Implement:

- independent offers;
- non-pausing simulation;
- live right-side overlay;
- `1/2/3` selection;
- deterministic timeout;
- per-player modifier sources;
- Reward Guard.

Exit:

```text
four players may select independently while battle continues
```

## Milestone 9 — Tank-owned relics

Implement:

- atomic tank chest claims;
- per-tank inventories;
- per-tank pool filtering;
- relic scope audit;
- live reveal;
- no acknowledgement gate;
- relic Reward Guard.

Exit:

```text
different tanks can develop different relic builds
```

## Milestone 10 — Tank archetypes

Implement:

- archetype content;
- Driver/solo selection;
- per-tank rigs/loadouts;
- preload;
- lobby comparison UI;
- fleet power scaling.

Exit:

```text
multiple balanced selectable tanks
```

## Milestone 11 — Balance, UI, soak, and release hardening

- four-client browser soak;
- network profiling;
- progression parity;
- horde distribution;
- reward overlay readability;
- disconnect;
- rematch;
- results;
- content tuning.

---

# 43. Test plan

## 43.1 Composition

Test every valid composition:

```text
1 solo
1 split
2 solo
1 split + 1 solo
3 solo
2 split
1 split + 2 solo
4 solo
```

Invalid layouts must not start.

## 43.2 Input ownership

- Driver cannot fire.
- Gunner cannot drive.
- Solo controls both.
- Player cannot control another tank.
- Tank ID spoofing rejected.
- Stale sequence rejected.

## 43.3 Kill attribution

- MG kill → correct Gunner/Solo.
- Cannon kill → correct Gunner/Solo.
- Dash kill → correct Driver/Solo.
- Barrel kill → original trigger player.
- Chain barrel → original attribution.
- Delayed projectile after station disconnect → captured owner.
- Environment kill → no player XP.
- Final blow wins.
- Assist does not receive kill XP.

## 43.4 Personal XP

- only killer’s XP changes;
- owner-locked shard cannot be stolen;
- split tank collects Driver shard for Driver;
- split tank collects Gunner shard for Gunner;
- separate levels progress independently;
- simultaneous kills by different tanks stay isolated;
- reconnect restores XP/level.

## 43.5 Personal upgrades

- only local player receives cards;
- selecting modifies correct tank/scope;
- teammate build unchanged;
- two occupants can select simultaneously;
- two tanks can select simultaneously;
- simulation continues;
- controls continue;
- timeout auto-picks;
- queued levels serialize;
- reconnect restores active offer.

## 43.6 Reward Guard

- starts server-side;
- correct tank protected;
- other tanks not protected;
- no stacking;
- no extension;
- cooldown/rearm enforced;
- ends on expiry;
- optionally ends on selection;
- blocked hit causes no integrity loss;
- global match continues.

## 43.7 Relic claim

- closest eligible tank claims;
- tie resolves by tank ID;
- second tank cannot claim;
- relic applies only to claiming tank;
- same non-stackable relic may exist on two tanks;
- one tank cannot reroll its own non-stackable;
- stackable increments only owner tank;
- split occupants see same reveal;
- no global pause;
- no acknowledgement gate;
- disabled-after-claim does not transfer reward.

## 43.8 Multi-tank combat

- enemies maintain stable targets;
- disabled target retargets;
- ranged projectile hits selected tank;
- melee reservations isolated per tank;
- spawn safety checks all tanks;
- allied collision stable;
- friendly fire off;
- self-splash correct;
- all tanks disabled causes defeat.

## 43.9 Network

- per-client horde relevance correct;
- shared snapshot tank states consistent;
- local ack belongs to correct tank/player;
- remote tanks interpolate;
- Driver relay reaches only matching split Gunner;
- reconnect restores assignment;
- no cross-tank action suppression.

## 43.10 Single Player compatibility

- one solo tank works offline;
- personal XP works;
- tank relics work;
- live reward overlay works;
- no network dependency.

## 43.11 Classic split compatibility

- one split tank works;
- Driver/Gunner cameras remain independent;
- personal XP is correctly separated;
- shared tank relics affect both roles;
- no pause on rewards.

---

# 44. Performance qualification

## 44.1 Server

Measure:

- fleet step;
- per-tank kinematics;
- enemy target selection;
- projectile count;
- collision;
- horde planning;
- per-client snapshot serialization;
- server step p50/p95/p99.

## 44.2 Client

For four clients:

- local prediction cost;
- three remote tank rigs;
- projectiles/VFX;
- world audio;
- horde rendering;
- reward overlays;
- frame p50/p95;
- memory.

## 44.3 Network

Measure per client:

- shared snapshot bytes;
- private horde block;
- tank state bytes;
- projectile bytes;
- progression private block;
- outbound buffering;
- encode/decode time.

## 44.4 Required soak scenarios

- four solo tanks;
- two split tanks;
- mixed three-player composition;
- multiple simultaneous level-up overlays;
- simultaneous chest claims;
- boss with split fleet positions;
- reconnect during reward selection;
- rematch.

---

# 45. Major risks and mitigations

## Risk: driver progression starvation

Mitigation:

- retain exclusive kill XP;
- measure role level rates;
- add separate Driver skill XP sources or role curves;
- do not share Gunner kill XP.

## Risk: reward invulnerability exploit

Mitigation:

- short fixed Reward Guard;
- server authority;
- no stacking/extension;
- rearm window;
- auto-pick;
- no duration tied to dismiss.

## Risk: reward overlay makes combat unreadable

Mitigation:

- side-docked design;
- no full scrim;
- direct number keys;
- short animations;
- reduced-motion support;
- center view protected.

## Risk: one tank receives all horde pressure

Mitigation:

- per-tank pressure telemetry;
- multi-source navigation;
- target hysteresis;
- pressure-aware spawn selection.

## Risk: per-client snapshot cost

Mitigation:

- shared base snapshot;
- cache by controlled tank;
- per-tank horde blocks;
- four-client benchmark;
- preserve sector aggregation.

## Risk: stat cross-talk

Mitigation:

- per-tank resolver;
- stable source IDs;
- scope metadata;
- tests proving isolation.

## Risk: relic effects remain accidentally global

Mitigation:

- explicit RelicEffectScope;
- full relic audit;
- no generic global projector.

## Risk: AI-assisted one-shot rewrite destabilizes project

Mitigation:

- milestone branches;
- compatibility gates;
- implementation report per milestone;
- no phase accepted without tests and browser evidence.

---

# 46. AI-assisted implementation governance

DeepSeek and Codex should not be asked to implement this entire document in one pass.

For every milestone:

1. Audit current branch and record SHA.
2. Identify singleton assumptions in the milestone’s scope.
3. Write/update focused tests before or alongside implementation.
4. Keep the build runnable.
5. Preserve compatibility layout.
6. Produce an implementation report.
7. Run browser qualification.
8. Merge only after evidence.
9. Delete completed temporary branches.

Rules for AI-authored code:

- no silent fallback to `tanks[0]` outside explicit compatibility code;
- no client-authoritative rewards or damage;
- no hardcoded two-player branch in generic systems;
- no hardcoded four-tank arrays;
- no duplicate progression engines per mode;
- no generated-content hand edits;
- no broad golden updates hiding regressions;
- no temporary compatibility aliases left undocumented;
- no protocol change without explicit version bump and tests.

---

# 47. Definition of done for the full transition

## Fleet

- [ ] One to four players supported.
- [ ] One to four tanks supported.
- [ ] Every tank supports solo or split control.
- [ ] All valid mixed compositions work.
- [ ] Fleet layout selected in lobby.
- [ ] Generic stations replace global Driver/Gunner ownership.

## Tanks

- [ ] Multiple archetypes selectable.
- [ ] Solo player chooses solo tank.
- [ ] Driver chooses split tank.
- [ ] Every tank has independent rules, loadout, integrity, and state.
- [ ] Remote tanks render and sound correctly.
- [ ] Allied collision works without damage.
- [ ] Fleet defeat occurs only when all tanks are disabled.

## Combat/network

- [ ] Inputs/actions are validated by player assignment and tank ID.
- [ ] Each client predicts only its tank.
- [ ] Split Gunner prediction remains responsive.
- [ ] Enemies target multiple tanks stably.
- [ ] Horde pressure distributes across the fleet.
- [ ] Per-client relevance/replication works.
- [ ] Four-client soak passes.

## Personal progression

- [ ] Kill attribution identifies the correct player.
- [ ] Kill XP goes only to that player.
- [ ] XP cannot be stolen.
- [ ] Every player has independent level/XP.
- [ ] Every player receives independent upgrade offers.
- [ ] Upgrades affect only the correct scope/tank.
- [ ] Driver/Gunner/Solo progression rates are measured and tunable.

## Live rewards

- [ ] Upgrade selection never pauses the match.
- [ ] Pointer lock remains active.
- [ ] `1/2/3` selects cards.
- [ ] Gameplay controls continue.
- [ ] Offers auto-pick on deadline.
- [ ] Multiple players may select simultaneously.
- [ ] Reward Guard is short, server-authoritative, and non-stackable.
- [ ] No indefinite selection invulnerability exists.

## Tank relics

- [ ] Chest claims are atomic by tank.
- [ ] Relic applies only to claimant tank.
- [ ] Split occupants share tank relic benefits.
- [ ] Non-stackable filtering is per tank.
- [ ] Same unique relic may exist on different tanks.
- [ ] Relic reveal does not pause.
- [ ] Relic application does not wait for acknowledgement.
- [ ] Every relic has explicit fleet/tank scope.

## Compatibility/documentation

- [ ] Single Player is one solo-tank fleet.
- [ ] Classic Multiplayer is one split-tank fleet.
- [ ] Legacy designs/prompts live under `docs/legacy/`.
- [ ] Expansion docs live under `docs/multiplayer-expansion/`.
- [ ] `docs/README.md` identifies the authoritative design.
- [ ] No legacy singleton assumption remains in fleet-critical code.

---

# 48. Final product invariant

> RecoilCrewEX is one shared horde-survival battlefield in which one to four players build a fleet of one to four independently simulated tanks. Players may control a tank alone or split its Driver and Gunner responsibilities. Kill XP and level-up upgrades belong to individual players; relics belong to individual tanks. Rewards never stop the shared battle. Every tank and player can develop a distinct build while remaining part of the same coordinated run.
