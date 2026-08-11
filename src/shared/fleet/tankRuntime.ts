/**
 * Per-tank authoritative runtime (Fleet Expansion M03).
 *
 * Every fleet tank owns its body/turret state, input streams, weapon system,
 * loadout, fall tracking, and per-tank resolved rules. Shared systems
 * (enemies, horde, projectiles, stage) remain match-level; no tank runtime
 * duplicates the world.
 */
import { clamp, dist2, wrapAngle } from '../math';
import { stepTankKinematics, type TankKinematicState } from '../sim/tankKinematics';
import type { SystemContext } from '../sim/systems/systemContext';
import type { TankEntityState } from './state';
import { TankRulesRuntime } from './tankRules';
import type { TankId } from './ownership';
import { AuthoritativeFallTracker, classifyLandingTier } from '../sim/landingMetrics';
import { LoadoutRuntime } from '../weapons/loadoutRuntime';
import { WeaponSystem } from '../weapons/weaponSystem';
import { recordOp } from '../sim/opLog';
import { TANK_STAT_IDS } from '../stats/statIds';
import type { GameConfig } from '../config';
import type { GunnerActionType } from '../net/protocol';
import type {
  DriverInput,
  EnemyState,
  GunnerInput,
  SimEvent,
} from '../types';

export interface TankRuntimeHooks {
  /** Production matches end when the only tank is destroyed. */
  onTankDestroyed(): void;
}

/**
 * One authoritative tank entity plus everything the tank alone owns. The
 * shared `SystemContext` supplies match-level systems; this class never
 * holds a second copy of the world or enemy simulation.
 */
export class TankRuntime {
  readonly tankId: TankId;
  readonly entity: TankEntityState;
  readonly rules: TankRulesRuntime;
  readonly loadout: LoadoutRuntime;
  readonly weaponSystem: WeaponSystem;
  /** Per-tank resolved game config (archetype factors applied). */
  private readonly tankCfg: GameConfig;
  /** C1: per-tank acknowledgement state (never match-global). */
  private lastDriverInputSeq = 0;
  private lastGunnerInputSeq = 0;
  private lastActionSeq = 0;

  private driverInput: DriverInput = { throttle: 0, steer: 0, dashPressed: false, jumpPressed: false };
  private driverEdgesPending: { dash: boolean; jump: boolean } = { dash: false, jump: false };
  private driverEdgesConsumed = true;
  private gunnerInput: GunnerInput = { aimYaw: Math.PI / 2, aimPitch: 0.05, primary: false, secondary: false };
  private gunnerEdgeLatches: {
    mgStart: boolean;
    mgStop: boolean;
    secondaryPressed: boolean;
    secondaryReleased: boolean;
  } = {
    mgStart: false,
    mgStop: false,
    secondaryPressed: false,
    secondaryReleased: false,
  };
  private readonly fallTracker: AuthoritativeFallTracker;
  private readonly hooks: TankRuntimeHooks;

  constructor(
    private readonly ctx: SystemContext,
    entity: TankEntityState,
    rules: TankRulesRuntime,
    hooks: TankRuntimeHooks,
  ) {
    this.tankId = entity.id;
    this.entity = entity;
    this.rules = rules;
    this.hooks = hooks;
    this.fallTracker = new AuthoritativeFallTracker(entity.body.grounded, entity.body.y);
    this.loadout = new LoadoutRuntime(ctx.rules.weapons, rules.selectedLoadoutDefinition);
    this.weaponSystem = new WeaponSystem(ctx, this.loadout, entity, rules);
    const tank = { ...ctx.rules.config.tank } as Record<string, unknown>;
    for (const statId of TANK_STAT_IDS) {
      const key = statId.slice('tank.'.length);
      if (key in tank) tank[key] = rules.resolve(statId);
    }
    this.tankCfg = { ...ctx.rules.config, tank: tank as unknown as GameConfig['tank'] };
  }

  get body() {
    return this.entity.body;
  }

  get turret() {
    return this.entity.turret;
  }

  getDriverInput(): DriverInput {
    return { ...this.driverInput };
  }

  getGunnerInput(): GunnerInput {
    return { ...this.gunnerInput };
  }

