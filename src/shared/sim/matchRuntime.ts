import { ARENA, groundHeightAt, nearestSpawn, obstacleAt, resolveCircle } from '../arena';
import type { GameConfig } from '../config';
import { createStaticArenaWorld, type ArenaWorld } from './arenaWorld';
import { angleDiff, angleLerp, clamp, dist, dist2, lerp, pointInBox, wrapAngle } from '../math';
import { stepTankKinematics, type TankKinematicState } from './tankKinematics';
import type { ContentPack } from '../content/contentPack';
import { GameplayEventBus } from '../core/gameplayEventBus';
import type { DamageSource, EntityKilledEvent } from '../damage/damageTypes';
import { MatchRules } from '../rules/matchRules';
import { createLegacyDemoModeDefinition } from '../rules/legacyDemoRules';
import {
  DemoScoreAttackModeDefinition,
  DemoScoreAttackModeRuntime,
} from '../modes/demoScoreAttack';
import { createSystemContext, type SystemContext } from './systems/systemContext';
import { hash32 } from '../mapgen/seed';
import { selectMonsterRun, type SelectedMonsterRun } from '../monsters/monsterRunSelection';
import { resolveSelectedSlots } from '../monsters/monsterStage';
import { resolveHordeDirector, type ResolvedHordeDirector } from '../horde/hordeDirector';
import { normalizedEnemyClass } from '../enemies/enemyClassification';
import { isMonster } from '../enemies/monsterCompat';
import type { GunnerActionType } from '../net/protocol';
import { createNetcodeOpState, recordOp } from './opLog';
import type { TankImpulseWire } from '../effects/tankImpulseSystem';
import type { StageEvent } from '../stage/stageTypes';
import type {
  BarrelState,
  DriverInput,
  EnemyState,
  EnemyType,
  GunnerInput,
  MatchConfig,
  MatchResults,
  MatchState,
  ModifierId,
  PickupState,
  Role,
  ScrapKind,
  ShellState,
  SimEvent,
  TruckState,
  TurretState,
} from '../types';
import type {
  MatchOwnership,
  PlayerAssignment,
  PlayerId,
  TankId,
} from '../fleet/ownership';
import {
  createMatchOwnership,
  defaultAssignments,
  FLEET_DEFAULT_TANK_ID,
  ownershipForTank,
} from '../fleet/ownership';
import type { FleetMatchState } from '../fleet/state';
import { createPlayerProgression, createRewardGuardState, createTankProgression, createTankRelicState } from '../fleet/state';
import { identityColorForTank } from '../fleet/tankIdentity';
import { FleetSystem } from '../fleet/fleetSystem';
import { defaultArchetypeId } from '../fleet/archetypes';

function makeBarrels(world: ArenaWorld): BarrelState[] {
  return world.barrels.map((b) => ({ id: b.id, x: b.x, z: b.z, exploded: false, fuseT: 0, flash: 0, hp: 0 }));
}

function initialTank(
  rules: MatchRules,
  world: ArenaWorld,
  tankId: TankId,
  spawnIndex: number,
): MatchState['tank'] {
  const spawn =
    world.spawnPoints[spawnIndex % Math.max(1, world.spawnPoints.length)] ??
    world.spawnPoints[0];
  return {
    tankId,
    x: spawn.x,
    y: world.groundHeightAt(spawn.x, spawn.z),
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    yawVel: 0,
    pitch: 0,
    roll: 0,
    integrity: rules.config.tank.maxIntegrity,
    dashCooldown: 0,
    dashPresentationT: 0,
    dashDamageT: 0,
    dashState: 'inactive',
    dashStateT: 0,
    dashDirectionX: 0,
    dashDirectionZ: 1,
    dashPeakSpeed: 0,
    dashSpeed: 0,
    dashSteeringMultiplier: 1,
    shieldedT: rules.config.tank.shieldTime,
    deadT: 0,
    grounded: true,
    airJumpsRemaining: 0,
    airJumpCapacity: 0,
    airDashReuseRemaining: 0,
    airDashReuseCapacity: 0,
    drift: false,
    landingGripT: 0,
  };
}

