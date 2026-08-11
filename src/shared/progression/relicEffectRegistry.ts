import type { RelicDefinition, RelicEffectType } from '../content/schemas/progression';
import { statModifier } from '../stats/statModifier';
import type { SystemContext } from '../sim/systems/systemContext';
import { applyTankIntegrityGain } from '../damage/tankIntegrityGain';
import type { ProgressionTelemetry } from './progressionTelemetry';
import { calculateGroundPound, resolveGroundPoundTuning } from './groundPound';
import { pushEvent } from '../sim/systems/systemContext';
import type { TankState, TurretState } from '../types';
import { repairForMaxIntegrityGain } from './maxIntegrityRewardRepair';

/** C6: explicit tank context for every relic trigger. */
export interface RelicTriggerTankContext {
  tankId?: number;
}

export type RelicTriggerEvent = RelicTriggerTankContext &
  (
    | { type: 'cannonFired' }
    | { type: 'damageApplied'; targetId: number | string; targetKind: string; amount: number; source: string; weaponId?: string }
    | { type: 'enemyKilled'; enemyId: number; source: string; weaponId?: string }
    | { type: 'dashHit'; enemyId: number }
    | { type: 'landed'; fallDistance: number; impactSpeed: number; x: number; y: number; z: number }
    | { type: 'airborneTick'; dt: number }
    | { type: 'waveCleared'; waveId: number }
    | { type: 'wipeout' }
    | { type: 'cannonHit'; enemyId: number }
  );

export interface RelicEffectHandler {
  trigger: string;
  handle(
    event: RelicTriggerEvent,
    ctx: SystemContext,
    relic: RelicDefinition,
    stacks: number,
    params: Record<string, unknown>,
    telemetry: ProgressionTelemetry,
  ): void;
}

/**
 * Expandable trigger registry. New behaviors register a handler here;
 * relics reference handlers through content templates.
 */
export class RelicEffectRegistry {
  private readonly byType = new Map<string, RelicEffectHandler>();
  private readonly enemyDebuffs = new Map<number, { speedUntil: number; speedPercent: number; vulnUntil: number; vulnPercent: number }>();
  private readonly usedOnce = new Set<string>();

  register(handler: RelicEffectHandler): void {
    this.byType.set(handler.trigger, handler);
  }

  resolve(effectType: string): RelicEffectHandler | undefined {
    return this.byType.get(effectType);
  }

  /** Armor-shred / covering-fire debuff lookup for damage/speed hooks. */
  debuffFor(enemyId: number, now: number) {
    const d = this.enemyDebuffs.get(enemyId);
    if (!d) return { speedPercent: 0, vulnPercent: 0 };
    return {
      speedPercent: now < d.speedUntil ? d.speedPercent : 0,
      vulnPercent: now < d.vulnUntil ? d.vulnPercent : 0,
    };
  }

  markSpeedDebuff(enemyId: number, percent: number, durationSeconds: number, now: number): void {
    const d = this.enemyDebuffs.get(enemyId) ?? { speedUntil: 0, speedPercent: 0, vulnUntil: 0, vulnPercent: 0 };
    d.speedUntil = now + durationSeconds;
    d.speedPercent = percent;
    this.enemyDebuffs.set(enemyId, d);
  }

  markVulnerability(enemyId: number, percent: number, durationSeconds: number, now: number): void {
    const d = this.enemyDebuffs.get(enemyId) ?? { speedUntil: 0, speedPercent: 0, vulnUntil: 0, vulnPercent: 0 };
    d.vulnUntil = now + durationSeconds;
    d.vulnPercent = percent;
    this.enemyDebuffs.set(enemyId, d);
  }

  prune(now: number): void {
    for (const [id, d] of [...this.enemyDebuffs]) {
      if (now > d.speedUntil && now > d.vulnUntil) this.enemyDebuffs.delete(id);
    }
  }

  removeEnemy(enemyId: number): void {
    this.enemyDebuffs.delete(enemyId);
  }

  clear(): void {
    this.enemyDebuffs.clear();
    this.usedOnce.clear();
  }

  size(): number {
    return this.enemyDebuffs.size;
  }