  setDriverInput(input: DriverInput, seq?: number) {
    if (
      this.ctx.progression.isEnabled &&
      (this.ctx.state.matchFlow === 'clear' ||
        this.ctx.state.matchFlow === 'gameOver' ||
        this.ctx.state.phase === 'results')
    ) {
      return;
    }
    if (seq !== undefined && seq > this.lastDriverInputSeq) {
      this.lastDriverInputSeq = seq;
      this.ctx.opState.lastDriverInputSeq = Math.max(this.ctx.opState.lastDriverInputSeq, seq);
      recordOp(this.ctx.opState, 'd', seq, {
        tankId: this.tankId,
        playerId: this.ctx.ownershipFor(this.tankId).driverPlayerId ?? undefined,
      });
    }
    this.driverInput = input;
    if (!this.driverEdgesConsumed) {
      this.driverEdgesPending = {
        dash: this.driverEdgesPending.dash || input.dashPressed,
        jump: this.driverEdgesPending.jump || input.jumpPressed,
      };
    } else {
      this.driverEdgesPending = { dash: input.dashPressed, jump: input.jumpPressed };
      this.driverEdgesConsumed = false;
    }
  }

  setGunnerInput(input: GunnerInput, seq?: number) {
    if (
      this.ctx.progression.isEnabled &&
      (this.ctx.state.matchFlow === 'clear' ||
        this.ctx.state.matchFlow === 'gameOver' ||
        this.ctx.state.phase === 'results')
    ) {
      return;
    }
    if (seq !== undefined && seq > this.lastGunnerInputSeq) {
      this.lastGunnerInputSeq = seq;
      this.ctx.opState.lastGunnerInputSeq = Math.max(this.ctx.opState.lastGunnerInputSeq, seq);
    }
    this.gunnerInput = input;
  }

  /**
   * Apply a discrete Gunner action edge immediately (before the next sim
   * step). The weapon system converts the held state into exact firings.
   */
  applyGunnerAction(
    action: GunnerActionType,
    seq?: number,
    aim?: { aimYaw?: number; aimPitch?: number },
  ): { accepted: boolean; reason?: string } {
    if (
      this.ctx.progression.isEnabled &&
      (this.ctx.state.matchFlow === 'clear' ||
        this.ctx.state.matchFlow === 'gameOver' ||
        this.ctx.state.phase === 'results')
    ) {
      return { accepted: false, reason: 'paused' };
    }
    const t = this.entity.body;
    const tur = this.entity.turret;
    if (t.deadT > 0) return { accepted: false, reason: 'dead' };
    if (seq !== undefined && seq > this.lastActionSeq) this.lastActionSeq = seq;
    const aimYaw = aim?.aimYaw;
    const aimPitch = aim?.aimPitch;
    if (
      typeof aimYaw === 'number' &&
      typeof aimPitch === 'number' &&
      Number.isFinite(aimYaw) &&
      Number.isFinite(aimPitch)
    ) {
      const limits = this.rules.selectedLoadoutDefinition.turret;
      this.gunnerInput.aimYaw = wrapAngle(aimYaw);
      this.gunnerInput.aimPitch = clamp(aimPitch, limits.minPitch, limits.maxPitch);
    }
    switch (action) {
      case 'secondaryPressed':
        if (tur.cannonCooldown > 0) return { accepted: false, reason: 'cooldown' };
        this.gunnerInput.secondary = true;
        this.gunnerEdgeLatches.secondaryPressed = true;
        this.weaponSystem.setPendingActionSeq(seq);
        return { accepted: true };
      case 'mgStart':
        this.gunnerInput.primary = true;
        this.gunnerEdgeLatches.mgStart = true;
        this.weaponSystem.setPendingActionSeq(seq);
        return { accepted: true };
      case 'mgStop':
        this.gunnerInput.primary = false;
        this.gunnerEdgeLatches.mgStop = true;
        return { accepted: true };
      case 'secondaryReleased':
        if (!tur.cannonHeld) return { accepted: false, reason: 'not_held' };
        this.gunnerInput.secondary = false;
        this.gunnerEdgeLatches.secondaryReleased = true;
        this.weaponSystem.setPendingActionSeq(seq);
        return { accepted: true };
    }
  }