function initialState(
  matchId: string,
  rules: MatchRules,
  world: ArenaWorld,
  tankId: TankId,
  assignments: PlayerAssignment[],
  archetypeIds?: Map<TankId, string>,
): MatchState {
  const tankIds = [...new Set(assignments.map((a) => a.tankId))];
  if (tankIds.length === 0) tankIds.push(tankId);
  const tanks = tankIds.map((id, index) => {
    const body = initialTank(rules, world, id, index);
    const turret: TurretState = {
      yaw: Math.PI / 2,
      pitch: 0.05,
      cannonHeld: false,
      cannonHoldT: 0,
      cannonChargeRatio: 0,
      cannonChargeFull: false,
      cannonCooldown: 0,
      cannonFlash: 0,
      mgCooldown: 0,
      mgFiring: false,
    };
    return {
      id,
      identityColorId: identityColorForTank(id).id,
      archetypeId: archetypeIds?.get(id) ?? rules.mode?.tank ?? defaultArchetypeId(),
      controlMode: (
        assignments
          .filter((a) => a.tankId === id)
          .every((a) => a.station === 'solo')
          ? 'solo'
          : 'split'
      ) as 'solo' | 'split',
      body,
      turret,
      progression: createTankProgression(id),
      disabled: false,
      repairRemaining: 0,
      relics: createTankRelicState(),
      rewardGuard: createRewardGuardState(),
    };
  });
  const tank = tanks[0].body;
  const turret = tanks[0].turret;
  const teamProgression = {
    level: 1,
    currentXp: 0,
    xpForNextLevel: 20,
    totalXpCollected: 0,
    pendingLevelUps: 0,
    levelUpOffersCompleted: 0,
    levelUpgradeSummary: [],
    treasureChestsOpened: 0,
    relicAcquisitionSequence: 0,
    relicStacks: {},
    relicAcquisitionOrder: [],
    activeSelection: null,
    lastRelicResult: null,
    pendingRelicResults: [],
  };
  const fleet: FleetMatchState = {
    tanks,
    players: assignments.map((a) => ({
      playerId: a.playerId,
      connected: true,
      assignment: { ...a },
      progression: createPlayerProgression(a.playerId),
    })),
    assignments: assignments.map((a) => ({ ...a })),
  };
  return {
    matchId,
    time: 0,
    duration: rules.duration,
    phase: 'running',
    // M02 compatibility projections: identical object references in local and
    // server runtimes; value-identical after snapshot hydration.
    tank,
    turret,
    fleet,
    combo: { multiplier: 1, points: 0, lastDriverT: -99, lastGunnerT: -99, lastAnyT: -99, best: 1 },
    build: { capabilities: [...(rules.mode?.defaultCapabilities ?? [])] },
    matchFlow: 'playing',
    teamProgression,
    chests: [],
    xpShards: [],
    stats: {
      score: 0,
      chargedCannonShots: 0,
      fullChargeShots: 0,
      kills: 0,
      scrapCollected: 0,
      links: 0,
      dashKills: 0,
      dodgeCount: 0,
      wipeouts: 0,
      bestCombo: 1,
      anyContribution: false,
    },
    enemies: [],
    pickups: [],
    shells: [],
    barrels: makeBarrels(world),
    truck: { active: false, x: 0, y: 0, z: 0, yaw: 0, hp: rules.config.enemies.truckHp, waypoint: 0, escaped: false, sirenT: 0 },
    respawnT: 0,
    countdown: 0,
    modifier: rules.modifier,
    nextEnemyId: 1,
    nextPickupId: 1,
    nextShellId: 1,
    nextXpShardId: 1,
    nextChestId: 1,
  };
}

export class MatchRuntime {
  state: MatchState;
  readonly rules: MatchRules;
  /** Authoritative player→station→tank assignments (M01 identity). */
  readonly assignments: PlayerAssignment[];
  /** Per-match authoritative ownership of the simulated tank. */
  readonly ownership: MatchOwnership;
  events: SimEvent[] = [];
  results: MatchResults | null = null;
  readonly systems: SystemContext;
  readonly mode: DemoScoreAttackModeRuntime;
  readonly eventBus: GameplayEventBus;
  /** Match-scoped fleet owner (M03): one TankRuntime per fleet entity. */
  readonly fleetSystem: FleetSystem;
  readonly world: ArenaWorld;
  /** Unified netcode op/ack state (driver seq, gunner seq, impulses). */
  readonly opState = createNetcodeOpState();
  private readonly impulseEvents: TankImpulseWire[] = [];
  private readonly productionMonster: boolean;
  private readonly activeBossEnemyId: string | undefined;
  /** Authoritative simulation tick (increments per step). */
  simTick = 0;
  private modeDefinition: DemoScoreAttackModeDefinition | null = null;

