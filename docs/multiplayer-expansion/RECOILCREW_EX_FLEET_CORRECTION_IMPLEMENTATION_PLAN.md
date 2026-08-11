# RecoilCrewEX — Fleet Correction Implementation Plan
## Dependency-Ordered Repair of the Long-Horizon Fleet Branch

**Baseline:** `codex/ex-fleet-expansion-long-horizon`  
**Correction branch:** `codex/ex-fleet-correction-long-horizon`  
**Execution model:** sequential correction phases, one local commit per phase  
**Do not merge or push automatically.**

---

# 0. Why this must be phased

The defects are coupled.

For example:

```text
tank-owned progression
depends on
real per-tank resolvers
depends on
correct TankId weapon/damage authority
depends on
removing primary-tank fallbacks
```

Likewise:

```text
Friendly Shield on allied cannon damage
depends on
tank-local relic runtime
and
correct friendly cannon target resolution
```

Implementing visible XP colors before authoritative TankId ownership is stable would only hide deeper errors.

Use the phase order below.

---

# C0 — Correct authority and establish recovery state

## Goal

Record that the previous expansion is not merge-ready and establish the binding correction documents.

## Work

1. Verify repository is `mwl313/RecoilCrewEX`.
2. Verify current base is the long-horizon branch.
3. Create:
   ```text
   codex/ex-fleet-correction-long-horizon
   ```
4. Add:
   - this design;
   - this plan;
   - the full audit;
   - Codex correction prompt.
5. Update:
   ```text
   docs/multiplayer-expansion/FLEET_EXPANSION_IMPLEMENTATION_STATE.md
   ```
   from `COMPLETE` to `CORRECTION REQUIRED`.
6. Document exact starting SHA.
7. Make no gameplay change in C0.

## Exit

- clean correction branch;
- authority hierarchy recorded;
- state names C1 as next;
- local commit.

---

# C1 — Remove dangerous identity fallbacks and scope protocol authority

## Goal

Make invalid or missing TankIds fail safely instead of mutating Tank A.

## Primary files

```text
src/shared/fleet/combat.ts
src/shared/sim/systems/systemContext.ts
src/shared/sim/matchRuntime.ts
src/shared/net/protocol.ts
src/server/room.ts
src/client/net.ts
src/client/app/predictionController.ts
src/client/predictor.ts
```

## Work

- Replace fleet-critical `tanks[0]` fallbacks with:
  - required TankId;
  - nullable lookup;
  - explicit legacy adapter only where unavoidable.
- Make event TankId explicit.
- Move pending action sequence to tank/station context.
- Add TankId/PlayerId to op log entries.
- Add local acknowledgement block per authenticated client.
- Make impulse `tankId` mandatory.
- Filter received impulses before local prediction.
- Authorize station `solo` for Gunner actions.
- Fix reconnect/timeout loops for players 3–4.
- Add development assertions for invalid TankId.

## Tests

- invalid TankId never mutates Tank A;
- local ack cannot acknowledge another tank;
- remote impulse does not alter local predictor;
- Solo discrete MG/cannon works;
- 4-player timeout/reconnect iteration.

## Exit

No fleet-critical primary fallback remains in input, events, operations, or damage targeting.

---

# C2 — Implement true per-tank rules and explicit weapon context

## Goal

Make every tank’s movement, weapons, modifiers, recoil, and projectile ownership independent.

## Primary files

```text
src/shared/fleet/tankRules.ts
src/shared/fleet/tankRuntime.ts
src/shared/fleet/fleetSystem.ts
src/shared/weapons/weaponSystem.ts
src/shared/weapons/weaponBehaviors.ts
src/shared/effects/recoilEffect.ts
src/shared/projectiles/projectileSystem.ts
src/shared/damage/damageSystem.ts
src/shared/rules/matchRules.ts
```

## Work

- Build a real `StatResolver` per TankRuntime.
- Compose base tank/weapon values plus archetype/loadout.
- Add tank-local modifier APIs.
- Add `WeaponFireContext`.
- Remove generic weapon reads of primary state.
- Correct:
  - muzzle;
  - ray;
  - shell;
  - flash;
  - cooldown;
  - charge;
  - recoil;
  - action sequence;
  - attribution.
- Pass target TankId for wall crash.
- Fix owner self-splash to use shell owner tank.
- Fix tower projectile keep/lifetime regression.

## Tests

- Tank B MG/cannon begins at Tank B;
- Tank B recoil only;
- shell owner Tank B;
- Tank A unaffected;
- separate resolver modifier does not leak;
- tower projectile remains until impact/life.

## Exit

Two Solo tanks can independently move and fire authoritatively.

---

# C3 — Migrate progression authority from players to tanks

## Goal