  clearInputs(): void {
    this.clearDriverInput();
    this.gunnerInput = {
      aimYaw: this.gunnerInput.aimYaw,
      aimPitch: this.gunnerInput.aimPitch,
      primary: false,
      secondary: false,
    };
    this.weaponSystem.clearActions();
  }

  clearDriverInput(): void {
    this.driverInput = { throttle: 0, steer: 0, dashPressed: false, jumpPressed: false };
    this.driverEdgesPending = { dash: false, jump: false };
    this.driverEdgesConsumed = true;
  }

  clearGunnerInput(): void {
    this.gunnerInput = {
      aimYaw: this.gunnerInput.aimYaw,
      aimPitch: this.gunnerInput.aimPitch,
      primary: false,
      secondary: false,
    };
    this.gunnerEdgeLatches = {
      mgStart: false,
      mgStop: false,
      secondaryPressed: false,
      secondaryReleased: false,
    };
    this.weaponSystem.clearActions();
  }

  /** C1: local acknowledgement state for this tank. */
  ackState(): { tankId: number; driverInputSeq: number; gunnerInputSeq: number; actionSeq: number } {
    return {
      tankId: this.tankId,
      driverInputSeq: this.lastDriverInputSeq,
      gunnerInputSeq: this.lastGunnerInputSeq,
      actionSeq: this.lastActionSeq,
    };
  }

  /** Authority initialization/teleport seam: synchronize without fabricating a landing. */
  resetFallTrackingFromAuthority(): void {
    const tank = this.entity.body;
    this.fallTracker.reset(tank.grounded, tank.y);
  }

  /**
   * One authoritative tank step: consume driver edges, integrate kinematics,
   * and advance the per-tank weapon system. Exact legacy step order is
   * preserved.
   */
  stepTank(dt: number): void {
    const t = this.entity.body;
    // F1: expire timed tank-local modifiers (relic buffs etc.) each step;
    // the tank resolver owns its own timed state.
    this.rules.updateTimedModifiers(dt);
    const edges = this.driverEdgesConsumed
      ? { dash: false, jump: false }
      : this.driverEdgesPending;
    this.driverEdgesConsumed = true;
    if (t.deadT > 0) {
      t.deadT -= dt;
      // C8: disabled/repair lifecycle state (bounded return flow).
      this.entity.disabled = true;
      this.entity.repairRemaining = Math.max(0, t.deadT);
      if (t.deadT <= 0) {
        if (this.ctx.rules.packId !== 'legacy' && this.ctx.rules.hordeDirector?.enforceStage === true) {
          this.hooks.onTankDestroyed();
          if (
            this.ctx.state.phase === 'results' ||
            this.ctx.state.matchFlow === 'gameOver' ||
            this.ctx.state.matchFlow === 'clear'
          ) {
            return;
          }
        }
        this.respawn();
        this.entity.disabled = false;
        this.entity.repairRemaining = 0;
      }
      return;
    }
    if (t.shieldedT > 0) t.shieldedT -= dt;
    const speed = Math.hypot(t.vx, t.vz);
    const previousY = t.y;
    const preLandingVy = t.vy;
    const hits = stepTankKinematics(
      t as unknown as TankKinematicState,
      {
        throttle: this.driverInput.throttle,
        steer: this.driverInput.steer,
        dashPressed: edges.dash,
        jumpPressed: edges.jump,
      },
      this.tankCfg,
      this.ctx.rules.matchConfig,
      dt,
      {
        onRampLaunch: () =>
          this.push('assist', t.x, t.y, t.z, { label: 'LAUNCHED' }),
        onJump: () =>
          this.push('jump', t.x, t.y, t.z, {
            playerId: this.ctx.ownershipFor(this.tankId).driverPlayerId ?? undefined,
          }),
        onDash: () => {
          this.push('dash', t.x, t.y, t.z, {
            yaw: t.yaw,
            playerId: this.ctx.ownershipFor(this.tankId).driverPlayerId ?? undefined,
          });
          this.ctx.progression.notifyDash();
        },
      },
      this.ctx.world,
      { dashModel: this.ctx.rules.packId === 'legacy' ? 'legacyImpulse' : 'stateful' },
    );
    this.ctx.progression.notifyAirborneTick(dt, t.grounded, this.tankId);
    const landing = this.fallTracker.update({
      grounded: t.grounded,
      previousY,
      y: t.y,
      preLandingVy,
    });
    if (landing) {
      const groundPound = this.ctx.progression.notifyLanded({
        ...landing,
        x: t.x,
        y: t.y,
        z: t.z,
      }, this.tankId);
      if (this.ctx.rules.packId !== 'legacy') {
        this.push('tankLanding', t.x, t.y, t.z, {
          value: landing.impactSpeed,
          impactSpeed: landing.impactSpeed,
          fallDistance: landing.fallDistance,
          kind: classifyLandingTier(landing.fallDistance),
          groundPound,
        });
      }
    }
    if (speed > 10 && hits.length > 0) {
      const hardHit = hits.some((hit) => {
        const ob = hit.obstacleId
          ? this.ctx.world.obstacles.find((o) => o.id === hit.obstacleId)
          : undefined;
        return !!ob && (ob.type === 'crusher' || ob.type === 'factory' || ob.type === 'wall');
      });
      if (hardHit) {
        this.ctx.damage.applyTank(
          4,
          'crash',
          undefined,
          { kind: 'collision' },
          this.tankId,
        );
        this.push(
          'crash',
          t.x,
          t.y,
          t.z,
          this.ctx.rules.packId === 'legacy' ? { value: 4 } : { value: 4, kind: 'wall' },
        );
      }
    }
    void this.tankCfg;
  }