  /** Legacy projections of the resolved match rules (frozen, per-match). */
  get cfg(): GameConfig {
    return this.rules.config;
  }

  get mcfg(): MatchConfig {
    return this.rules.matchConfig;
  }


  constructor(
    matchId: string,
    modifier: ModifierId = 'none',
    rules?: MatchRules,
    definition?: DemoScoreAttackModeDefinition,
    world?: ArenaWorld,
    hordeDirector?: ResolvedHordeDirector | null,
    assignments?: PlayerAssignment[],
    archetypeIds?: Map<TankId, string>,
  ) {
    this.rules = rules ?? MatchRules.fromLegacyConfig(modifier);
    this.world = world ?? createStaticArenaWorld();
    const sessionKind =
      this.rules.sessionPolicy.kind === 'singlePlayer' ? 'singlePlayer' : 'multiplayer';
    this.assignments =
      assignments && assignments.length > 0
        ? assignments
        : defaultAssignments(sessionKind, []);
    this.ownership = createMatchOwnership(
      this.assignments[0]?.tankId ?? FLEET_DEFAULT_TANK_ID,
    );
    for (const a of this.assignments) {
      const record = ownershipForTank(this.ownership, a.tankId);
      if (a.station === 'driver') {
        record.driverPlayerId = a.playerId;
        if (a.tankId === this.ownership.tankId) this.ownership.driverPlayerId = a.playerId;
      } else if (a.station === 'gunner') {
        record.gunnerPlayerId = a.playerId;
        if (a.tankId === this.ownership.tankId) this.ownership.gunnerPlayerId = a.playerId;
      }
    }
    this.state = initialState(
      matchId,
      this.rules,
      this.world,
      this.ownership.tankId,
      this.assignments,
      archetypeIds,
    );
    this.eventBus = new GameplayEventBus();
    const monsterRun = this.resolveMonsterRun(matchId);
    const monsterSlots = monsterRun
      ? resolveSelectedSlots(this.rules.enemyGameplayRosters.get(this.rules.hordeDirector!.gameplayRosterId!)!, monsterRun)
      : null;
    this.productionMonster = monsterRun !== null;
    this.activeBossEnemyId = monsterRun?.boss.enemyId;
    this.systems = createSystemContext(
      this.state,
      this.rules,
      this.events,
      this.eventBus,
      this.world,
      this.opState,
      this.impulseEvents,
      this.simTick,
      hordeDirector ?? null,
      this.rules.sessionPolicy.kind === 'singlePlayer' ? 'singlePlayer' : 'multiplayer',
      monsterSlots,
      monsterRun,
      this.ownership,
    );
    this.modeDefinition = definition ?? null;
    this.mode = new DemoScoreAttackModeRuntime(this.modeDefinition ?? this.legacyModeDefinition(), this.systems);
    this.fleetSystem = new FleetSystem(this.systems, this.state.fleet.tanks, {
      onTankDestroyed: () => {
        if (this.fleetSystem.livingTanks().length === 0) {
          this.endProductionMatch('tankDestroyed');
        }
      },
    });
    this.systems.fleetSystem = this.fleetSystem;
    this.systems.startRewardGuard = (tankId, source) => this.startRewardGuard(tankId, source);
    this.systems.clearRewardGuard = (tankId) => {
      const entity = this.getFleetTank(tankId);
      if (entity) {
        entity.rewardGuard.active = false;
        entity.rewardGuard.source = null;
      }
    };
    this.eventBus.subscribe('entity.killed', (payload) => this.onEntityKilled(payload as EntityKilledEvent));
    // Starter enemies come from the spawn director definition (content).
    for (const spawn of this.rules.spawnDirector.initialSpawns) {
      const def = this.rules.enemies.get(spawn.type);
      if (def) this.systems.enemies.spawnEnemyDef(def, spawn.x, spawn.z);
    }
    // Core Loop 06: the stage director tracks progression in every match
    // (telemetry); enforcement is enabled once a mode enables it through
    // the horde director, so the legacy Demo round stays byte-identical.
    this.systems.stage.start();
  }