Move XP, level, queue, active transaction, and build to `TankEntityState`.

## Primary files

```text
src/shared/fleet/state.ts
src/shared/progression/progressionTypes.ts
src/shared/progression/progressionSystem.ts
src/shared/progression/teamExperienceSystem.ts
src/shared/progression/upgradeSelectionController.ts
src/shared/progression/upgradeEffectApplier.ts
src/shared/fleet/attribution.ts
src/shared/damage/damageTypes.ts
src/shared/damage/damageSystem.ts
src/shared/types.ts
src/server/room.ts
src/client/presentation/hudViewModel.ts
src/client/app/hudController.ts
src/client/app/gameClient.ts
```

## Work

- Add `TankProgressionState`.
- Remove authoritative `PlayerProgressionState`.
- Add:
  ```text
  addTankXp(tankId, ...)
  ```
- Route kill XP using `sourceTankId`.
- Retain `sourcePlayerId` for stats.
- Implement one Tank level transaction.
- Solo:
  - one combined offer.
- Split:
  - Driver role offer;
  - Gunner role offer;
  - both effects enter one Tank build.
- Move summaries/status/HUD to local assigned tank.
- Reconnect restores tank progression by assignment.
- Remove client-supplied authoritative owner IDs from selection message.

## Tests

- Split Driver/Gunner kills feed same XP;
- identical shared build;
- Tank B isolated;
- paired role transaction resolves once;
- disconnected station auto-picks;
- player stats still record killer.

## Exit

No authoritative XP/level/build remains on player state.

---

# C4 — Implement tank identity colors and XP shard ownership lifecycle

## Goal

Give every tank a stable identity and make XP ownership visible and temporary.

## Primary files

```text
src/shared/fleet/state.ts
src/shared/fleet/ownership.ts
src/shared/fleet/lobby.ts
src/shared/fleet/tankIdentity.ts (new)
src/shared/types.ts
src/shared/pickups/xpShardSystem.ts
src/shared/content/schemas/progression.ts
content/xp-pickup-definitions/default.json
src/shared/net/protocol.ts
src/client/pickups/xpShardRenderer.ts
src/client/tactical/miniMapRenderer.ts
src/client/lobby/lobbyView.ts
src/client/ui/*
```

## Work

- Add stable `identityColorId` to lobby tank slot/match tank.
- Assign unique server colors.
- Add shard:
  - `sourceTankId`;
  - `ownerTankId`;
  - `ownershipExpiresAt`;
  - `neutralizedAt`.
- Add content timing:
  - 8s lock;
  - 0.4s color fade.
- Implement locked magnet/collection.
- Implement authoritative neutralization.
- Implement nearest neutral collector.
- Use collector tank resolver for magnet.
- Prevent cross-owner aggregation.
- Render per-instance colors.
- Update minimap/lobby/HUD identities.

## Tests

- TankId 0 lock;
- owner-only collection;
- timer;
- color lerp;
- neutral collection;
- magnet isolation;
- reconnect;
- per-instance renderer colors.

## Exit

Locked shards visibly and mechanically belong to a tank, then become neutral.

---

# C5 — Add the multiplayer overhead triangular marker

## Goal

Make every multiplayer tank identifiable in the 3D world using the same identity color as its XP shards.

## Primary files

```text
src/client/presentation/tankIdentityMarker.ts (new)
src/client/presentation/tankIdentityMarkerRegistry.ts (new)
src/client/app/gameClient.ts
src/client/app/renderWorld.ts
src/client/assets/*
src/shared/fleet/tankIdentity.ts
```

## Work

- Create reusable triangle texture/material per identity color.
- Create one marker sprite per TankId.
- Position above local predicted and remote interpolated rigs.
- Resolve marker height from rig/archetype bounds.
- Use same exact palette as XP renderer.
- Add local/remote sizing and distance fade.
- Reduce disabled opacity.
- Show only in multiplayer with more than one tank.
- Clean lifecycle on rematch, reconnect, tank removal, rig swap.

## Tests

- marker count equals active tanks;
- correct color per tank;
- same color as locked shard;
- follows local/remote pose;
- no leaks;
- no Single Player marker.

## Exit

Every multiplayer tank has a stable downward identity triangle above it.

---

# C6 — Complete tank-local relic projection and triggers

## Goal

Make tank relic inventory affect only its tank.

## Primary files

```text
src/shared/progression/relicInventory.ts
src/shared/progression/relicStatProjector.ts
src/shared/progression/relicEffectRegistry.ts
src/shared/progression/progressionSystem.ts
src/shared/fleet/tankRuntime.ts
src/shared/items/capabilitySystem.ts
src/shared/damage/damageSystem.ts
content/relics/*
content/relic-effect-templates/*
```

