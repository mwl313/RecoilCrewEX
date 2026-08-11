import type { MatchRules } from '../rules/matchRules';
import type { SystemContext } from '../sim/systems/systemContext';
import type { EnemyState, MatchState } from '../types';
import type { ProgressionRewardEvent, ProgressionSelectionState, ProgressionXpSource, RelicRewardOffer, RelicRollResult, TankLevelUpTransaction, TreasureChestSource, TreasureChestState, UpgradeCard } from './progressionTypes';
import type { SelectionRole } from './upgradeSelectionController';
import { ProgressionRng } from './progressionRng';
import { TeamExperienceSystem } from './teamExperienceSystem';
import { TreasureChestSystem } from './treasureChestSystem';
import { RelicInventory } from './relicInventory';
import { RelicStatProjector, type RelicDamageModifiers } from './relicStatProjector';
import { RelicEffectRegistry, createRelicEffectRegistry, type RelicTriggerEvent } from './relicEffectRegistry';
import { UpgradeSelectionController } from './upgradeSelectionController';
import { generateUpgradeOffer, rollUpgradeEffects } from './upgradeOfferGenerator';
import { applyUpgradeCard } from './upgradeEffectApplier';
import { createProgressionTelemetry, type ProgressionTelemetry } from './progressionTelemetry';
import type { DamageSource } from '../damage/damageTypes';
import { hash32 } from '../mapgen/seed';
import type { LevelCurveDefinition } from '../content/schemas/progression';
import type { RelicChestSpawnPolicyDefinition } from '../content/schemas/progression';
import { RelicChestSpawnDirector } from './relicChestSpawnDirector';
import { resolveRelicEffectParameters } from './relicEffectParameters';
import { isCannonSelfDamage, isGunnerWeaponDamage } from '../damage/damageTypes';
import { isWaveLeader, normalizedEnemyClass } from '../enemies/enemyClassification';
import type { StageEvent } from '../stage/stageTypes';
import { applyMaxIntegrityRewardRepair } from './maxIntegrityRewardRepair';
import { repairForMaxIntegrityGain } from './maxIntegrityRewardRepair';
import {
  createTankRelicRuntime,
  TankCapabilityState,
  type TankRelicRuntime,
} from './tankRelicRuntime';
import { pushEvent } from '../sim/systems/systemContext';
import type { TankId } from '../fleet/ownership';
import type { PlayerId } from '../fleet/ownership';

export interface ProgressionDebugState {
  flow: string;
  stagePhase: string;
  team: {
    level: number;
    currentXp: number;
    xpForNextLevel: number;
    pendingLevelUps: number;
  };
  activeOfferId: string | null;
  driverReady: boolean;
  gunnerReady: boolean;
  timeoutMs: number;
  chestsOpened: number;
  relicStacks: Record<string, number>;
  damageModifiers: RelicDamageModifiers;
  roadkill: { capability: boolean; speed: number; maxSpeed: number; ratio: number; threshold: number; lastDamage: number };
  capabilitySources: Record<string, string[]>;
  movement: {
    grounded: boolean;
    extraJumpsRemaining: number;
    airDashReuseRemaining: number;
    dashState: string;
    phaseDashInvulnerable: boolean;
  };
  triggers: {
    phoenixConsumed: boolean;
    safeHavenLastWaveId: number | null;
    activeEnemyDebuffs: number;
    aerialMasterEligible: boolean;
  };
  lastRelicResult: { acquisitionSequence: number; relicId: string; duplicateConverted: boolean; replacementXp: number } | null;
}

export interface ProgressionDebugActionResult {
  accepted: boolean;
  reason?: 'disabled' | 'unknown_relic' | 'maximum_stacks' | 'unknown_upgrade';
  stackCount?: number;
  effects?: UpgradeCard['rolledEffects'];
}

/**
 * Authoritative progression orchestrator: team XP, queued level-ups,
 * deterministic offers, selection pause/timeout, treasure chests, relic
 * inventory/projection, triggers, and reward routing. Disabled (no-op) when
 * the match content pack has no progression definition.
 */
export class ProgressionSystem {
  readonly telemetry: ProgressionTelemetry = createProgressionTelemetry();
  readonly registry: RelicEffectRegistry = createRelicEffectRegistry();
  private readonly rng: ProgressionRng;
  private readonly teamXp: TeamExperienceSystem;
  private readonly chests: TreasureChestSystem;
  private readonly inventory: RelicInventory;
  private readonly tankInventories = new Map<TankId, RelicInventory>();
  /** C6: one relic projector per tank (projects into the tank resolver). */
  private readonly tankProjectors = new Map<TankId, RelicStatProjector>();
  /** F2: per-tank relic runtimes (capabilities/once state). */
  private readonly tankRelicRuntimes = new Map<TankId, TankRelicRuntime>();
  private readonly projector: RelicStatProjector;
  private readonly selection: UpgradeSelectionController;
  private readonly chestPolicy: RelicChestSpawnPolicyDefinition | null;
  private readonly chestSpawnDirector: RelicChestSpawnDirector | null;
  private readonly worldChestSpawningEnabled: boolean;
  private enemyChestRandom: () => number;
  private periodicSpawnRemaining = 0;
  private mapChestsSpawned = 0;
  private terminalTelemetryCaptured = false;
  private readonly clearedWaveTriggerIds = new Set<number>();
  private readonly leaderChestRewardedWaveIds = new Set<number>();
  /** F2: per-tank Safe Haven wave tracking (never shared). */
  private readonly lastSafeHavenWaveIdByTank = new Map<TankId, number | null>();
  private lastRoadkill: { speed: number; maxSpeed: number; ratio: number; damage: number } = { speed: 0, maxSpeed: 0, ratio: 0, damage: 0 };
  private debugUpgradeSequence = 0;

  constructor(private readonly ctx: SystemContext) {
    const s = ctx.state;
    const rules = ctx.rules;
    this.rng = new ProgressionRng(hash32('progression', s.matchId));
    this.enemyChestRandom = this.rng.stream('progression.enemyChestDrop');
    const curve = rules.levelCurveContent;
    const xpMult = () => {
      if (!rules.progressionEnabled) return 1;
      const policy = this.modePolicy();
      return (policy?.xpMultiplier ?? 1) * rules.resolver.resolve('progression.xpMultiplier');
    };
    this.teamXp = new TeamExperienceSystem(s, curve ?? emptyCurve(), xpMult, this.telemetry);
    this.chests = new TreasureChestSystem(
      () => s.teamProgression.treasureChestsOpened,
      () => {
        s.teamProgression.treasureChestsOpened++;
        this.telemetry.chestsPerStage++;
      },
    );
    this.inventory = new RelicInventory(s, (capabilityId, sourceId) =>
      ctx.capabilities.grant(capabilityId, sourceId),
    );
    // F2: per-tank inventories grant into the owning tank's capabilities.
    const modeCapabilities = rules.mode?.defaultCapabilities ?? [];
    for (const entity of s.fleet.tanks) {
      this.tankRelicRuntimes.set(
        entity.id,
        createTankRelicRuntime(entity.id, modeCapabilities),
      );
    }
    this.chestPolicy = rules.relicChestSpawnPolicy;
    this.worldChestSpawningEnabled =
      ctx.world.metadata !== null &&
      (rules.modeId === 'mode.mainStage' || rules.modeId === 'mode.singlePlayerMainStage');
    this.chestSpawnDirector = this.chestPolicy
      ? new RelicChestSpawnDirector(
          ctx.world,
          this.chestPolicy,
          this.rng.stream('progression.chestPlacement.initial'),
          this.rng.stream('progression.chestPlacement.periodic'),
          this.rng.stream('progression.chestPlacement.enemyDrop'),
          {
            attempt: () => this.telemetry.mapSpawnAttempts++,
            failure: () => this.telemetry.mapSpawnCandidateFailures++,
          },
        )
      : null;
    this.projector = new RelicStatProjector(rules, rules.relicsById, rules.relicEffectTemplatesById);
    const policy = this.modePolicy();
    this.selection = new UpgradeSelectionController(
      this.rng,
      this.telemetry,
      policy?.levelUpSelection === 'roleSeparated',
    );
    if (curve) s.teamProgression.xpForNextLevel = curve.thresholds[0] ?? 1;
    if (rules.progressionEnabled) {
      ctx.eventBus.subscribe('entity.killed', (payload) => this.onEntityKilled(payload as { enemy: { id: number; x: number; y: number; z: number }; source: DamageSource; weaponId?: string }));
      ctx.eventBus.subscribe('damage.applied', (payload) => this.onDamageApplied(payload as { targetId: number | string; targetKind: string; amount: number; source: DamageSource; weaponId?: string }));
      ctx.eventBus.subscribe('waveEvent', (payload) => this.onWaveEvent(payload as { type: string; waveId: number }));
      ctx.eventBus.subscribe('stageEvent', (payload) => this.onStageEvent(payload as StageEvent));
      if (this.worldChestSpawningEnabled) this.initializeMapChests();
    }
  }

  /** Deterministic reward-roll injection for focused tests only. */
  setEnemyChestRandomForTest(random: () => number): void {
    this.enemyChestRandom = random;
  }

  get isEnabled(): boolean {
    return this.ctx.rules.progressionEnabled;
  }

  /** M09: per-tank relic inventory (atomic tank ownership). */
  private inventoryFor(tankId: TankId): RelicInventory {
    let inventory = this.tankInventories.get(tankId);
    if (!inventory) {
      const entity = this.ctx.state.fleet.tanks.find((t) => t.id === tankId);
      inventory = new RelicInventory(
        this.ctx.state,
        (capabilityId, sourceId) =>
          this.capabilitiesFor(tankId).grant(capabilityId, sourceId),
        entity ? { relics: entity.relics } : undefined,
      );
      this.tankInventories.set(tankId, inventory);
    }
    return inventory;
  }

  /** F2: per-tank capability state (seeded with match defaults). */
  capabilitiesFor(tankId: TankId): TankCapabilityState {
    let runtime = this.tankRelicRuntimes.get(tankId);
    if (!runtime) {
      runtime = createTankRelicRuntime(
        tankId,
        this.ctx.rules.mode?.defaultCapabilities ?? [],
      );
      this.tankRelicRuntimes.set(tankId, runtime);
    }
    return runtime.capabilities;
  }