  /**
   * Production: build the deterministic selected-slot plan for the mode's
   * gameplay roster (if any). Demo modes have no roster and stay null.
   */
  private resolveMonsterRun(matchId: string): SelectedMonsterRun | null {
    const rosterId = this.rules.hordeDirector?.gameplayRosterId;
    if (!rosterId) return null;
    const roster = this.rules.enemyGameplayRosters.get(rosterId);
    if (!roster) throw new Error(`gameplay roster '${rosterId}' missing from match rules`);
    return selectMonsterRun(roster, hash32('monster-run', matchId));
  }

  /** Production results: boss death victory or tank destruction defeat. */
  private endProductionMatch(reason: 'bossDefeated' | 'tankDestroyed'): void {
    const s = this.state;
    if (s.phase === 'results') return;
    s.phase = 'results';
    s.matchFlow = reason === 'bossDefeated' ? 'clear' : 'gameOver';
    this.results = this.results ?? this.mode.computeResults();
    this.eventBus.drain();
  }

  /** Authoritative path: rules resolved from the validated content pack. */
  static fromContentPack(
    pack: ContentPack,
    matchId: string,
    modifier: ModifierId = 'none',
    modeId?: string,
    assignments?: PlayerAssignment[],
    archetypeIds?: Map<TankId, string>,
  ): MatchRuntime {
    const selectedModeId = modeId ?? pack.modeId;
    const definition = new DemoScoreAttackModeDefinition(pack.getMode(selectedModeId), pack);
    const rules = MatchRules.fromContentPack(pack, modifier, selectedModeId);
    const hordeDirector = rules.hordeDirector ? resolveHordeDirector(pack, rules.hordeDirector) : null;
    return new MatchRuntime(
      matchId,
      modifier,
      rules,
      definition,
      undefined,
      hordeDirector,
      assignments,
      archetypeIds,
    );
  }

  /** Phase 3: authoritative match on a specific arena world. */
  static fromContentPackWithWorld(
    pack: ContentPack,
    matchId: string,
    world: ArenaWorld,
    modifier: ModifierId = 'none',
    modeId?: string,
    assignments?: PlayerAssignment[],
    archetypeIds?: Map<TankId, string>,
  ): MatchRuntime {
    const selectedModeId = modeId ?? pack.modeId;
    const definition = new DemoScoreAttackModeDefinition(pack.getMode(selectedModeId), pack);
    const rules = MatchRules.fromContentPack(pack, modifier, selectedModeId);
    const hordeDirector = rules.hordeDirector ? resolveHordeDirector(pack, rules.hordeDirector) : null;
    return new MatchRuntime(
      matchId,
      modifier,
      rules,
      definition,
      world,
      hordeDirector,
      assignments,
      archetypeIds,
    );
  }

  /** Client-safe path: rules resolved from legacy constants (same values). */
  static fromLegacy(matchId: string, modifier: ModifierId = 'none'): MatchRuntime {
    return new MatchRuntime(matchId, modifier, MatchRules.fromLegacyConfig(modifier));
  }

  private legacyModeDefinition(): DemoScoreAttackModeDefinition {
    if (!this.modeDefinition) {
      this.modeDefinition = new DemoScoreAttackModeDefinition(createLegacyDemoModeDefinition());
    }
    return this.modeDefinition;
  }

  takeEvents(): SimEvent[] {
    if (this.events.length === 0) return [];
    const out = [...this.events];
    this.events.length = 0;
    return out;
  }

  /** Drain typed tank impulse wire events (broadcast by the room). */
  takeImpulseEvents(): TankImpulseWire[] {
    if (this.impulseEvents.length === 0) return [];
    const out = [...this.impulseEvents];
    this.impulseEvents.length = 0;
    return out;
  }

  setDriverInput(
    input: DriverInput,
    seq?: number,
    owner?: { playerId?: PlayerId },
    tankId?: TankId,
  ) {
    if (
      this.systems.progression.isEnabled &&
      this.state.matchFlow !== 'playing' &&
      this.state.matchFlow !== 'upgradeSelection'
    ) {
      return;
    }
    const target = tankId !== undefined
      ? this.fleetSystem.getTank(tankId)
      : this.fleetSystem.primary();
    if (!target) return;
    if (owner?.playerId !== undefined) {
      const record = ownershipForTank(this.ownership, target.tankId);
      record.driverPlayerId = owner.playerId;
      if (target.tankId === this.ownership.tankId) {
        this.ownership.driverPlayerId = owner.playerId;
      }
    }
    target.setDriverInput(input, seq);
  }