## Work

- Instantiate one relic runtime/projector per tank.
- Project into that tank’s resolver.
- Scope trigger state/capabilities per tank.
- Pass explicit source/target TankId for all effects.
- Audit every relic:
  - source tank;
  - target tank;
  - once-per-tank state;
  - fleet-wide exceptions, if any.
- Preserve per-tank non-stackable eligibility.
- Update Friendly Shield to self + friendly cannon blast damage.

## Tests

- Tank A relic never modifies B;
- non-stackable remains eligible for B;
- revive/repair/cooldown/twin shell target correct tank;
- Friendly Shield target semantics.

## Exit

Relic state and effects are truly tank-local.

---

# C7 — Implement allied cannon impact, damage, and knockback

## Goal

Enable cannon-only friendly fire and cooperative cannon launches.

## Primary files

```text
src/shared/projectiles/projectileCollision.ts
src/shared/projectiles/projectileSystem.ts
src/shared/combat/tankHurtVolume.ts
src/shared/damage/damageTypes.ts
src/shared/damage/damageSystem.ts
src/shared/effects/radialImpulseEffect.ts
src/shared/effects/tankImpulseSystem.ts
src/shared/fleet/tankRuntime.ts
content/relics/friendly_shield.json
```

## Work

- Add allied tank hurt-volume sweep to cannon shells.
- Add owner launch grace.
- Add `friendlyCannon`.
- Centralize equivalent self-splash damage.
- Apply 0.5 coefficient to allied target.
- Resolve target Friendly Shield.
- Add allied radial tank impulse.
- Exclude owner from explosion impulse to avoid double rocket jump.
- Preserve MG/Dash/no-contact friendly damage policy.
- Add correct events/VFX/audio.

## Tests

- direct ally impact;
- half damage;
- target shield;
- shooter shield no effect;
- two stacks zero damage;
- full knockback despite zero damage;
- multiple allies;
- no MG friendly damage.

## Exit

Cannon blasts can deliberately launch allies with bounded friendly damage.

---

# C8 — Harden allied tank collision and fleet lifecycle

## Goal

Make multi-tank physical interaction stable under normal driving, Dash, and cannon impulses.

## Primary files

```text
src/shared/fleet/fleetSystem.ts
src/shared/fleet/tankRuntime.ts
src/shared/sim/tankKinematics.ts
src/shared/sim/arenaBounds.ts
src/shared/sim/arenaWorld.ts
src/shared/content/schemas/tank.ts
src/shared/fleet/archetypes.ts
```

## Work

- per-tank footprint/mass/resistance;
- exact-overlap fallback;
- correct closing velocity;
- iterative solver;
- world/bounds re-resolution;
- high-speed substeps/sweep;
- no contact damage;
- complete disabled/repair/fleet defeat state.

## Tests

- collision matrix from design;
- four-tank pile;
- Dash and cannon launch;
- wall-adjacent;
- all disabled defeat;
- one disabled repair.

## Exit

No persistent overlap, jitter, wrong damage, or wall penetration.

---

# C9 — Repair live reward flow, horde relevance, and archetype completeness

## Goal

Remove remaining global/singleton assumptions around rewards, horde relevance, and selected vehicles.

## Work

### Rewards
- layer gameplay and reward hotkeys;
- correct private/tank offer selection;
- no global relic pause;
- server derives owner.

### Horde
- per-client relevance for every layout;
- materialization considers full fleet;
- pressure distribution remains fair.

### Archetypes
- bind real tank definition/loadout/rig/footprint/mass;
- validate server selections;
- preload correct assets.

### Misc
- remove obsolete compatibility adapters;
- repair event attribution and remote VFX/audio.

## Exit

Arbitrary fleet layouts use complete systems rather than development presets.

---

# C10 — Full qualification and release audit

## Goal

Prove correction completeness.

## Automated gates

```text
npx tsc --noEmit
npm run build
npm test
npm run test:netcode
npm run test:progression
npm run test:horde
npm run test:lobby
```

Run focused new fleet suites and all relevant Playwright configurations.

## Browser matrix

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

## Audit searches

Classify every remaining occurrence of:

```text
state.tank
state.turret
fleet.tanks[0]
PlayerProgressionState
addPlayerXp
ctx.ownership.tankId
pendingActionSeq
```

No fleet-critical hidden primary fallback may remain.

## Reports

Create:

```text
docs/multiplayer-expansion/
RECOILCREW_EX_FLEET_CORRECTION_IMPLEMENTATION_REPORT.md
```

Include:
- phase commits;
- protocol version;
- migrated adapters;
- test evidence;
- browser evidence;
- performance;
- known limitations.

## Exit

Branch remains local/unmerged/unpushed and ready for user review.