  private modePolicy() {
    const rules = this.ctx.rules;
    return this.ctx.sessionKind === 'singlePlayer'
      ? rules.singlePlayerProgressionPolicy
      : rules.multiplayerProgressionPolicy;
  }

  // ------------------------------------------------------------ XP / flow
  addXp(value: number, x?: number, y?: number, z?: number): void {
    const primary = this.ctx.state.fleet.players[0]?.playerId ?? 'single';
    const tankId = this.ownershipTankFor(primary);
    if (tankId === null || !this.ctx.state.fleet.tanks.some((t) => t.id === tankId)) return;
    this.grantTankXp(
      tankId,
      value,
      'direct',
      x !== undefined && y !== undefined && z !== undefined ? { x, y, z } : undefined,
    );
  }

  /** C3: authoritative per-tank XP entry point. */
  addTankXp(tankId: TankId, value: number, x?: number, y?: number, z?: number): void {
    this.grantTankXp(
      tankId,
      value,
      'direct',
      x !== undefined && y !== undefined && z !== undefined ? { x, y, z } : undefined,
    );
  }

  /** Legacy adapter: routes a player XP request to the assigned tank. */
  addPlayerXp(playerId: string, value: number, x?: number, y?: number, z?: number): void {
    const tankId = this.ownershipTankFor(playerId);
    if (tankId === null) return;
    const tank = this.ctx.state.fleet.tanks.find((t) => t.id === tankId);
    if (!tank) return;
    this.grantTankXp(
      tankId,
      value,
      'direct',
      x !== undefined && y !== undefined && z !== undefined ? { x, y, z } : undefined,
    );
  }

  noteMissedShard(value: number): void {
    if (!this.isEnabled) return;
    this.telemetry.xpMissed += value;
  }

  /**
   * Authoritative internal XP grant. Every XP source (shards, leader/elite,
   * boss, and direct rewards) routes through here:
   * multiplier policy, team XP, telemetry, event emission, level-up
   * queueing, and a single serialized flow advance.
   */
  private grantXp(
    value: number,
    source: ProgressionXpSource,
    position?: { x: number; y: number; z: number },
  ): void {
    if (!this.isEnabled || value <= 0) return;
    const result = this.teamXp.addXp(value);
    this.ctx.eventBus.emit('progressionEvent', {
      type: 'xpCollected',
      value: result.gained,
      source,
      x: position?.x,
      y: position?.y,
      z: position?.z,
    });
    this.advanceProgressionFlow(Date.now());
    if (result.gained > 0) {
      const tank = this.ctx.state.tank;
      pushEvent(this.ctx, 'xpGained', tank.x, tank.y + 2.15, tank.z, {
        value: result.gained,
        kind: source,
        deferUntilPlaying: this.ctx.state.matchFlow !== 'playing',
      });
    }
  }

  /** C3: authoritative per-tank XP grant. */
  private grantTankXp(
    tankId: TankId,
    value: number,
    source: ProgressionXpSource,
    position?: { x: number; y: number; z: number },
  ): void {
    if (!this.isEnabled || value <= 0) return;
    const entity = this.ctx.state.fleet.tanks.find((t) => t.id === tankId);
    if (!entity) return;
    const result = this.teamXp.addTankXp(tankId, value);
    this.ctx.eventBus.emit('progressionEvent', {
      type: 'xpCollected',
      value: result.gained,
      source,
      tankId,
      x: position?.x,
      y: position?.y,
      z: position?.z,
    });
    this.advanceProgressionFlow(Date.now());
    if (result.gained > 0) {
      const body = entity.body;
      pushEvent(this.ctx, 'xpGained', body.x, body.y + 2.15, body.z, {
        value: result.gained,
        kind: source,
        tankId,
        deferUntilPlaying: this.ctx.state.matchFlow !== 'playing',
      });
    }
    this.mirrorTankProgressionToPlayers(tankId);
  }

  /**
   * C3 compatibility mirror: player state reflects the assigned tank's
   * authoritative progression so legacy HUD/tests keep rendering. Never the
   * source of truth.
   */
  private mirrorTankProgressionToPlayers(tankId: TankId): void {
    const entity = this.ctx.state.fleet.tanks.find((t) => t.id === tankId);
    if (!entity) return;
    const prog = entity.progression;
    for (const player of this.ctx.state.fleet.players) {
      if (player.assignment.tankId !== tankId) continue;
      player.progression.level = prog.level;
      player.progression.currentXp = prog.currentXp;
      player.progression.xpForNextLevel = prog.xpForNextLevel;
      player.progression.totalXpCollected = prog.totalXpCollected;
      player.progression.pendingLevelUps = prog.pendingLevelUps;
      player.progression.levelUpOffersCompleted = prog.levelUpOffersCompleted;
      player.progression.upgradeSummary = prog.upgradeSummary;
    }
  }

  private ownershipTankFor(playerId: string): TankId | null {
    const assignment = this.ctx.state.fleet.players.find(
      (p) => p.playerId === playerId,
    )?.assignment;
    return assignment?.tankId ?? null;
  }

  tryStartLevelUp(nowMs: number): boolean {
    const s = this.ctx.state;
    if (!this.isEnabled || s.matchFlow !== 'playing' || s.phase !== 'running') return false;
    // C3: level-ups belong to tanks; one active transaction per tank.
    const levelingTank = s.fleet.tanks.find(
      (t) =>
        t.progression.pendingLevelUps > 0 &&
        (!t.progression.activeLevelUp || t.progression.activeLevelUp.resolved),
    );
    if (!levelingTank) return false;
    return this.startTankLevelUp(levelingTank, nowMs);
  }

  /**
   * C3: start one authoritative tank level transaction. Solo tanks get one
   * combined offer; Split tanks get paired Driver/Gunner offers. The tank
   * level increments once; simulation never pauses.
   */
  private startTankLevelUp(
    entity: MatchState['fleet']['tanks'][number],
    nowMs: number,
  ): boolean {
    const s = this.ctx.state;
    const prog = entity.progression;
    if (prog.pendingLevelUps <= 0) return false;
    prog.pendingLevelUps--;
    const isSplit = entity.controlMode === 'split';
    const role = isSplit ? 'split' : 'solo';
    const policy = this.modePolicy();
    const rules = this.ctx.rules;
    const categories = [...rules.upgradeCategories.values()];
    const offerCtx = (station: 'solo' | 'driver' | 'gunner') => ({
      rarityRoll: this.rng.stream(`progression.upgradeOffer.${entity.id}:${station}`),
      valueRoll: this.rng.stream(`progression.upgradeValue.${entity.id}:${station}`),
      categoryRoll: this.rng.stream(`progression.upgradeCategory.${entity.id}:${station}`),
      isFirstOffer: prog.levelUpOffersCompleted === 0,
      firstExperience: rules.upgradeFirstExperienceContent!,
      rarityTable: rules.upgradeRarityTableContent!,
      categories,
    });
    const soloCards = isSplit
      ? undefined
      : generateUpgradeOffer({ ...offerCtx('solo'), role: 'single' });
    const driverCards = isSplit
      ? generateUpgradeOffer({ ...offerCtx('driver'), role: 'driver' })
      : undefined;
    const gunnerCards = isSplit
      ? generateUpgradeOffer({ ...offerCtx('gunner'), role: 'gunner' })
      : undefined;
    const offerId = `t-offer-${entity.id}-${prog.levelUpOffersCompleted + 1}`;
    const transaction: TankLevelUpTransaction = {
      tankId: entity.id,
      offerId,
      level: prog.level,
      role,
      offers: { solo: soloCards, driver: driverCards, gunner: gunnerCards },
      selections: { solo: null, driver: null, gunner: null },
      expiresAtWallMs: nowMs + (policy?.selectionTimeoutSeconds ?? 8) * 1000,
      offerStartedAtWallMs: nowMs,
      resolved: false,
    };
    prog.activeLevelUp = transaction;
    this.ctx.startRewardGuard?.(entity.id, 'levelUp');
    this.ctx.eventBus.emit('progressionEvent', {
      type: 'upgradeOfferStarted',
      offerId,
      tankId: entity.id,
    });
    this.mirrorTankLevelUpToPlayers(entity, transaction);
    // Primary-player compatibility mirror keeps the classic single-player
    // presentation/tests working while tank offers become live.
    const primary = s.fleet.players[0];
    if (primary && primary.assignment.tankId === entity.id) {
      s.teamProgression.activeSelection = {
        offerId,
        kind: 'upgrade',
        level: transaction.level,
        expiresAtWallMs: transaction.expiresAtWallMs,
        offerStartedAtWallMs: nowMs,
        singlePlayerOffer: soloCards,
        driverOffer: driverCards,
        gunnerOffer: gunnerCards,
        resolved: false,
      };
    }
    return true;
  }

  /** C3: submit one station's card selection for a tank transaction. */
  submitTankSelection(
    tankId: TankId,
    station: 'solo' | 'driver' | 'gunner',
    offerId: string,
    cardIndex: number,
  ): { accepted: boolean; reason?: string } {
    const s = this.ctx.state;
    const entity = s.fleet.tanks.find((t) => t.id === tankId);
    const tx = entity?.progression.activeLevelUp;
    if (!entity || !tx || tx.resolved || tx.offerId !== offerId) {
      return { accepted: false, reason: 'no_active_offer' };
    }
    const cards = tx.offers[station];
    const stationValid =
      station === 'solo'
        ? tx.role === 'solo'
        : tx.role === 'split';
    if (!stationValid || !cards) return { accepted: false, reason: 'wrong_station' };
    if (tx.selections[station] !== null) {
      return { accepted: false, reason: 'already_selected' };
    }
    if (!Number.isInteger(cardIndex) || cardIndex < 0 || cardIndex >= cards.length) {
      return { accepted: false, reason: 'invalid_index' };
    }
    tx.selections[station] = cardIndex;
    this.maybeResolveTankLevelUp(entity, Date.now());
    return { accepted: true };
  }

  /** C3: resolve when every required station has selected. */
  private maybeResolveTankLevelUp(
    entity: MatchState['fleet']['tanks'][number],
    nowMs: number,
  ): void {
    const tx = entity.progression.activeLevelUp;
    if (!tx || tx.resolved) return;
    const stations = tx.role === 'solo' ? ['solo' as const] : ['driver' as const, 'gunner' as const];
    if (!stations.every((station) => tx.selections[station] !== null)) return;
    this.resolveTankLevelUp(entity, nowMs);
  }