  setGunnerInput(
    input: GunnerInput,
    seq?: number,
    owner?: { playerId?: PlayerId },
    tankId?: TankId,
  ) {
    if (
      this.systems.progression.isEnabled &&
      this.state.matchFlow !== 'playing' &&
      this.state.matchFlow !== 'upgradeSelection'
    ) {
      return;
    }
    const target = tankId !== undefined
      ? this.fleetSystem.getTank(tankId)
      : this.fleetSystem.primary();
    if (!target) return;
    if (owner?.playerId !== undefined) {
      const record = ownershipForTank(this.ownership, target.tankId);
      record.gunnerPlayerId = owner.playerId;
      if (target.tankId === this.ownership.tankId) {
        this.ownership.gunnerPlayerId = owner.playerId;
      }
    }
    target.setGunnerInput(input, seq);
  }

  /**
   * Apply a discrete Gunner action edge immediately (before the next sim
   * step). The weapon system converts the held state into exact firings.
   */
  applyGunnerAction(
    action: GunnerActionType,
    seq?: number,
    aim?: { aimYaw?: number; aimPitch?: number },
    owner?: { playerId?: PlayerId },
    tankId?: TankId,
  ): { accepted: boolean; reason?: string } {
    if (
      this.systems.progression.isEnabled &&
      this.state.matchFlow !== 'playing' &&
      this.state.matchFlow !== 'upgradeSelection'
    ) {
      return { accepted: false, reason: 'paused' };
    }
    const target = tankId !== undefined
      ? this.fleetSystem.getTank(tankId)
      : this.fleetSystem.primary();
    if (!target) return { accepted: false, reason: 'no_tank' };
    if (owner?.playerId !== undefined) {
      const record = ownershipForTank(this.ownership, target.tankId);
      record.gunnerPlayerId = owner.playerId;
      if (target.tankId === this.ownership.tankId) {
        this.ownership.gunnerPlayerId = owner.playerId;
      }
    }
    return target.applyGunnerAction(action, seq, aim);
  }

  getDriverInput(): DriverInput {
    return this.fleetSystem.primary().getDriverInput();
  }

  getGunnerInput(): GunnerInput {
    return this.fleetSystem.primary().getGunnerInput();
  }

  /** Stable tank entity id of this match's tank (0 until the fleet grows). */
  getTankId(): TankId {
    return this.state.fleet.tanks[0]?.id ?? this.ownership.tankId;
  }

  getAssignments(): PlayerAssignment[] {
    return [...this.assignments];
  }

  /** Authoritative fleet entity lookup by stable tank id. */
  getFleetTank(tankId: TankId): MatchState['fleet']['tanks'][number] | null {
    return this.state.fleet.tanks.find((t) => t.id === tankId) ?? null;
  }

  /** The match's primary (and currently only) fleet tank entity. */
  primaryTankEntity(): MatchState['fleet']['tanks'][number] {
    return this.state.fleet.tanks[0];
  }

  assignmentForPlayer(playerId: PlayerId): PlayerAssignment | null {
    return this.assignments.find((a) => a.playerId === playerId) ?? null;
  }

  /** Per-tank station ownership (M04). */
  ownershipFor(tankId: TankId): { driverPlayerId: PlayerId | null; gunnerPlayerId: PlayerId | null } {
    return this.systems.ownershipFor(tankId);
  }

  clearInputs() {
    this.fleetSystem.primary().clearInputs();
  }

  clearDriverInput(tankId?: TankId) {
    const target = tankId !== undefined ? this.fleetSystem.getTank(tankId) : this.fleetSystem.primary();
    target?.clearDriverInput();
  }

  clearGunnerInput(tankId?: TankId) {
    const target = tankId !== undefined ? this.fleetSystem.getTank(tankId) : this.fleetSystem.primary();
    target?.clearGunnerInput();
  }