  consumeOnce(key: string): boolean {
    if (this.usedOnce.has(key)) return false;
    this.usedOnce.add(key);
    return true;
  }

  wasConsumed(key: string): boolean {
    return this.usedOnce.has(key);
  }
}

export function createRelicEffectRegistry(): RelicEffectRegistry {
  const registry = new RelicEffectRegistry();
  const num = (params: Record<string, unknown>, key: string): number =>
    typeof params[key] === 'number' ? (params[key] as number) : 0;

  /** C6: resolve the event's target tank; null falls back to Tank A. */
  const resolveTank = (
    event: RelicTriggerEvent,
    ctx: SystemContext,
  ): { body: TankState; turret: TurretState; entity: import('../fleet/state').TankEntityState | null } | null => {
    if (event.tankId === undefined || event.tankId === null) return null;
    const entity = ctx.state.fleet.tanks.find((t) => t.id === event.tankId);
    if (!entity) return null;
    return { body: entity.body, turret: entity.turret, entity };
  };

  /** C6: tank-scoped integrity gain with the same event seam. */
  const gainIntegrity = (
    ctx: SystemContext,
    target: ReturnType<typeof resolveTank>,
    requested: number,
    reason: 'cannonKillRepair' | 'waveClearRepair' | 'revive',
  ): void => {
    if (target) {
      const max = target.entity
        ? ctx.fleetSystem?.getTank(target.entity.id)?.rules.resolve('tank.maxIntegrity')
        : ctx.rules.resolver.resolve('tank.maxIntegrity');
      const before = target.body.integrity;
      const maxValue = Math.max(0, max ?? ctx.rules.resolver.resolve('tank.maxIntegrity'));
      if (requested > 0 && (target.body.integrity > 0 || reason === 'revive')) {
        target.body.integrity = Math.min(maxValue, target.body.integrity + requested);
      }
      const actual = Math.max(0, target.body.integrity - before);
      if (actual > 0) {
        pushEvent(ctx, 'tankIntegrityGain', target.body.x, target.body.y + 2.25, target.body.z, {
          value: actual,
          kind: reason,
          deferUntilPlaying: ctx.state.matchFlow !== 'playing',
          tankId: target.entity?.id,
        });
      }
      return;
    }
    applyTankIntegrityGain(ctx, requested, reason, { allowRevive: reason === 'revive' });
  };

  registry.register({
    trigger: 'mgBuffOnCannonFire',
    handle(event, ctx, relic, stacks, params, telemetry) {
      if (event.type !== 'cannonFired') return;
      const percent = num(params, 'percentPerStack') * stacks;
      const duration = num(params, 'durationSeconds');
      const sink = event.tankId !== undefined
        ? ctx.fleetSystem?.getTank(event.tankId)?.rules ?? ctx.rules
        : ctx.rules;
      sink.addModifier(
        statModifier(`relic.${relic.id}.mgBuff`, 'weapon.mgDamage', 'multiply', 1 + percent / 100, {
          source: `relic:${relic.id}`,
          priority: 55,
          stacking: 'refresh',
          durationSeconds: duration,
          tags: ['relicTrigger', relic.id],
        }),
      );
      count(telemetry, relic.id);
    },
  });

  registry.register({
    trigger: 'enemySpeedDebuffOnMgHit',
    handle(event, ctx, relic, stacks, params, telemetry) {
      if (event.type !== 'damageApplied' || event.source !== 'mg' || event.targetKind !== 'enemy') return;
      if (typeof event.targetId !== 'number') return;
      registry.markSpeedDebuff(
        event.targetId,
        num(params, 'percentPerStack') * stacks,
        num(params, 'durationSeconds'),
        ctx.state.time,
      );
      count(telemetry, relic.id);
    },
  });

  registry.register({
    trigger: 'enemyVulnerabilityOnMgHit',
    handle(event, ctx, relic, stacks, params, telemetry) {
      if (event.type !== 'damageApplied' || event.source !== 'mg' || event.targetKind !== 'enemy') return;
      if (typeof event.targetId !== 'number') return;
      registry.markVulnerability(
        event.targetId,
        num(params, 'percentPerStack') * stacks,
        num(params, 'durationSeconds'),
        ctx.state.time,
      );
      count(telemetry, relic.id);
    },
  });

  registry.register({
    trigger: 'cannonKillHeal',
    handle(event, ctx, relic, stacks, params, telemetry) {
      if (event.type !== 'enemyKilled' || event.source !== 'cannon') return;
      gainIntegrity(ctx, resolveTank(event, ctx), num(params, 'amountPerStack') * stacks, 'cannonKillRepair');
      count(telemetry, relic.id);
    },
  });

  registry.register({
    trigger: 'cannonKillExplosion',
    handle(event, ctx, relic, stacks, params, telemetry) {
      if (event.type !== 'enemyKilled' || event.source !== 'cannon') return;
      const enemy = ctx.state.enemies.find((e) => e.id === event.enemyId);
      if (!enemy) return;
      const radius = num(params, 'radius');
      const damage = num(params, 'damageBase') + num(params, 'damagePerStack') * (stacks - 1);
      const nearby = ctx.enemySpatial.queryCircle(enemy.x, enemy.z, radius + 4);
      for (const e of nearby) {
        if (!e.alive || e.id === event.enemyId) continue;
        if (Math.hypot(e.x - enemy.x, e.z - enemy.z) <= radius + ctx.enemies.radiusFor(e)) {
          ctx.damage.applyEnemy(e, damage, 'relic');
        }
      }
      count(telemetry, relic.id);
    },
  });

  registry.register({
    trigger: 'cannonHitCooldownReduction',
    handle(event, ctx, relic, stacks, params, telemetry) {
      // ProjectileSystem emits this once per shell impact, even when its
      // splash damages several enemies. This prevents multiplicative
      // cooldown refunds from one area hit.
      if (event.type !== 'cannonHit') return;
      const turret = resolveTank(event, ctx)?.turret ?? ctx.state.turret;
      turret.cannonCooldown = Math.max(
        0,
        turret.cannonCooldown * (1 - (num(params, 'percentPerStack') * stacks) / 100),
      );
      count(telemetry, relic.id);
    },
  });

  registry.register({
    trigger: 'dashHitCooldownReduction',
    handle(event, ctx, relic, stacks, params, telemetry) {
      if (event.type !== 'dashHit') return;
      const body = resolveTank(event, ctx)?.body ?? ctx.state.tank;
      body.dashCooldown = Math.max(
        0,
        body.dashCooldown * (1 - (num(params, 'percentPerStack') * stacks) / 100),
      );
      count(telemetry, relic.id);
    },
  });

  registry.register({
    trigger: 'airCooldownRecovery',
    handle(event, ctx, relic, stacks, params, telemetry) {
      if (event.type !== 'airborneTick' || event.dt <= 0) return;
      const extra = (num(params, 'recoveryMultiplierPerStack') - 1) * stacks;
      const body = resolveTank(event, ctx)?.body ?? ctx.state.tank;
      body.dashCooldown = Math.max(0, body.dashCooldown - event.dt * extra);
      count(telemetry, relic.id);
    },
  });

  registry.register({
    trigger: 'groundPound',
    handle(event, ctx, relic, stacks, params, telemetry) {
      if (event.type !== 'landed') return;
      const metrics = calculateGroundPound(event.fallDistance, stacks, resolveGroundPoundTuning(params));
      if (!metrics) return;
      // Landing runs before the normal enemy update; refresh once so enemies
      // spawned or moved late in the previous tick cannot be skipped.
      ctx.enemySpatial.rebuild(ctx.state.enemies);
      const nearby = ctx.enemySpatial.queryCircle(
        event.x,
        event.z,
        metrics.radius + ctx.enemies.maximumCollisionRadius,
      );
      for (const e of nearby) {
        if (!e.alive) continue;
        const d = Math.hypot(e.x - event.x, e.z - event.z);
        if (d <= metrics.radius + ctx.enemies.radiusFor(e)) {
          ctx.damage.applyEnemy(e, metrics.damage, 'relic');
          const def = ctx.enemies.defFor(e);
          ctx.enemyImpulses.apply(
            e,
            def,
            d > 0.001 ? (e.x - event.x) / d : 0,
            d > 0.001 ? (e.z - event.z) / d : 0,
            metrics.knockback,
            1.4,
            'relic',
          );
        }
      }
      pushEvent(ctx, 'groundPoundImpact', event.x, event.y, event.z, {
        radius: metrics.radius,
        damage: metrics.damage,
        fallDistance: event.fallDistance,
        impactSpeed: event.impactSpeed,
        stacks: metrics.stacks,
      });
      count(telemetry, relic.id);
    },
  });

  registry.register({
    trigger: 'waveClearHeal',
    handle(event, ctx, relic, stacks, params, telemetry) {
      if (event.type !== 'waveCleared') return;
      gainIntegrity(ctx, resolveTank(event, ctx), num(params, 'amountPerStack') * stacks, 'waveClearRepair');
      count(telemetry, relic.id);
    },
  });

  registry.register({
    trigger: 'revive',
    handle(event, ctx, relic, _stacks, params, telemetry) {
      if (event.type !== 'wipeout') return;
      const key = event.tankId !== undefined ? `${relic.id}:${event.tankId}` : relic.id;
      if (!registry.consumeOnce(key)) return;
      const target = resolveTank(event, ctx);
      const t = target?.body ?? ctx.state.tank;
      const max = target?.entity
        ? ctx.fleetSystem?.getTank(target.entity.id)?.rules.resolve('tank.maxIntegrity')
          ?? ctx.rules.resolver.resolve('tank.maxIntegrity')
        : ctx.rules.resolver.resolve('tank.maxIntegrity');
      const targetIntegrity = Math.max(1, max * (num(params, 'integrityPercent') / 100));
      gainIntegrity(ctx, target, targetIntegrity - t.integrity, 'revive');
      t.deadT = 0;
      t.shieldedT = Math.max(t.shieldedT, 1);
      const radius = num(params, 'shockwaveRadius');
      const shockwaveDamage = num(params, 'shockwaveDamage');
      const nearby = ctx.enemySpatial.queryCircle(t.x, t.z, radius + 4);
      for (const e of nearby) {
        if (!e.alive) continue;
        if (Math.hypot(e.x - t.x, e.z - t.z) <= radius + ctx.enemies.radiusFor(e)) {
          ctx.damage.applyEnemy(e, shockwaveDamage, 'relic');
        }
      }
      count(telemetry, relic.id);
    },
  });

  registry.register({ trigger: 'roadkill', handle: () => undefined });
  registry.register({ trigger: 'phaseDash', handle: () => undefined });
  registry.register({ trigger: 'twinShell', handle: () => undefined });
  registry.register({ trigger: 'capability', handle: () => undefined });
  registry.register({ trigger: 'heal', handle: () => undefined });
  registry.register({ trigger: 'statPercent', handle: () => undefined });
  registry.register({ trigger: 'statFlat', handle: () => undefined });
  registry.register({ trigger: 'magnetMultiplier', handle: () => undefined });
  registry.register({ trigger: 'xpMultiplier', handle: () => undefined });
  registry.register({ trigger: 'incomingDamageReduction', handle: () => undefined });
  registry.register({ trigger: 'outgoingDamageMultiplier', handle: () => undefined });
  registry.register({ trigger: 'conditionalIncomingReduction', handle: () => undefined });
  registry.register({ trigger: 'conditionalOutgoingIncrease', handle: () => undefined });
  registry.register({ trigger: 'dashDamagePercent', handle: () => undefined });
  registry.register({ trigger: 'dashCooldownPercent', handle: () => undefined });
  registry.register({ trigger: 'airControlPercent', handle: () => undefined });
  registry.register({ trigger: 'extraJumps', handle: () => undefined });
  registry.register({ trigger: 'airDashCharges', handle: () => undefined });
  registry.register({ trigger: 'zeroDashCooldown', handle: () => undefined });
  registry.register({ trigger: 'cannonRadiusAndKnockbackPercent', handle: () => undefined });

  return registry;
}

function count(telemetry: ProgressionTelemetry, relicId: string): void {
  telemetry.triggerActivations[relicId] = (telemetry.triggerActivations[relicId] ?? 0) + 1;
}

export type { RelicEffectType };