  /** C3: apply both selected effects into the same tank build once. */
  private resolveTankLevelUp(
    entity: MatchState['fleet']['tanks'][number],
    nowMs: number,
  ): void {
    const s = this.ctx.state;
    const tx = entity.progression.activeLevelUp!;
    tx.resolved = true;
    const tankRules = this.tankRulesFor(entity.id);
    const sink = tankRules ?? this.ctx.rules;
    const maxIntegrityBefore =
      tankRules?.resolve('tank.maxIntegrity') ?? this.ctx.rules.resolver.resolve('tank.maxIntegrity');
    const stations = tx.role === 'solo' ? ['solo' as const] : ['driver' as const, 'gunner' as const];
    for (const station of stations) {
      const index = tx.selections[station];
      if (index === null) continue;
      const card = tx.offers[station]![index];
      applyUpgradeCard(
        sink,
        tx.offerId,
        card,
        this.telemetry,
        entity.progression.upgradeSummary,
        { tankId: entity.id, station },
      );
      for (const effect of card.rolledEffects) {
        entity.progression.upgradeHistory.push({
          offerId: tx.offerId,
          level: tx.level,
          role: station === 'solo' ? 'solo' : station,
          cardId: card.cardId,
          statId: effect.statId,
          operation: effect.operation,
          value: effect.value,
        });
      }
    }
    const maxIntegrityAfter =
      tankRules?.resolve('tank.maxIntegrity') ?? this.ctx.rules.resolver.resolve('tank.maxIntegrity');
    if (tankRules) {
      const repair = repairForMaxIntegrityGain(entity.body, maxIntegrityBefore, maxIntegrityAfter);
      if (repair.repaired > 0) {
        pushEvent(this.ctx, 'tankIntegrityGain', entity.body.x, entity.body.y + 2.25, entity.body.z, {
          value: repair.repaired,
          kind: 'maxIntegrityReward',
          deferUntilPlaying: this.ctx.state.matchFlow !== 'playing',
          tankId: entity.id,
        });
      }
    } else {
      applyMaxIntegrityRewardRepair(this.ctx, maxIntegrityBefore, maxIntegrityAfter);
    }
    entity.progression.levelUpOffersCompleted++;
    entity.progression.activeLevelUp = null;
    this.ctx.clearRewardGuard?.(entity.id);
    this.ctx.eventBus.emit('progressionEvent', {
      type: 'upgradeOfferResolved',
      offerId: tx.offerId,
      tankId: entity.id,
    });
    this.mirrorTankProgressionToPlayers(entity.id);
    this.clearPlayerOfferMirrors(entity.id);
    // Clear the primary mirror.
    if (s.fleet.players[0]?.assignment.tankId === entity.id) {
      s.teamProgression.activeSelection = null;
    }
    this.advanceProgressionFlow(nowMs);
  }

  private tankRulesFor(tankId: TankId) {
    return this.ctx.fleetSystem?.getTank(tankId)?.rules ?? null;
  }

  /** Legacy HUD mirror: per-station player selection view of a tank offer. */
  private mirrorTankLevelUpToPlayers(
    entity: MatchState['fleet']['tanks'][number],
    tx: TankLevelUpTransaction,
  ): void {
    for (const player of this.ctx.state.fleet.players) {
      if (player.assignment.tankId !== entity.id) continue;
      const station = player.assignment.station;
      const role = station === 'solo' ? 'solo' : station;
      const cards = tx.offers[role];
      if (!cards) continue;
      player.progression.activeUpgradeSelection = {
        offerId: tx.offerId,
        level: tx.level,
        role,
        cards,
        expiresAtWallMs: tx.expiresAtWallMs,
        offerStartedAtWallMs: tx.offerStartedAtWallMs,
        resolved: tx.resolved,
        selectedIndex: tx.selections[role],
      };
    }
  }

  private clearPlayerOfferMirrors(tankId: TankId): void {
    for (const player of this.ctx.state.fleet.players) {
      if (player.assignment.tankId === tankId) {
        player.progression.activeUpgradeSelection = undefined;
      }
    }
  }

  /** Legacy adapter: resolve a named player's station selection. */
  submitPlayerSelection(
    playerId: string,
    offerId: string,
    cardIndex: number,
  ): { accepted: boolean; reason?: string } {
    const s = this.ctx.state;
    const player = s.fleet.players.find((p) => p.playerId === playerId);
    if (!player) return { accepted: false, reason: 'no_player' };
    const station = player.assignment.station === 'solo' ? 'solo' : player.assignment.station;
    return this.submitTankSelection(player.assignment.tankId, station, offerId, cardIndex);
  }

  /** C3: bounded live deadlines per tank with deterministic auto-pick. */
  private checkTankSelectionTimeouts(nowMs: number): boolean {
    const s = this.ctx.state;
    if (s.matchFlow === 'clear' || s.matchFlow === 'gameOver' || s.phase === 'results') {
      return false;
    }
    let resolvedAny = false;
    for (const entity of s.fleet.tanks) {
      const tx = entity.progression.activeLevelUp;
      if (!tx || tx.resolved) continue;
      if (nowMs < tx.expiresAtWallMs) continue;
      const stations = tx.role === 'solo' ? ['solo' as const] : ['driver' as const, 'gunner' as const];
      for (const station of stations) {
        if (tx.selections[station] !== null) continue;
        const cards = tx.offers[station]!;
        const autoIndex =
          hash32(s.matchId, `${entity.id}:${tx.offerId}:${station}`) % cards.length;
        tx.selections[station] = autoIndex;
      }
      this.resolveTankLevelUp(entity, nowMs);
      resolvedAny = true;
    }
    return resolvedAny;
  }

  submitSelection(role: SelectionRole, offerId: string, cardIndex: number): { accepted: boolean; reason?: string } {
    const s = this.ctx.state;
    if (s.matchFlow === 'clear' || s.matchFlow === 'gameOver' || s.phase === 'results') {
      this.captureTerminalChestTelemetry();
      return { accepted: false, reason: 'terminal' };
    }
    const station = role === 'single' ? 'solo' : role;
    // C3 compatibility: route legacy role-based selection to the matching
    // tank transaction station.
    const entity = s.fleet.tanks.find((t) => {
      const tx = t.progression.activeLevelUp;
      return tx && !tx.resolved && tx.offerId === offerId && tx.offers[station] !== undefined;
    });
    if (!entity) return { accepted: false, reason: 'no_active_offer' };
    const result = this.submitTankSelection(entity.id, station, offerId, cardIndex);
    if (result.accepted) {
      this.ctx.eventBus.emit('progressionEvent', {
        type: 'upgradeSelectionSubmitted',
        offerId,
        role,
        cardIndex,
        tankId: entity.id,
      });
    }
    return result;
  }

  checkSelectionTimeout(nowMs: number): boolean {
    const s = this.ctx.state;
    if (!this.isEnabled) return false;
    if (this.checkTankSelectionTimeouts(nowMs)) return true;
    if (this.checkTankRelicRevealTimeouts(nowMs)) return true;
    if (s.matchFlow === 'clear' || s.matchFlow === 'gameOver' || s.phase === 'results') {
      this.captureTerminalChestTelemetry();
      // Terminal wins: cancel unshown presentation and queued reveals; a
      // stale selection must never resurrect play.
      s.teamProgression.activeSelection = null;
      s.teamProgression.pendingRelicResults = [];
      return false;
    }
    // F3: opening chests resolve by their own lifecycle/deadline; the shared
    // match flow never represents a reward.
    const openingChest = s.chests
      .filter((candidate) => candidate.lifecycle === 'opening')
      .sort((a, b) => a.id - b.id)[0];
    if (openingChest && nowMs >= (openingChest.fullyOpenAtWallMs ?? Number.POSITIVE_INFINITY)) {
      return this.resolveChestOffer(openingChest, nowMs) !== null;
    }
    const active = s.teamProgression.activeSelection;
    if (!active || active.resolved) return false;
    if (active.kind === 'upgrade') {
      const auto = this.selection.autoPick(active, nowMs);
      if (auto.length === 0) return false;
      if (this.selection.isComplete(active)) this.resolveLevelUp();
      return true;
    }
    if (active.kind === 'relic') {
      // Relic reveal has no normal deadline. It resolves only through the
      // explicit connected-player acknowledgement gate or terminal cleanup.
      return false;
    }
    return false;
  }

  /** F3: bounded per-tank relic reveals auto-dismiss by their deadline. */
  private checkTankRelicRevealTimeouts(nowMs: number): boolean {
    const s = this.ctx.state;
    let resolvedAny = false;
    for (const entity of s.fleet.tanks) {
      const reveal = entity.progression.activeRelicReveal;
      if (!reveal || reveal.dismissed) continue;
      if (nowMs < reveal.autoDismissAtWallMs) continue;
      this.dismissTankRelicReveal(entity.id, nowMs);
      resolvedAny = true;
    }
    return resolvedAny;
  }

  /** F3: authoritative reveal dismissal (auto or optional after minimum). */
  private dismissTankRelicReveal(tankId: TankId, nowMs: number): void {
    const s = this.ctx.state;
    const entity = s.fleet.tanks.find((t) => t.id === tankId);
    const reveal = entity?.progression.activeRelicReveal;
    if (!entity || !reveal || reveal.dismissed) return;
    reveal.dismissed = true;
    entity.progression.activeRelicReveal = null;
    const chest =
      reveal.chestId === undefined
        ? undefined
        : s.chests.find((candidate) => candidate.id === reveal.chestId);
    if (chest && (chest.lifecycle === 'revealing' || chest.lifecycle === 'opening')) {
      chest.lifecycle = 'open';
      chest.fullyOpenStartedAtGameTime = s.time;
    }
    this.ctx.eventBus.emit('progressionEvent', {
      type: 'relicRevealResolved',
      acquisitionSequence: reveal.result.acquisitionSequence,
      relicId: reveal.result.relicId,
      tankId,
    });
    if (s.fleet.tanks[0]?.id === tankId) {
      s.teamProgression.activeSelection = null;
    }
    this.advanceProgressionFlow(nowMs);
  }