  /** Authority initialization/teleport seam: synchronize without fabricating a landing. */
  resetFallTrackingFromAuthority(): void {
    this.fleetSystem.primary().resetFallTrackingFromAuthority();
  }

  step(dtRaw: number) {
    if (this.state.phase !== 'running' && this.state.phase !== 'countdown') return;
    // Progression08: authoritative pause during selection — gameplay steps
    // are skipped entirely; the wall-clock selection timeout drives resume.
    // M08/M09: reward flows (upgrade selection and relic reveal) are live.
    // The shared match never pauses for personal rewards.
    const dt = this.systems.round.advance(dtRaw);
    if (dt === 0) return;
    this.updateRewardGuards();
    this.simTick++;
    this.systems.simTick = this.simTick;
    const s = this.state;
    this.systems.stage.step({
      dt,
      tankDead: this.fleetSystem.livingTanks().length === 0,
    });
    if (this.stageEnforced && (this.systems.stage.state.phase === 'clear' || this.systems.stage.state.phase === 'gameOver')) {
      s.phase = 'results';
      s.matchFlow = this.systems.stage.state.phase === 'clear' ? 'clear' : 'gameOver';
      this.results = this.results ?? this.mode.computeResults();
    }
    this.systems.statusEffects.update(dt);
    this.fleetSystem.step(dt);
    this.systems.enemies.update(dt);
    this.systems.contact.update();
    if (this.stageEnforced && this.systems.flowField) {
      // Multi-source flow field: seed once per living tank (design 28.1).
      this.systems.flowField.updateMulti(
        this.fleetSystem.livingTanks().map((tank) => ({
          x: tank.body.x,
          z: tank.body.z,
        })),
        dt,
      );
    }
    this.systems.projectiles.update(dt);
    this.systems.pickups.update(dt);
    this.systems.xpShards.update(dt);
    if (this.systems.horde && this.stageEnforced) {
      this.systems.horde.step(dt);
      // C9: sector update/materialization considers the full fleet (all
      // living tanks), never only the primary compatibility tank.
      const living = this.fleetSystem.livingTanks();
      const centers =
        living.length > 0
          ? living.map((tank) => ({ x: tank.body.x, z: tank.body.z }))
          : [{ x: s.tank.x, z: s.tank.z }];
      for (const center of centers) {
        this.systems.hordeSectors.update(dt, center.x, center.z);
        this.systems.hordeSectors.materialize(center.x, center.z);
      }
    } else {
      this.systems.spawnDirector.step(dt);
    }
    this.mode.stepAssistance();
    this.mode.stepCombo(dt);
    this.systems.progression.step(dt);
    // F6: player progression fields are a derived view of the assigned
    // tank's authoritative state; refresh once per step so HUD snapshots
    // never serialize stale mirrors.
    this.systems.progression.refreshPlayerProgressionViews();
    this.stepBarrels(dt);
    if (!this.stageEnforced) {
      this.results = this.mode.checkCompletion() ?? this.results;
    }
    // Deliver queued gameplay events (progression triggers, wave events).
    this.eventBus.drain();
  }

  /** Wall-clock selection timeout (server room + Single Player authority). */
  checkProgressionTimeout(nowMs: number): boolean {
    return this.systems.progression.checkSelectionTimeout(nowMs);
  }

  submitProgressionSelection(
    role: 'driver' | 'gunner' | 'single',
    offerId: string,
    cardIndex: number,
  ): { accepted: boolean; reason?: string } {
    return this.systems.progression.submitSelection(role, offerId, cardIndex);
  }

  /** M08: resolve a named player's live offer. */
  submitPlayerProgressionSelection(
    playerId: string,
    offerId: string,
    cardIndex: number,
  ): { accepted: boolean; reason?: string } {
    return this.systems.progression.submitPlayerSelection(playerId, offerId, cardIndex);
  }

  /** C3: resolve one station's selection on the authenticated tank. */
  submitTankProgressionSelection(
    tankId: TankId,
    station: 'solo' | 'driver' | 'gunner',
    offerId: string,
    cardIndex: number,
  ): { accepted: boolean; reason?: string } {
    return this.systems.progression.submitTankSelection(tankId, station, offerId, cardIndex);
  }

  openProgressionChest(chestId: number, nowMs: number) {
    return this.systems.progression.openChest(chestId, nowMs);
  }