  /** Apply latched gunner edges then step the per-tank weapon system. */
  weaponStep(dt: number, input: GunnerInput): void {
    this.ctx.activeTankId = this.tankId;
    this.weaponSystem.applyEdges(this.gunnerEdgeLatches);
    this.gunnerEdgeLatches = {
      mgStart: false,
      mgStop: false,
      secondaryPressed: false,
      secondaryReleased: false,
    };
    this.weaponSystem.update(dt, input);
    this.ctx.activeTankId = null;
  }

  private respawn(): void {
    const t = this.entity.body;
    const world = this.ctx.world;
    const spawn = world.nearestSpawn(t.x, t.z);
    t.x = spawn.x;
    t.y = world.groundHeightAt(spawn.x, spawn.z);
    t.z = spawn.z;
    t.vx = 0;
    t.vy = 0;
    t.vz = 0;
    t.yawVel = 0;
    t.roll = 0;
    t.dashCooldown = 0;
    t.dashPresentationT = 0;
    t.dashDamageT = 0;
    t.dashState = 'inactive';
    t.dashStateT = 0;
    t.dashDirectionX = 0;
    t.dashDirectionZ = 1;
    t.dashPeakSpeed = 0;
    t.dashSpeed = 0;
    t.dashSteeringMultiplier = 1;
    t.landingGripT = 0;
    t.airJumpsRemaining = Math.max(0, Math.floor(this.tankCfg.tank.extraJumps));
    t.airJumpCapacity = t.airJumpsRemaining;
    t.airDashReuseRemaining = Math.max(0, Math.min(1, Math.floor(this.tankCfg.tank.airDashCharges)));
    t.airDashReuseCapacity = t.airDashReuseRemaining;
    t.grounded = true;
    t.deadT = 0;
    this.entity.disabled = false;
    this.entity.repairRemaining = 0;
    t.shieldedT = this.tankCfg.tank.shieldTime;
    t.integrity = this.tankCfg.tank.maxIntegrity;
    this.resetFallTrackingFromAuthority();
    let best: EnemyState | null = null;
    let bestD = Infinity;
    for (const e of this.ctx.state.enemies) {
      if (!e.alive) continue;
      const d = dist2(t.x, t.z, e.x, e.z);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    if (best) t.yaw = Math.atan2(best.x - t.x, best.z - t.z);
    this.push('respawn', t.x, t.y, t.z);
  }

  private push(type: SimEvent['type'], x?: number, y?: number, z?: number, extra?: Partial<SimEvent>): void {
    this.ctx.events.push({
      type,
      t: this.ctx.state.time,
      x,
      y,
      z,
      tankId: this.tankId,
      ...extra,
    });
  }
}