  private resolveLevelUp(): void {
    const s = this.ctx.state;
    const active = s.teamProgression.activeSelection!;
    active.resolved = true;
    const roleSeparated = this.modePolicy()?.levelUpSelection === 'roleSeparated';
    const cards: UpgradeCard[] = [];
    if (roleSeparated) {
      const driver = this.selection.selectedCard(active, 'driver');
      const gunner = this.selection.selectedCard(active, 'gunner');
      if (driver) cards.push(driver);
      if (gunner) cards.push(gunner);
    } else {
      const single = this.selection.selectedCard(active, 'single');
      if (single) cards.push(single);
    }
    const maxIntegrityBefore = this.ctx.rules.resolver.resolve('tank.maxIntegrity');
    for (const card of cards) {
      applyUpgradeCard(
        this.ctx.rules,
        active.offerId,
        card,
        this.telemetry,
        s.teamProgression.levelUpgradeSummary,
      );
    }
    const maxIntegrityAfter = this.ctx.rules.resolver.resolve('tank.maxIntegrity');
    applyMaxIntegrityRewardRepair(this.ctx, maxIntegrityBefore, maxIntegrityAfter);
    s.teamProgression.levelUpOffersCompleted++;
    s.teamProgression.activeSelection = null;
    this.teamXp.consumeLevelUp();
    this.ctx.eventBus.emit('progressionEvent', { type: 'upgradeOfferResolved', offerId: active.offerId });
    this.advanceProgressionFlow(Date.now());
  }

  /**
   * One central serialized flow advance. Priority: terminal → active relic
   * reveal → active upgrade selection → queued relic reveal → queued
   * level-up → playing. No two reward flows can overwrite each other.
   */
  private advanceProgressionFlow(nowMs: number): void {
    const s = this.ctx.state;
    if (!this.isEnabled) return;
    if (s.matchFlow === 'clear' || s.matchFlow === 'gameOver' || s.phase === 'results') {
      s.teamProgression.activeSelection = null;
      s.teamProgression.pendingRelicResults = [];
      return;
    }
    // C3: start live transactions for every pending tank first; the primary
    // tank's mirror must not gate other tanks' transactions.
    for (const entity of s.fleet.tanks) {
      // Relic flows keep priority until M09 makes them live too; upgrades
      // never overwrite an active relic reveal.
      if (s.teamProgression.activeSelection?.kind === 'relic' &&
          !s.teamProgression.activeSelection.resolved) {
        break;
      }
      if (
        entity.progression.pendingLevelUps > 0 &&
        (!entity.progression.activeLevelUp || entity.progression.activeLevelUp.resolved)
      ) {
        this.startTankLevelUp(entity, nowMs);
      }
    }
    const active = s.teamProgression.activeSelection;
    if (active && !active.resolved) return;
    s.teamProgression.activeSelection = null;
    if (s.teamProgression.pendingRelicResults.length > 0) {
      const next = s.teamProgression.pendingRelicResults.shift()!;
      this.beginRelicReveal(next, nowMs, undefined, undefined);
      return;
    }
  }

  // ------------------------------------------------------ chest director
  private initializeMapChests(): void {
    if (!this.chestPolicy || !this.chestSpawnDirector) return;
    const spawn = this.ctx.world.spawnPoints[0] ?? { x: this.ctx.state.tank.x, z: this.ctx.state.tank.z };
    const placements = this.chestSpawnDirector.initialPlacements(spawn);
    for (const placement of placements) {
      this.createChest('mapStart', placement.x, placement.z, placement.y - 0.4);
      this.telemetry.initialMapChestsSpawned++;
    }
    this.mapChestsSpawned = placements.length;
    this.periodicSpawnRemaining = this.nextPeriodicDelay();
    this.updateActiveChestPeak();
  }

  /** Active-simulation chest lifecycle. Paused frames never call this. */
  step(dt: number): void {
    if (!this.isEnabled || !this.chestPolicy || dt <= 0) return;
    const s = this.ctx.state;
    this.registry.prune(s.time);
    if (s.matchFlow === 'clear' || s.matchFlow === 'gameOver' || s.phase === 'results') {
      this.captureTerminalChestTelemetry();
      return;
    }

    for (const chest of s.chests) {
      if (chest.lifecycle === 'spawning' && s.time >= chest.claimableAtGameTime) {
        chest.lifecycle = 'closed';
      } else if (
        chest.lifecycle === 'open' &&
        chest.fullyOpenStartedAtGameTime !== undefined &&
        s.time - chest.fullyOpenStartedAtGameTime >= this.chestPolicy.minimumFullyOpenLifetimeSeconds
      ) {
        chest.lifecycle = 'despawning';
        chest.despawnStartedAtGameTime = s.time;
      }
    }

    s.chests = s.chests.filter((chest) => {
      if (chest.lifecycle !== 'despawning' || chest.despawnStartedAtGameTime === undefined) return true;
      return s.time - chest.despawnStartedAtGameTime < this.chestPolicy!.despawnAnimationSeconds;
    });

    if (s.matchFlow !== 'playing') return;
    if (this.worldChestSpawningEnabled) this.stepPeriodicSpawning(dt);
    // M09: each closed chest is claimed by the nearest eligible living tank
    // (tie-break by lowest stable tank id), atomically.
    const nowMs = Date.now();
    const claimedTanks = new Set<TankId>();
    for (const chest of s.chests) {
      if (chest.lifecycle !== 'closed' || chest.rewardOffer || chest.rewardResolved) continue;
      let bestTank: TankId | null = null;
      let bestDistance = Infinity;
      for (const entity of s.fleet.tanks) {
        if (entity.body.deadT > 0) continue;
        const distance = Math.hypot(
          chest.x - entity.body.x,
          chest.y - entity.body.y,
          chest.z - entity.body.z,
        );
        if (distance <= this.chestPolicy!.claimRadius &&
            (distance < bestDistance || (distance === bestDistance && (bestTank === null || entity.id < bestTank)))) {
          bestDistance = distance;
          bestTank = entity.id;
        }
      }
      if (bestTank !== null && !claimedTanks.has(bestTank)) {
        claimedTanks.add(bestTank);
        this.claimChest(chest, nowMs, bestTank);
      }
    }
    this.updateActiveChestPeak();
  }

  private stepPeriodicSpawning(dt: number): void {
    if (!this.chestPolicy?.periodic.enabled || !this.chestSpawnDirector) return;
    this.periodicSpawnRemaining -= dt;
    if (this.periodicSpawnRemaining > 0) return;
    const s = this.ctx.state;
    const activeMapChests = s.chests.filter((chest) => chest.source === 'mapStart' || chest.source === 'mapPeriodic').length;
    if (
      activeMapChests >= this.chestPolicy.periodic.maximumActiveMapChests ||
      this.mapChestsSpawned >= this.chestPolicy.periodic.maximumMapChestsSpawnedPerMatch
    ) {
      this.periodicSpawnRemaining = 1;
      return;
    }
    const placement = this.chestSpawnDirector.periodicPlacement(s.tank, s.chests);
    if (!placement) {
      this.periodicSpawnRemaining = 1;
      return;
    }
    this.createChest('mapPeriodic', placement.x, placement.z, placement.y - 0.4);
    this.mapChestsSpawned++;
    this.telemetry.periodicMapChestsSpawned++;
    this.periodicSpawnRemaining = this.nextPeriodicDelay();
  }

  private nextPeriodicDelay(): number {
    if (!this.chestPolicy) return Number.POSITIVE_INFINITY;
    const periodic = this.chestPolicy.periodic;
    return periodic.intervalSeconds + (this.rng.stream('progression.chestPeriodicTiming')() * 2 - 1) * periodic.intervalJitterSeconds;
  }

  private updateActiveChestPeak(): void {
    this.telemetry.activeChestPeak = Math.max(this.telemetry.activeChestPeak, this.ctx.state.chests.length);
  }

  private captureTerminalChestTelemetry(): void {
    if (this.terminalTelemetryCaptured) return;
    this.terminalTelemetryCaptured = true;
    this.telemetry.unopenedChestsAtEnd = this.ctx.state.chests.filter((chest) => !chest.rewardResolved).length;
  }

  // ------------------------------------------------------------- chests
  spawnChest(source: TreasureChestSource | 'map', x: number, z: number): TreasureChestState {
    const normalizedSource: TreasureChestSource = source === 'map' ? 'mapStart' : source;
    if (!this.isEnabled) {
      // Disabled modes never register an active progression chest; the
      // detached object lets callers keep their API shape safely.
      return this.chests.makeChest(this.ctx.state.nextChestId++, normalizedSource, x, z, this.ctx.world.groundHeightAt(x, z));
    }
    return this.createChest(normalizedSource, x, z, this.ctx.world.groundHeightAt(x, z));
  }

  private createChest(source: TreasureChestSource, x: number, z: number, groundY: number): TreasureChestState {
    const s = this.ctx.state;
    const chest = this.chests.makeChest(
      s.nextChestId++,
      source,
      x,
      z,
      groundY,
      s.time,
      this.chestPolicy?.spawnAnimationSeconds ?? 0,
    );
    s.chests.push(chest);
    this.updateActiveChestPeak();
    return chest;
  }

  openChest(chestId: number, nowMs: number, tankId?: TankId): RelicRewardOffer | null {
    const s = this.ctx.state;
    if (!this.isEnabled) return null;
    const chest = s.chests.find((candidate) => candidate.id === chestId && candidate.lifecycle === 'closed');
    if (!chest) return null;
    // Nested chest claims stay serialized while any chest is opening or
    // revealing (atomic world reward flow).
    if (s.chests.some((c) => c.lifecycle === 'opening' || c.lifecycle === 'revealing')) {
      return null;
    }
    const claimant = tankId ?? s.fleet.tanks[0]?.id ?? 0;
    return this.claimChest(chest, nowMs, claimant);
  }