  skipProgressionRelic(acquisitionSequence: number, nowMs: number): { accepted: boolean; reason?: string } {
    return this.systems.progression.skipProgressionRelic(acquisitionSequence, nowMs);
  }

  acknowledgeProgressionRelic(
    role: 'driver' | 'gunner' | 'single',
    acquisitionSequence: number,
    requiredRoles: Array<'driver' | 'gunner' | 'single'>,
    nowMs: number,
  ): { accepted: boolean; reason?: string; waitingFor?: Array<'driver' | 'gunner' | 'single'> } {
    return this.systems.progression.acknowledgeProgressionRelic(role, acquisitionSequence, requiredRoles, nowMs);
  }

  refreshProgressionRelicGate(requiredRoles: Array<'driver' | 'gunner' | 'single'>, nowMs: number): boolean {
    return this.systems.progression.refreshRelicAcknowledgementGate(requiredRoles, nowMs);
  }

  damageTank(amount: number, source: string, tankId?: TankId) {
    this.systems.damage.applyTank(amount, source as DamageSource, undefined, {}, tankId);
  }

  /**
   * M08 Reward Guard: short, server-authoritative, tank-scoped protection
   * while a reward first appears. Non-stacking, non-extending, and limited
   * by a tank-level rearm window.
   */
  startRewardGuard(tankId: TankId, source: 'levelUp' | 'relic'): void {
    const entity = this.getFleetTank(tankId);
    if (!entity) return;
    const guard = entity.rewardGuard;
    if (guard.active) return; // no stacking/extension
    const now = this.state.time;
    if (now < guard.rearmAt) return; // rearm window
    const duration = source === 'relic' ? 2.5 : 2.0;
    guard.active = true;
    guard.startedAt = now;
    guard.expiresAt = now + duration;
    guard.rearmAt = now + 7;
    guard.source = source;
  }

  /** Sim-time guard expiry check (called each step). */
  updateRewardGuards(): void {
    const now = this.state.time;
    for (const entity of this.state.fleet.tanks) {
      const guard = entity.rewardGuard;
      if (guard.active && now >= guard.expiresAt) {
        guard.active = false;
        guard.source = null;
      }
    }
  }

  // -------------------------------------------------------------- enemies
  spawnEnemy(type: EnemyType, x?: number, z?: number): EnemyState | null {
    return this.systems.enemies.spawnEnemy(type, x, z);
  }

  // -------------------------------------------------------------- barrels
  private damageBarrel(b: BarrelState, dmg: number) {
    this.systems.damage.applyBarrel(b, dmg);
  }

  private stepBarrels(dt: number) {
    const s = this.state;
    const w = this.cfg.weapons;
    for (const b of s.barrels) {
      if (b.exploded && b.fuseT > 0) {
        b.fuseT -= dt;
        if (b.fuseT <= 0) {
          this.explodeBarrel(b);
        }
      }
      b.flash = Math.max(0, b.flash - dt);
    }
  }

  private explodeBarrel(b: BarrelState) {
    const s = this.state;
    const w = this.cfg.weapons;
    const radius = this.mcfg.barrelRadius;
    const dmg = 26;
    b.flash = 0.3;
    this.push('barrelExplode', b.x, 0.8, b.z, { value: radius });
    this.addContribution('gunner', 3);
    const nearby = this.systems.enemySpatial.queryCircle(b.x, b.z, radius + 4);
    for (const e of nearby) {
      if (!e.alive) continue;
      const d = dist(b.x, b.z, e.x, e.z);
      if (d < radius + this.systems.enemies.radiusFor(e)) {
        this.systems.damage.applyEnemy(
          e,
          dmg,
          'barrel',
          undefined,
          b.triggerAttribution
            ? { ...b.triggerAttribution, sourceKind: 'barrel' }
            : undefined,
        );
      }
    }
    for (const entity of s.fleet.tanks) {
      const tankD = dist(b.x, b.z, entity.body.x, entity.body.z);
      if (tankD < radius + 1.6) {
        this.systems.damage.applyTank(10, 'barrel', undefined, {
          sourcePosition: { x: b.x, y: 0.8, z: b.z },
          kind: 'explosive',
        }, entity.id);
      }
    }
    // Chain reaction.
    for (const other of s.barrels) {
      if (other.exploded || other === b) continue;
      if (dist(b.x, b.z, other.x, other.z) < w.barrelChainRadius) {
        this.systems.damage.applyBarrel(other, 999, b.triggerAttribution);
        this.push('chainExplode', other.x, 0.8, other.z, { id: other.id });
      }
    }
  }