  private claimChest(chest: TreasureChestState, nowMs: number, tankId: TankId): RelicRewardOffer | null {
    const s = this.ctx.state;
    if (chest.lifecycle !== 'closed' || chest.rewardOffer || chest.rewardResolved) return null;
    chest.claimingTankId = tankId;

    const isFirstChest = s.teamProgression.treasureChestsOpened === 0;
    const rewardTarget = this.chests.rollRewardFor(
      isFirstChest,
      this.rng.stream('progression.relicRarity'),
      this.ctx.rules.firstTreasureContent!,
      this.ctx.rules.treasureRarityTableContent!,
    );
    const pool = this.ctx.rules.relicPoolIds
      .map((id) => this.ctx.rules.relicsById.get(id))
      .filter((r): r is NonNullable<typeof r> => r !== undefined);
    const tankInventory = this.inventoryFor(tankId);
    const eligible = pool.filter((relic) => tankInventory.canAcquire(relic));
    const candidates = eligible.filter((relic) =>
      rewardTarget.kind === 'fixedRelic'
        ? relic.id === rewardTarget.relicId
        : relic.rarity === rewardTarget.rarity,
    );
    // Deterministic reward fallback: preserve the requested fixed relic or
    // rarity whenever eligible, otherwise draw only from remaining eligible
    // content in canonical pool order. Maxed finite relics never re-enter.
    const pickPool = candidates.length > 0 ? candidates : eligible;
    if (pickPool.length === 0) return null;
    const relic = pickPool[Math.floor(this.rng.stream('progression.relicSelection')() * pickPool.length)];
    const requestedRarity =
      rewardTarget.kind === 'rarity'
        ? rewardTarget.rarity
        : (this.ctx.rules.relicsById.get(rewardTarget.relicId)?.rarity ?? relic.rarity);
    const offer: RelicRewardOffer = {
      offerId: `relic-offer-${s.matchId}-${chest.id}`,
      chestId: chest.id,
      candidates: [{ relicId: relic.id, rarity: relic.rarity }],
      selectionMode: 'automaticSingle',
      selectedIndex: 0,
      resolved: false,
    };
    chest.rewardOffer = offer;
    chest.rewardOfferId = offer.offerId;
    chest.lifecycle = 'opening';
    chest.openingStartedAtWallMs = nowMs;
    chest.fullyOpenAtWallMs = nowMs + (this.chestPolicy?.openAnimationSeconds ?? 0.65) * 1000;
    this.ctx.startRewardGuard?.(tankId, 'relic');
    this.telemetry.chestsClaimed++;
    this.telemetry.relicRarityResolutions.push({
      requestedRarity,
      resolvedRarity: relic.rarity,
      fallbackUsed: candidates.length === 0,
    });
    if (this.telemetry.timeToFirstChestClaim === null) this.telemetry.timeToFirstChestClaim = s.time;
    return offer;
  }

  private resolveChestOffer(chest: TreasureChestState, nowMs: number): RelicRollResult | null {
    const s = this.ctx.state;
    const offer = chest.rewardOffer;
    if (!offer || offer.resolved || chest.rewardResolved) return null;
    const selectedIndex = offer.selectedIndex ?? 0;
    const candidate = offer.candidates[selectedIndex];
    if (!candidate) return null;
    const relic = this.ctx.rules.relicsById.get(candidate.relicId);
    if (!relic) return null;

    offer.selectedIndex = selectedIndex;
    offer.resolved = true;
    chest.rewardResolved = true;
    this.chests.open(chest);
    const tankId = chest.claimingTankId ?? 0;
    const tankInventory = this.inventoryFor(tankId);
    const entity = s.fleet.tanks.find((t) => t.id === tankId);
    const acquisitionSequence = entity
      ? ++entity.relics.acquisitionSequence
      : ++s.teamProgression.relicAcquisitionSequence;
    const stackBefore = tankInventory.getStack(relic.id);
    const tankRules = this.tankRulesFor(tankId);
    const maxIntegrityBefore =
      tankRules?.resolve('tank.maxIntegrity') ??
      this.ctx.rules.resolver.resolve('tank.maxIntegrity');
    const acquire = tankInventory.add(relic);
    const roll: RelicRollResult = {
      acquisitionSequence,
      relicId: relic.id,
      rarity: relic.rarity,
      duplicateConverted: acquire.duplicateConverted,
      replacementXp: acquire.replacementXp,
      stackCountAfter: acquire.stackCount,
      tankId,
    };
    s.teamProgression.lastRelicResult = roll;
    // M09 compat mirror: the primary tank's inventory is also reflected in
    // the team projection so legacy tests/UI keep working.
    if (entity && s.fleet.tanks[0]?.id === tankId) {
      s.teamProgression.relicStacks = { ...entity.relics.stacks };
      s.teamProgression.relicAcquisitionSequence = entity.relics.acquisitionSequence;
      s.teamProgression.relicAcquisitionOrder = [...entity.relics.acquisitionOrder];
    }
    this.telemetry.relicsAcquired++;
    this.telemetry.rarityDistribution[relic.rarity] = (this.telemetry.rarityDistribution[relic.rarity] ?? 0) + 1;
    this.telemetry.relicDistribution[relic.id] = (this.telemetry.relicDistribution[relic.id] ?? 0) + 1;
    // F2: acquisition projects into the claimant tank resolver only.
    if (entity) {
      this.relicProjectorFor(tankId).reproject({ relicStacks: entity.relics.stacks });
    } else {
      this.projector.reproject(s.teamProgression);
    }
    if (acquire.stackCount > stackBefore) {
      const maxIntegrityAfter =
        tankRules?.resolve('tank.maxIntegrity') ??
        this.ctx.rules.resolver.resolve('tank.maxIntegrity');
      if (entity) {
        const repair = repairForMaxIntegrityGain(entity.body, maxIntegrityBefore, maxIntegrityAfter);
        if (repair.repaired > 0) {
          pushEvent(this.ctx, 'tankIntegrityGain', entity.body.x, entity.body.y + 2.25, entity.body.z, {
            value: repair.repaired,
            kind: 'maxIntegrityReward',
            deferUntilPlaying: this.ctx.state.matchFlow !== 'playing',
            tankId: entity.id,
          });
        }
      } else {
        applyMaxIntegrityRewardRepair(this.ctx, maxIntegrityBefore, maxIntegrityAfter);
      }
    }
    if (acquire.capabilityGranted) {
      this.ctx.eventBus.emit('progressionEvent', { type: 'progressionCapabilityChanged', capabilityId: relic.capabilityId });
    }
    this.ctx.eventBus.emit('progressionEvent', { type: 'relicAcquired', relicId: relic.id, rarity: relic.rarity, duplicateConverted: acquire.duplicateConverted });
    this.beginRelicReveal(roll, nowMs, chest, offer);
    return roll;
  }

  /** F3: start a per-tank passive relic reveal (never changes match flow). */
  private beginRelicReveal(
    result: RelicRollResult,
    nowMs: number,
    chest?: TreasureChestState,
    offer?: RelicRewardOffer,
  ): void {
    const s = this.ctx.state;
    if (chest) chest.lifecycle = 'revealing';
    const tankId = result.tankId ?? s.fleet.tanks[0]?.id ?? 0;
    const entity = s.fleet.tanks.find((t) => t.id === tankId);
    if (entity) {
      entity.progression.activeRelicReveal = {
        tankId,
        result,
        startedAtWallMs: nowMs,
        minimumDismissAtWallMs:
          nowMs +
          (this.chestPolicy?.relicRevealMinimumDisplaySeconds ?? 0.75) * 1000,
        autoDismissAtWallMs:
          nowMs +
          (this.chestPolicy?.relicRevealAutoDismissSeconds ?? 3.0) * 1000,
        dismissed: false,
        ...(chest ? { chestId: chest.id } : {}),
      };
    }
    // F3 legacy presentation mirror: the primary tank's reveal is mirrored
    // into the team selection adapter; the shared match flow never changes.
    if (s.fleet.tanks[0]?.id === tankId) {
      s.teamProgression.activeSelection = {
        offerId: `reveal-${result.acquisitionSequence}`,
        kind: 'relic',
        level: s.teamProgression.level,
        revealStartedAtWallMs: nowMs,
        continueAllowedAtWallMs: nowMs + (this.chestPolicy?.relicRevealMinimumDisplaySeconds ?? 0.75) * 1000,
        singlePlayerRelicAcknowledged: false,
        driverRelicAcknowledged: false,
        gunnerRelicAcknowledged: false,
        chestId: chest?.id,
        relicOffer: offer,
        relicResult: result,
        resolved: false,
        applied: true,
      };
    }
    this.ctx.eventBus.emit('progressionEvent', {
      type: 'relicRevealStarted',
      acquisitionSequence: result.acquisitionSequence,
      relicId: result.relicId,
      tankId,
    });
  }

  /**
   * F3 legacy adapter: optional dismissal after the minimum display time.
   * Role gating is gone; the reveal auto-dismisses authoritatively and no
   * acknowledgement is required.
   */
  acknowledgeProgressionRelic(
    role: SelectionRole,
    acquisitionSequence: number,
    requiredRoles: SelectionRole[],
    nowMs: number,
  ): { accepted: boolean; reason?: string; waitingFor?: SelectionRole[] } {
    if (!this.isEnabled) return { accepted: false, reason: 'disabled' };
    void role;
    void requiredRoles;
    const primary = this.ctx.state.fleet.tanks[0];
    const reveal = primary?.progression.activeRelicReveal;
    if (!primary || !reveal || reveal.dismissed) {
      return { accepted: false, reason: 'no_active_reveal' };
    }
    if (reveal.result.acquisitionSequence !== acquisitionSequence) {
      return { accepted: false, reason: 'sequence_mismatch' };
    }
    if (nowMs < reveal.minimumDismissAtWallMs) {
      return { accepted: false, reason: 'minimum_delay' };
    }
    this.dismissTankRelicReveal(primary.id, nowMs);
    return { accepted: true };
  }

  refreshRelicAcknowledgementGate(requiredRoles: SelectionRole[], nowMs: number): boolean {
    // F3: the reveal is passive; no connected-player gate is required.
    void requiredRoles;
    void nowMs;
    return false;
  }

  /** Backwards-compatible Single Player/test facade. */
  skipProgressionRelic(acquisitionSequence: number, nowMs: number): { accepted: boolean; reason?: string } {
    return this.acknowledgeProgressionRelic('single', acquisitionSequence, ['single'], nowMs);
  }

  private resolveRelicReveal(nowMs: number): boolean {
    const s = this.ctx.state;
    const active = s.teamProgression.activeSelection;
    if (!active || active.kind !== 'relic' || active.resolved) return false;
    if (s.matchFlow === 'clear' || s.matchFlow === 'gameOver' || s.phase === 'results') {
      s.teamProgression.activeSelection = null;
      s.teamProgression.pendingRelicResults = [];
      return false;
    }
    active.resolved = true;
    const chest = active.chestId === undefined ? undefined : s.chests.find((candidate) => candidate.id === active.chestId);
    if (chest && (chest.lifecycle === 'revealing' || chest.lifecycle === 'opening')) {
      chest.lifecycle = 'open';
      chest.fullyOpenStartedAtGameTime = s.time;
    }
    this.ctx.eventBus.emit('progressionEvent', {
      type: 'relicRevealResolved',
      acquisitionSequence: active.relicResult?.acquisitionSequence,
      relicId: active.relicResult?.relicId,
    });
    this.advanceProgressionFlow(nowMs);
    return true;
  }

  // ---------------------------------------------------------- rewards
  private onEntityKilled(payload: {
    enemy: { id: number; x: number; y: number; z: number };
    source: DamageSource;
    weaponId?: string;
    attribution?: import('../fleet/attribution').CombatAttribution;
  }): void {
    if (!this.isEnabled) return;
    const s = this.ctx.state;
    const enemy = s.enemies.find((e) => e.id === payload.enemy.id);
    if (!enemy || enemy.rewardResolved || enemy.monster?.chestRewardResolved) return;
    enemy.rewardResolved = true;
    const monster = enemy?.monster;
    if (monster) monster.chestRewardResolved = true;
    if (enemy.ownership?.rewardSuppressed) {
      if (monster) monster.xpAwarded = true;
      this.telemetry.rewardSuppressedKills++;
      this.registry.removeEnemy(payload.enemy.id);
      return;
    }
    const ownership = enemy.ownership;
    const rewardClass = normalizedEnemyClass(enemy);
    const isBoss = rewardClass === 'boss';
    const isLeader = !isBoss && isWaveLeader(enemy);
    const ownerPlayerId = payload.attribution?.sourcePlayerId ?? null;
    const ownerTankId = payload.attribution?.sourceTankId ?? null;
    // C3: sourceTankId determines progression ownership; sourcePlayerId is
    // retained for statistics. Legacy paths without a tank id map through
    // the credited player's assigned tank (documented adapter).
    const progressionTankId =
      ownerTankId ?? (ownerPlayerId !== null ? this.ownershipTankFor(ownerPlayerId) : null);

    if (monster) {
      if (!monster.xpAwarded) {
        monster.xpAwarded = true;
        const rewardsDef = this.ctx.rules.enemyXpRewards.get('enemyXpRewards.mainStage');
        const range = rewardsDef?.visualShardCounts[rewardClass] ?? [1, 1];
        const count = range[0] + (enemy!.id % (range[1] - range[0] + 1));
        if (progressionTankId !== null) {
          this.spawnXpBundle(
            monster.resolvedRewardXp,
            count,
            payload.enemy.x,
            payload.enemy.z,
            ownerPlayerId ?? undefined,
            progressionTankId,
          );
        }
      }
    } else {
      const def = this.ctx.rules.progressionContent!;
      const xp = def.enemyXpRewards[rewardClass] ?? def.enemyXpRewards.ambient;
      if (progressionTankId === null) {
        // Environment kills award no player XP (design 17.3).
        this.telemetry.xpMissed += xp;
      } else if (isLeader) {
        this.grantTankXp(progressionTankId, def.enemyXpRewards.elite, 'waveLeader', payload.enemy);
      } else if (isBoss) {
        this.grantTankXp(progressionTankId, def.enemyXpRewards.boss, 'boss', payload.enemy);
      } else {
        this.spawnXpShard(xp, payload.enemy.x, payload.enemy.z, ownerPlayerId ?? undefined, progressionTankId);
      }
    }

    if (isLeader && this.chestPolicy?.enemyDropRates.leaderGuaranteed) {
      const waveId = ownership?.waveId ?? -payload.enemy.id;
      const runtime = waveId >= 0 ? this.ctx.waves.waves.get(waveId) : undefined;
      const finalLeader = !runtime || runtime.state === 'complete';
      if (finalLeader && !this.leaderChestRewardedWaveIds.has(waveId)) {
        if (this.spawnRewardChest('waveClear', payload.enemy.x, payload.enemy.z, true)) {
          this.leaderChestRewardedWaveIds.add(waveId);
          this.telemetry.leaderChestsSpawned++;
        }
      }
      this.ctx.eventBus.emit('progressionEvent', {
        type: 'reward',
        payload: { kind: 'waveLeaderKilled', waveId: ownership?.waveId ?? undefined, leaderEnemyId: payload.enemy.id } satisfies ProgressionRewardEvent,
      });
    } else if (isBoss) {
      this.resolveRandomEnemyChest(rewardClass, payload.enemy.x, payload.enemy.z);
      this.ctx.eventBus.emit('progressionEvent', {
        type: 'reward',
        payload: { kind: 'bossKilled', bossEnemyId: payload.enemy.id } satisfies ProgressionRewardEvent,
      });
    } else {
      this.resolveRandomEnemyChest(rewardClass, payload.enemy.x, payload.enemy.z);
      this.ctx.eventBus.emit('progressionEvent', {
        type: 'reward',
        payload: {
          kind: 'enemyKilled',
          enemyId: payload.enemy.id,
          enemyDefinitionId: enemy?.defId,
          populationClass: rewardClass === 'elite' ? 'special' : rewardClass,
          waveId: ownership?.waveId ?? undefined,
          damageSource: payload.source,
        } satisfies ProgressionRewardEvent,
      });
    }
    this.dispatchTrigger({
      type: 'enemyKilled',
      enemyId: payload.enemy.id,
      source: payload.source,
      weaponId: payload.weaponId,
      sourceTankId: progressionTankId,
      sourcePlayerId: ownerPlayerId,
      targetTankId: null,
    });
    this.registry.removeEnemy(payload.enemy.id);
  }

  private resolveRandomEnemyChest(rewardClass: 'ambient' | 'wave' | 'elite' | 'boss', x: number, z: number): void {
    const rates = this.chestPolicy?.enemyDropRates;
    if (!rates) return;
    this.telemetry.enemyChestRollsByClass[rewardClass] = (this.telemetry.enemyChestRollsByClass[rewardClass] ?? 0) + 1;
    if (this.enemyChestRandom() >= rates[rewardClass]) return;
    if (!this.spawnRewardChest('enemyDrop', x, z)) return;
    this.telemetry.enemyChestDropsByClass[rewardClass] = (this.telemetry.enemyChestDropsByClass[rewardClass] ?? 0) + 1;
    this.telemetry.enemyDropChestsSpawned++;
  }

  private spawnRewardChest(source: 'enemyDrop' | 'waveClear', x: number, z: number, guaranteed = false): TreasureChestState | null {
    const placement = this.chestSpawnDirector?.enemyDropPlacement({ x, z }, this.ctx.state.chests, guaranteed);
    if (!placement) return null;
    return this.createChest(source, placement.x, placement.z, placement.y - 0.4);
  }

  private spawnXpShard(
    value: number,
    x: number,
    z: number,
    ownerPlayerId?: string,
    ownerTankId?: TankId | null,
  ): void {
    if (!this.isEnabled) return;
    const def = this.ctx.rules.progressionContent;
    if (!def || value <= 0) return;
    this.ctx.xpShards.spawn(Math.max(1, Math.round(value)), x, z, ownerPlayerId, ownerTankId);
  }

  /** Deterministic value-preserving visual bundle for monster kills. */
  private spawnXpBundle(
    value: number,
    count: number,
    x: number,
    z: number,
    ownerPlayerId?: string,
    ownerTankId?: TankId | null,
  ): void {
    if (!this.isEnabled || value <= 0 || count <= 0) return;
    const base = Math.floor(value / count);
    const remainder = value % count;
    for (let i = 0; i < count; i++) {
      const shardValue = base + (i < remainder ? 1 : 0);
      if (shardValue <= 0) continue;
      this.ctx.xpShards.spawn(
        shardValue,
        x + (i - (count - 1) / 2) * 0.8,
        z,
        ownerPlayerId,
        ownerTankId,
      );
    }
  }

  private onDamageApplied(payload: {
    targetId: number | string;
    targetKind: string;
    amount: number;
    source: DamageSource;
    weaponId?: string;
    attribution?: import('../fleet/attribution').CombatAttribution;
  }): void {
    if (!this.isEnabled) return;
    this.dispatchTrigger({
      type: 'damageApplied',
      targetId: payload.targetId,
      targetKind: payload.targetKind,
      amount: payload.amount,
      source: payload.source,
      weaponId: payload.weaponId,
      sourceTankId: payload.attribution?.sourceTankId ?? null,
      sourcePlayerId: payload.attribution?.sourcePlayerId ?? null,
      targetTankId: null,
    });
  }

  private onWaveEvent(payload: { type: string; waveId: number }): void {
    if (!this.isEnabled) return;
    // Purge is cleanup, not a semantic wave-clear relic trigger.
    void payload;
  }

  private onStageEvent(payload: StageEvent): void {
    if (!this.isEnabled || payload.type !== 'waveCleared' || payload.waveId === undefined) return;
    this.dispatchWaveCleared(payload.waveId);
  }

  private dispatchWaveCleared(waveId: number): void {
    if (this.clearedWaveTriggerIds.has(waveId)) return;
    this.clearedWaveTriggerIds.add(waveId);
    this.dispatchTrigger({ type: 'waveCleared', waveId, sourceTankId: null, sourcePlayerId: null, targetTankId: null });
  }