  // --------------------------------------------------------------- damage
  damageEnemy(e: EnemyState, dmg: number, source: string) {
    this.systems.damage.applyEnemy(e, dmg, source as DamageSource);
  }

  /** Scoring/drops react to the entity.killed bus event (legacy kill flow). */
  private onEntityKilled(payload: EntityKilledEvent) {
    const e = this.state.enemies.find((candidate) => candidate.id === payload.enemy.id);
    if (!e) return;
    const source = payload.source;
    const s = this.state;
    e.alive = false;
    e.state = 'dead';
    e.stateT = 0;
    e.telegraph = 0;
    this.systems.enemies.releaseEnemyCombatState(e.id);
    if (e.type === 'lootTruck') {
      s.truck.active = false;
    }
    // Maintenance summons remain combat pressure but never enter score,
    // stats, drops, combo, or reward presentation routing.
    if (e.ownership?.rewardSuppressed) return;
    const sc = this.cfg.scoring;
    const enemyDef = this.systems.enemies.defFor(e);
    s.stats.kills++;
    if (source === 'dash') s.stats.dashKills++;
    let score = 0;
    let scrap: ScrapKind | null = null;
    let contributionRole: Role = 'gunner';
    let contributionPoints = 2;
    if (e.type === 'scrapBug') {
      score = sc.bugScore;
      scrap = 'normal';
    } else if (e.type === 'rammer') {
      score = sc.rammerScore;
      scrap = 'heavy';
    } else if (e.type === 'gunTower') {
      score = sc.towerScore;
      scrap = 'heavy';
      contributionPoints = 3;
    } else if (e.type === 'lootTruck') {
      score = sc.truckScore;
      contributionPoints = 4;
    }
    if (isMonster(enemyDef)) {
      const rewardClass = normalizedEnemyClass(e);
      score = enemyDef.score ?? (
        rewardClass === 'boss' ? sc.truckScore
          : rewardClass === 'elite' ? sc.towerScore
            : rewardClass === 'wave' ? sc.rammerScore
              : sc.bugScore
      );
      contributionPoints = enemyDef.contributionPoints ?? (
        rewardClass === 'boss' ? 4
          : rewardClass === 'elite' ? 3
            : 2
      );
    }
    this.systems.score.addScore(score, e.type.toUpperCase());
    this.systems.combo.addContribution(contributionRole, contributionPoints);
    // Drops react to the kill through the enemy's validated drop table.
    this.systems.drops.resolveFor(e);
    this.systems.pickups.noteKill(s.time, scrap);
    const audioMetadata = enemyDef.type === 'monster'
      ? {
          tier: enemyDef.tier,
          sizeClass: enemyDef.sizeClass,
          presentationProfileId: enemyDef.presentationProfileId,
        }
      : {};
    this.push('kill', e.x, e.y + 1, e.z, {
      id: e.id,
      kind: e.type,
      value: score,
      label: `+${Math.floor(score * this.state.combo.multiplier)}`,
      ...audioMetadata,
    });
    // Freeze production results only after the terminal boss kill has been
    // fully reflected in score, combo, drops, and the result statistics.
    if (this.productionMonster && e.defId === this.activeBossEnemyId) {
      this.endProductionMatch('bossDefeated');
    }
  }

  /** True once a mode references a horde director (Core Loop 06 M3+). */
  get stageEnforced(): boolean {
    return this.rules.hordeDirector?.enforceStage === true;
  }

  // ------------------------------------------------- score/combo (delegated)
  /** Public legacy API: role contribution + combo points (delegates). */
  addContribution(role: Role, points: number) {
    this.systems.combo.addContribution(role, points);
  }

  // ---------------------------------------------------------------- misc
  private push(type: SimEvent['type'], x?: number, y?: number, z?: number, extra?: Partial<SimEvent>) {
    this.events.push({
      type,
      t: this.state.time,
      x,
      y,
      z,
      tankId: this.ownership.tankId,
      ...extra,
    });
  }
}