  // ---------------------------------------------------------- triggers
  private dispatchTrigger(event: RelicTriggerEvent): void {
    if (!this.isEnabled) return;
    const s = this.ctx.state;
    // F2: route by explicit scope — never iterate every tank for a
    // source-owned or target-owned event.
    if (event.type !== 'waveCleared') {
      const ownerTankId =
        event.type === 'wipeout' ? event.targetTankId : event.sourceTankId;
      if (ownerTankId !== null) {
        const entity = s.fleet.tanks.find((t) => t.id === ownerTankId);
        if (entity) {
          const stacks =
            Object.keys(entity.relics.stacks).length > 0
              ? entity.relics.stacks
              : s.fleet.tanks.length === 1
                ? s.teamProgression.relicStacks // F2 legacy single-tank adapter
                : entity.relics.stacks;
          this.dispatchRelicStacks(event, stacks, entity.id);
          return;
        }
      }
      if (s.fleet.tanks.length === 1) {
        // F2 legacy adapter: classic single-player events without explicit
        // identity resolve to the sole tank with explicit tank context.
        const primary = s.fleet.tanks[0];
        const stacks =
          Object.keys(primary.relics.stacks).length > 0
            ? primary.relics.stacks
            : s.teamProgression.relicStacks;
        this.dispatchRelicStacks(
          {
            ...event,
            sourceTankId: primary.id,
            targetTankId: primary.id,
            sourcePlayerId: event.sourcePlayerId ?? null,
          },
          stacks,
          primary.id,
        );
        return;
      }
      this.dispatchRelicStacks(event, s.teamProgression.relicStacks, undefined);
      return;
    }
    // Intentional fleet-wide events (wave/stage clear): each tank executes
    // its own inventory exactly once.
    let dispatchedAny = false;
    for (const entity of s.fleet.tanks) {
      if (Object.keys(entity.relics.stacks).length === 0) continue;
      dispatchedAny = true;
      if (entity.relics.stacks['relic.safe_haven'] > 0) {
        this.lastSafeHavenWaveIdByTank.set(entity.id, event.type === 'waveCleared' ? event.waveId : null);
      }
      this.dispatchRelicStacks(
        { ...event, sourceTankId: entity.id, targetTankId: entity.id },
        entity.relics.stacks,
        entity.id,
      );
    }
    if (!dispatchedAny) {
      if (s.fleet.tanks.length === 1) {
        const primary = s.fleet.tanks[0];
        if (s.teamProgression.relicStacks['relic.safe_haven'] > 0) {
          this.lastSafeHavenWaveIdByTank.set(primary.id, event.type === 'waveCleared' ? event.waveId : null);
        }
        this.dispatchRelicStacks(
          { ...event, sourceTankId: primary.id, targetTankId: primary.id },
          s.teamProgression.relicStacks,
          primary.id,
        );
        return;
      }
      this.dispatchRelicStacks(event, s.teamProgression.relicStacks, undefined);
    }
  }

  private dispatchRelicStacks(
    event: RelicTriggerEvent,
    stacks: Record<string, number>,
    tankId: number | undefined,
  ): void {
    const s = this.ctx.state;
    for (const [relicId, stackCount] of Object.entries(stacks)) {
      if (stackCount <= 0) continue;
      const relic = this.ctx.rules.relicsById.get(relicId);
      if (!relic) continue;
      for (const effect of relic.effects) {
        const template = this.ctx.rules.relicEffectTemplatesById.get(effect.templateId);
        if (!template) continue;
        const handler = this.registry.resolve(template.effectType);
        if (!handler) continue;
        handler.handle(
          event,
          this.ctx,
          relic,
          stackCount,
          resolveRelicEffectParameters(template, effect),
          this.telemetry,
        );
      }
    }
  }

  notifyCannonFired(tankId?: number): void {
    if (!this.isEnabled) return;
    this.dispatchTrigger({
      type: 'cannonFired',
      ...this.eventIdentity(tankId ?? null),
    });
  }

  notifyDash(): void {
    if (!this.isEnabled) return;
  }

  notifyDashHit(enemyId: number, tankId?: number): void {
    if (!this.isEnabled) return;
    this.dispatchTrigger({
      type: 'dashHit',
      enemyId,
      ...this.eventIdentity(tankId ?? null, 'driver'),
    });
  }

  notifyLanded(
    event: Omit<
      Extract<RelicTriggerEvent, { type: 'landed' }>,
      'type' | 'sourceTankId' | 'sourcePlayerId' | 'targetTankId'
    >,
    tankId?: number,
  ): boolean {
    if (!this.isEnabled) return false;
    const eventStart = this.ctx.events.length;
    this.dispatchTrigger({
      type: 'landed',
      ...event,
      ...this.eventIdentity(tankId ?? null),
    });
    return this.ctx.events.slice(eventStart).some((candidate) => candidate.type === 'groundPoundImpact');
  }

  notifyAirborneTick(dt: number, grounded: boolean, tankId?: number): void {
    if (!this.isEnabled) return;
    if (!grounded) {
      this.dispatchTrigger({
        type: 'airborneTick',
        dt,
        ...this.eventIdentity(tankId ?? null),
      });
    }
  }

  notifyWipeout(tankId?: number): void {
    if (!this.isEnabled) return;
    this.dispatchTrigger({
      type: 'wipeout',
      sourceTankId: null,
      sourcePlayerId: null,
      targetTankId: tankId ?? null,
    });
  }

  notifyWaveCleared(waveId: number): void {
    if (!this.isEnabled) return;
    this.dispatchWaveCleared(waveId);
  }

  notifyCannonHit(enemyId: number, tankId?: number): void {
    if (!this.isEnabled) return;
    this.dispatchTrigger({
      type: 'cannonHit',
      enemyId,
      ...this.eventIdentity(tankId ?? null),
    });
  }

  /** F2: explicit source identity for trigger events. */
  private eventIdentity(
    tankId: TankId | null,
    station: 'gunner' | 'driver' = 'gunner',
  ): { sourceTankId: TankId | null; sourcePlayerId: PlayerId | null; targetTankId: null } {
    const ownership = tankId !== null ? this.ctx.ownershipFor(tankId) : null;
    return {
      sourceTankId: tankId,
      sourcePlayerId:
        tankId !== null
          ? station === 'gunner'
            ? ownership!.gunnerPlayerId
            : ownership!.driverPlayerId
          : null,
      targetTankId: null,
    };
  }

  // ------------------------------------------------------------ damage
  modifyEnemyDamage(
    amount: number,
    source: DamageSource,
    ctx2: { enemy: EnemyState; weaponId?: string; tankId?: number },
  ): number {
    if (!this.isEnabled) return amount;
    // F1: weapon damage already resolves through the firing tank's rules
    // (including its archetype factor exactly once). Only relic/conditional
    // multipliers are applied here.
    return amount * this.weaponDamageMultiplier(amount, source, ctx2, ctx2.tankId);
  }

  private weaponDamageMultiplier(
    amount: number,
    source: DamageSource,
    ctx2: { enemy: EnemyState; weaponId?: string },
    tankId?: number,
  ): number {
    const entity =
      tankId !== undefined && tankId !== null
        ? this.ctx.state.fleet.tanks.find((t) => t.id === tankId)
        : undefined;
    const m = entity
      ? this.relicProjectorFor(entity.id).reproject({ relicStacks: entity.relics.stacks })
      : this.projector.reproject(this.ctx.state.teamProgression);
    let multiplier = 1 + m.outgoingPercent / 100;
    const body = entity?.body ?? this.ctx.state.tank;
    if (!body.grounded && isGunnerWeaponDamage(source)) {
      multiplier *= 1 + m.airbornePercent / 100;
    }
    const cls = normalizedEnemyClass(ctx2.enemy);
    const isEliteOrBoss = cls === 'elite' || cls === 'boss' || isWaveLeader(ctx2.enemy);
    if (isEliteOrBoss) multiplier *= 1 + m.eliteBossPercent / 100;
    const maxIntegrity = entity
      ? this.tankRulesFor(entity.id)?.resolve('tank.maxIntegrity') ?? this.ctx.rules.resolver.resolve('tank.maxIntegrity')
      : this.ctx.rules.resolver.resolve('tank.maxIntegrity');
    if (body.integrity / Math.max(1, maxIntegrity) <= 0.3) {
      multiplier *= 1 + m.lastResortPercent / 100;
    }
    const debuff = this.registry.debuffFor(ctx2.enemy.id, this.ctx.state.time);
    multiplier *= 1 + debuff.vulnPercent / 100;
    void ctx2.weaponId;
    return multiplier;
  }

  modifyTankDamage(amount: number, source: DamageSource, targetTankId?: number): number {
    if (!this.isEnabled) return amount;
    const entity =
      targetTankId !== undefined && targetTankId !== null
        ? this.ctx.state.fleet.tanks.find((t) => t.id === targetTankId)
        : undefined;
    const t = entity?.body ?? this.ctx.state.tank;
    const inventory = entity ? this.inventoryFor(entity.id) : this.inventory;
    if (inventory.has('relic.phase_dash') && t.dashState !== undefined && t.dashState !== 'inactive') return 0;
    const m = entity
      ? this.relicProjectorFor(entity.id).reproject({ relicStacks: entity.relics.stacks })
      : this.projector.reproject(this.ctx.state.teamProgression);
    let multiplier = Math.max(0, 1 - m.incomingPercent / 100);
    if (isCannonSelfDamage(source)) multiplier *= Math.max(0, 1 - m.cannonSelfPercent / 100);
    const speed = Math.hypot(t.vx, t.vz);
    const maxSpeed = entity
      ? this.tankRulesFor(entity.id)?.resolve('tank.forwardSpeed') ?? this.ctx.rules.resolver.resolve('tank.forwardSpeed')
      : this.ctx.rules.resolver.resolve('tank.forwardSpeed');
    if (speed >= maxSpeed) multiplier *= Math.max(0, 1 - m.momentumPercent / 100);
    const maxIntegrity = entity
      ? this.tankRulesFor(entity.id)?.resolve('tank.maxIntegrity') ?? this.ctx.rules.resolver.resolve('tank.maxIntegrity')
      : this.ctx.rules.resolver.resolve('tank.maxIntegrity');
    const ratio = t.integrity / Math.max(1, maxIntegrity);
    if (ratio <= 0.5) multiplier *= Math.max(0, 1 - m.ironWillPercent / 100);
    return Math.max(0, amount * multiplier);
  }

  enemySpeedMultiplier(e: EnemyState): number {
    if (!this.isEnabled) return 1;
    const d = this.registry.debuffFor(e.id, this.ctx.state.time);
    return Math.max(0, 1 - d.speedPercent / 100);
  }

  // --------------------------------------------------------- roadkill
  roadkillParams() {
    if (!this.isEnabled) return null;
    const relic = this.ctx.rules.relicsById.get('relic.roadkill');
    if (!relic) return null;
    const stacks = this.inventory.getStack('relic.roadkill');
    if (stacks <= 0) return null;
    const effect = relic.effects.find((e) => e.templateId === 'relicEffect.roadkill');
    const template = effect ? this.ctx.rules.relicEffectTemplatesById.get(effect.templateId) : undefined;
    if (!effect || !template) return null;
    const params = resolveRelicEffectParameters(template, effect);
    return {
      capability: 'tank.roadkillContact',
      stacks,
      minimumSpeedRatio: params.minimumSpeedRatio as number,
      baseDamageCoefficient: params.baseDamageCoefficient as number,
      coefficientPerAdditionalStack: params.coefficientPerAdditionalStack as number,
      perTargetCooldownSeconds: params.perTargetCooldownSeconds as number,
      knockbackCoefficient: params.knockbackCoefficient as number,
    };
  }

  recordRoadkill(speed: number, maxSpeed: number, damage: number): void {
    if (!this.isEnabled) return;
    this.telemetry.roadkillHits++;
    this.lastRoadkill = { speed, maxSpeed, ratio: speed / Math.max(0.001, maxSpeed), damage };
  }

  recordRoadkillKill(): void {
    if (!this.isEnabled) return;
    this.telemetry.roadkillKills++;
  }

  twinShellCooldownMultiplier(tankId?: number): number {
    if (!this.isEnabled) return 1;
    const relic = this.ctx.rules.relicsById.get('relic.twin_shell');
    if (!relic || this.twinShellAdditionalShots(tankId) <= 0) return 1;
    const effect = relic.effects.find((e) => e.templateId === 'relicEffect.twinShell');
    const template = effect ? this.ctx.rules.relicEffectTemplatesById.get(effect.templateId) : undefined;
    const params = effect && template ? resolveRelicEffectParameters(template, effect) : undefined;
    return (params?.cooldownMultiplier as number) ?? 1;
  }

  /** Every TWIN SHELL stack adds one follow-up Cannon projectile. */
  twinShellAdditionalShots(tankId?: number): number {
    if (!this.isEnabled) return 0;
    const inventory = tankId !== undefined ? this.inventoryFor(tankId) : this.inventory;
    const tankStacks = Math.max(0, Math.floor(inventory.getStack('relic.twin_shell')));
    if (tankStacks > 0 || tankId === undefined) return tankStacks;
    // Legacy team-mirror fallback for classic single-player tests/debug.
    return Math.max(0, Math.floor(this.inventory.getStack('relic.twin_shell')));
  }

  get hasTwinShell(): boolean {
    return this.twinShellAdditionalShots() > 0;
  }

  /** Reproject relic stat aggregates (tests/debug). */
  projectionRefresh(): void {
    this.projector.reproject(this.ctx.state.teamProgression);
    this.mirrorTeamRelicStacksToPrimaryTank();
    // C6: reproject every tank's relic stacks into its own resolver.
    for (const entity of this.ctx.state.fleet.tanks) {
      this.relicProjectorFor(entity.id).reproject({ relicStacks: entity.relics.stacks });
    }
  }

  /**
   * F1 legacy adapter (classic single-player only): when the primary tank
   * has no relic inventory of its own, seed it from the team relic mirror so
   * legacy tests/UI resolve through the authoritative tank resolver. This is
   * explicitly named and is removed when the team mirror is deleted (F6).
   */
  private mirrorTeamRelicStacksToPrimaryTank(): void {
    const s = this.ctx.state;
    if (s.fleet.tanks.length !== 1) return;
    const primary = s.fleet.tanks[0];
    if (primary.relics.stacks && Object.keys(primary.relics.stacks).length > 0) return;
    primary.relics.stacks = { ...s.teamProgression.relicStacks };
  }

  /** C6: per-tank relic projector bound to the tank resolver. */
  private relicProjectorFor(tankId: TankId): RelicStatProjector {
    let projector = this.tankProjectors.get(tankId);
    if (!projector) {
      const sink = this.tankRulesFor(tankId) ?? this.ctx.rules;
      projector = new RelicStatProjector(
        sink,
        this.ctx.rules.relicsById,
        this.ctx.rules.relicEffectTemplatesById,
      );
      this.tankProjectors.set(tankId, projector);
    }
    return projector;
  }

  /**
   * Debug-only direct relic acquisition. The caller owns the debug-mode gate;
   * this method still uses inventory limits, capability grants, projection,
   * and max-integrity repair so the resulting build behaves like a real one.
   */
  debugAcquireRelic(relicId: string): ProgressionDebugActionResult {
    if (!this.isEnabled) return { accepted: false, reason: 'disabled' };
    const relic = this.ctx.rules.relicsById.get(relicId);
    if (!relic) return { accepted: false, reason: 'unknown_relic' };
    const stackBefore = this.inventory.getStack(relicId);
    if (!this.inventory.canAcquire(relic)) {
      return { accepted: false, reason: 'maximum_stacks', stackCount: stackBefore };
    }
    const maxIntegrityBefore = this.ctx.rules.resolver.resolve('tank.maxIntegrity');
    const acquire = this.inventory.add(relic);
    this.projector.reproject(this.ctx.state.teamProgression);
    const maxIntegrityAfter = this.ctx.rules.resolver.resolve('tank.maxIntegrity');
    applyMaxIntegrityRewardRepair(this.ctx, maxIntegrityBefore, maxIntegrityAfter);
    this.telemetry.relicsAcquired++;
    this.telemetry.rarityDistribution[relic.rarity] = (this.telemetry.rarityDistribution[relic.rarity] ?? 0) + 1;
    this.telemetry.relicDistribution[relic.id] = (this.telemetry.relicDistribution[relic.id] ?? 0) + 1;
    if (acquire.capabilityGranted) {
      this.ctx.eventBus.emit('progressionEvent', {
        type: 'progressionCapabilityChanged',
        capabilityId: relic.capabilityId,
      });
    }
    this.ctx.eventBus.emit('progressionEvent', {
      type: 'relicAcquired',
      relicId: relic.id,
      rarity: relic.rarity,
      duplicateConverted: false,
    });
    return { accepted: true, stackCount: acquire.stackCount };
  }

  /** Apply the midpoint value of an authored upgrade rarity without opening a reward flow. */
  debugApplyUpgrade(categoryId: string, rarity: UpgradeCard['rarity']): ProgressionDebugActionResult {
    if (!this.isEnabled) return { accepted: false, reason: 'disabled' };
    const category = this.ctx.rules.upgradeCategories.get(categoryId);
    if (!category) return { accepted: false, reason: 'unknown_upgrade' };
    const effects = rollUpgradeEffects(category, rarity, () => 0.5);
    const card: UpgradeCard = {
      cardId: `debug-${++this.debugUpgradeSequence}`,
      categoryId,
      rarity,
      rolledEffects: effects,
    };
    const maxIntegrityBefore = this.ctx.rules.resolver.resolve('tank.maxIntegrity');
    applyUpgradeCard(
      this.ctx.rules,
      `debug-${this.debugUpgradeSequence}`,
      card,
      this.telemetry,
      this.ctx.state.teamProgression.levelUpgradeSummary,
    );
    const maxIntegrityAfter = this.ctx.rules.resolver.resolve('tank.maxIntegrity');
    applyMaxIntegrityRewardRepair(this.ctx, maxIntegrityBefore, maxIntegrityAfter);
    return { accepted: true, effects };
  }

  debugState(): ProgressionDebugState {
    const s = this.ctx.state;
    const t = s.tank;
    const maxSpeed = this.ctx.rules.resolver.resolve('tank.forwardSpeed');
    const roadkill = this.roadkillParams();
    return {
      flow: s.matchFlow,
      stagePhase: this.ctx.stage.state.phase,
      team: {
        level: s.teamProgression.level,
        currentXp: s.teamProgression.currentXp,
        xpForNextLevel: s.teamProgression.xpForNextLevel,
        pendingLevelUps: s.teamProgression.pendingLevelUps,
      },
      activeOfferId: s.teamProgression.activeSelection?.offerId ?? null,
      driverReady: s.teamProgression.activeSelection?.driverSelection !== undefined,
      gunnerReady: s.teamProgression.activeSelection?.gunnerSelection !== undefined,
      timeoutMs: s.teamProgression.activeSelection
        ? Math.max(0, (s.teamProgression.activeSelection.expiresAtWallMs ?? Date.now()) - Date.now())
        : 0,
      chestsOpened: s.teamProgression.treasureChestsOpened,
      relicStacks: { ...s.teamProgression.relicStacks },
      damageModifiers: this.projector.reproject(s.teamProgression),
      roadkill: {
        capability: this.capabilitiesFor(0).has('tank.roadkillContact'),
        speed: Math.hypot(t.vx, t.vz),
        maxSpeed,
        ratio: Math.hypot(t.vx, t.vz) / Math.max(0.001, maxSpeed),
        threshold: roadkill?.minimumSpeedRatio ?? 1,
        lastDamage: this.lastRoadkill.damage,
      },
      capabilitySources: this.capabilitiesFor(0).debugSources(),
      movement: {
        grounded: t.grounded,
        extraJumpsRemaining: t.airJumpsRemaining ?? 0,
        airDashReuseRemaining: t.airDashReuseRemaining ?? 0,
        dashState: t.dashState ?? 'inactive',
        phaseDashInvulnerable: this.inventory.has('relic.phase_dash') && t.dashState !== undefined && t.dashState !== 'inactive',
      },
      triggers: {
        phoenixConsumed: this.registry.wasConsumed('relic.phoenix_core', 0),
        safeHavenLastWaveId: this.lastSafeHavenWaveIdByTank.get(0) ?? null,
        activeEnemyDebuffs: this.registry.size(),
        aerialMasterEligible: this.inventory.has('relic.aerial_master') && !t.grounded,
      },
      lastRelicResult: s.teamProgression.lastRelicResult
        ? {
            acquisitionSequence: s.teamProgression.lastRelicResult.acquisitionSequence,
            relicId: s.teamProgression.lastRelicResult.relicId,
            duplicateConverted: s.teamProgression.lastRelicResult.duplicateConverted,
            replacementXp: s.teamProgression.lastRelicResult.replacementXp,
          }
        : null,
    };
  }
}

function emptyCurve(): LevelCurveDefinition {
  return { id: 'levelCurve.empty', label: 'Empty', thresholds: [20], overflowRule: 'cap' as const, behaviors: [] };
}

function setRelicAcknowledged(active: ProgressionSelectionState, role: SelectionRole): void {
  if (role === 'single') active.singlePlayerRelicAcknowledged = true;
  else if (role === 'driver') active.driverRelicAcknowledged = true;
  else active.gunnerRelicAcknowledged = true;
}

function isRelicAcknowledged(active: ProgressionSelectionState, role: SelectionRole): boolean {
  if (role === 'single') return active.singlePlayerRelicAcknowledged === true;
  if (role === 'driver') return active.driverRelicAcknowledged === true;
  return active.gunnerRelicAcknowledged === true;
}
