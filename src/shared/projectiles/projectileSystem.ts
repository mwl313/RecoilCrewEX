import { dist, dist2, pointInBox } from '../math';
import { pushEvent, type SystemContext } from '../sim/systems/systemContext';
import type { ShellCombatPayload, ShellState, TankState } from '../types';
import type { PlayerId, TankId } from '../fleet/ownership';
import { livingTankBodies, tankIdOfBody } from '../fleet/combat';
import type { CombatAttribution } from '../fleet/attribution';
import { createBuiltinProjectileBehaviors } from './projectileBehaviors';
import { ProjectileBehaviorRegistry } from './projectileBehaviorRegistry';
import { projectileWithinVerticalBody } from '../enemies/enemyCollisionGeometry';
import { resolveTankHurtCapsule } from '../combat/tankHurtVolume';
import {
  firstWorldProjectileImpactToi,
  pointOnSegment,
  segmentVerticalCapsuleFirstToi,
} from './projectileCollision';

/**
 * C7: centralized equivalent cannon self-splash damage. Owner self-damage is
 * 100% of this value; allied friendly-cannon damage is 50% before target
 * defenses.
 */
export function resolveCannonSelfSplashDamage(
  sh: Pick<ShellState, 'combat' | 'chargeRatio'>,
): number {
  return sh.combat ? 5 + 7 * (sh.chargeRatio ?? 0) : 5;
}

/**
 * Authoritative projectile system: spawns shells for weapons, advances every
 * shell (weapon-fired and enemy-fired), resolves collisions, and emits
 * damage requests plus `projectile.impacted` bus events.
 */
export class ProjectileSystem {
  readonly behaviors: ProjectileBehaviorRegistry;

  constructor(private readonly ctx: SystemContext) {
    this.behaviors = createBuiltinProjectileBehaviors();
  }

  spawn(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    speed: number,
    kind: ShellState['kind'],
    life: number,
    weaponId?: string,
    payload?: Partial<ShellCombatPayload> & {
      chargeRatio?: number;
      visualScale?: number;
      visualColor?: string;
      hitRadius?: number;
      tankHitRadius?: number;
      team?: 'player' | 'enemy';
      ownerEnemyId?: number;
      sourceTier?: ShellState['sourceTier'];
      sourceSizeClass?: ShellState['sourceSizeClass'];
      sourcePresentationProfileId?: string;
      sourceAttackSequence?: number;
      /** Fleet identity: tank that fired this shell (captured at fire time). */
      ownerTankId?: TankId;
      /** Fleet identity: player credited with this shell (captured at fire time). */
      ownerPlayerId?: PlayerId;
    },
  ): ShellState {
    const s = this.ctx.state;
    const shell: ShellState = {
      id: s.nextShellId++,
      kind,
      team: payload?.team ?? 'player',
      ownerEnemyId: payload?.ownerEnemyId,
      sourceTier: payload?.sourceTier,
      sourceSizeClass: payload?.sourceSizeClass,
      sourcePresentationProfileId: payload?.sourcePresentationProfileId,
      sourceAttackSequence: payload?.sourceAttackSequence,
      ownerTankId: payload?.ownerTankId,
      ownerPlayerId: payload?.ownerPlayerId,
      weaponId,
      x,
      y,
      z,
      vx: dx * speed,
      vy: dy * speed,
      vz: dz * speed,
      life,
      hitRadius: payload?.hitRadius,
      tankHitRadius: payload?.tankHitRadius,
      chargeRatio: payload?.chargeRatio,
      visualScale: payload?.visualScale,
      visualColor: payload?.visualColor,
      combat:
        payload && payload.damage !== undefined && payload.splashRadius !== undefined
          ? {
              damage: payload.damage,
              splashRadius: payload.splashRadius,
              knockbackMax: payload.knockbackMax ?? 8,
              knockbackMin: payload.knockbackMin ?? 1.5,
              knockbackVertical: payload.knockbackVertical ?? 2.5,
              knockbackRadiusMultiplier: payload.knockbackRadiusMultiplier ?? 1,
              knockbackFalloffExponent: payload.knockbackFalloffExponent ?? 1.25,
            }
          : undefined,
    };
    s.shells.push(shell);
    return shell;
  }

  update(dt: number): void {
    const s = this.ctx.state;
    const w = this.ctx.rules.config.weapons;
    const keep: ShellState[] = [];
    for (const sh of s.shells) {
      sh.life -= dt;
      const start = { x: sh.x, y: sh.y, z: sh.z };
      const end = {
        x: sh.x + sh.vx * dt,
        y: sh.y + sh.vy * dt,
        z: sh.z + sh.vz * dt,
      };
      if (sh.kind === 'cannon') {
        sh.vy -= w.cannonGravity * dt;
      }
      if (sh.kind === 'enemy') {
        const projectileRadius = sh.hitRadius ?? 0.6;
        let tankToi: number | undefined;
        let tankToiId: TankId | undefined;
        for (const t of livingTankBodies(this.ctx)) {
          if (t.deadT > 0) continue;
          const capsule = resolveTankHurtCapsule(t);
          const combinedRadius = sh.tankHitRadius ?? capsule.radius + projectileRadius;
          const toi = segmentVerticalCapsuleFirstToi(
            start,
            end,
            capsule,
            combinedRadius - capsule.radius,
          );
          if (toi !== undefined && (tankToi === undefined || toi < tankToi)) {
            tankToi = toi;
            tankToiId = tankIdOfBody(this.ctx, t);
          }
        }
        const worldToi = firstWorldProjectileImpactToi(this.ctx.world, start, end, projectileRadius);
        // World wins ties so a projectile touching a wall face and the tank
        // on the same instant can never damage through the wall.
        if (worldToi !== undefined && (tankToi === undefined || worldToi <= tankToi)) {
          const impact = pointOnSegment(start, end, worldToi);
          sh.x = impact.x;
          sh.y = impact.y;
          sh.z = impact.z;
          this.explode(sh);
          continue;
        }
        if (tankToi !== undefined) {
          const impact = pointOnSegment(start, end, tankToi);
          sh.x = impact.x;
          sh.y = impact.y;
          sh.z = impact.z;
          const damage = sh.combat?.damage ?? 6;
          this.ctx.damage.applyTank(damage, 'enemy', undefined, {
            sourcePosition: impact,
            kind: 'projectile',
            tier: sh.sourceTier,
          }, tankToiId);
          this.ctx.eventBus.emit('projectile.impacted', {
            shellId: sh.id,
            kind: sh.kind,
            x: sh.x,
            y: sh.y,
            z: sh.z,
            chargeRatio: sh.chargeRatio,
          });
          pushEvent(this.ctx, 'enemyProjectileImpact', sh.x, sh.y, sh.z, {
            value: damage,
            kind: 'enemy',
            id: sh.ownerEnemyId,
            tier: sh.sourceTier,
            sizeClass: sh.sourceSizeClass,
            presentationProfileId: sh.sourcePresentationProfileId,
            eventSequence: sh.sourceAttackSequence,
            attackSemantic: 'projectileImpact',
          });
          continue;
        }
        sh.x = end.x;
        sh.y = end.y;
        sh.z = end.z;
        if (sh.life <= 0) {
          this.explode(sh);
          continue;
        }
        keep.push(sh);
        continue;
      }
      sh.x = end.x;
      sh.y = end.y;
      sh.z = end.z;
      if (sh.kind === 'cannon') {
        // F5: unified earliest-contact collision. World/ground and allied
        // tank candidates are compared by time of impact; world wins an
        // equal-time tie so an ally behind a wall is never hit. The owner is
        // excluded only while the shell is inside its hurt volume (launch
        // grace); other allies are valid immediately.
        const projectileRadius = 0.7;
        let bestToi = Number.POSITIVE_INFINITY;
        let bestKind: 'world' | 'ally' | null = null;
        const worldToi = firstWorldProjectileImpactToi(
          this.ctx.world,
          start,
          end,
          projectileRadius,
        );
        if (worldToi !== undefined) {
          bestToi = worldToi;
          bestKind = 'world';
        }
        for (const t of livingTankBodies(this.ctx)) {
          if (
            t.tankId === sh.ownerTankId &&
            this.shellInsideOwnerVolume(start, t, sh)
          ) {
            continue;
          }
          const capsule = resolveTankHurtCapsule(t);
          const toi = segmentVerticalCapsuleFirstToi(
            start,
            end,
            capsule,
            sh.tankHitRadius ?? projectileRadius,
          );
          if (toi !== undefined && toi < bestToi - 1e-9) {
            bestToi = toi;
            bestKind = 'ally';
          }
        }
        if (bestKind !== null) {
          const impact = pointOnSegment(
            start,
            end,
            Math.min(1, Math.max(0, bestToi)),
          );
          sh.x = impact.x;
          sh.y = impact.y;
          sh.z = impact.z;
          this.explode(sh);
          continue;
        }
      }
      if (sh.kind === 'tower') {
        // C2: tower shells remain alive until they hit a tank, hit the
        // world, or expire — they are never dropped after one update.
        let towerConsumed = false;
        for (const t of livingTankBodies(this.ctx)) {
          const td = dist(sh.x, sh.z, t.x, t.z);
          if (td < 1.05) {
            this.ctx.damage.applyTank(
              this.ctx.rules.config.enemies.towerShotDamage,
              'tower',
              undefined,
              {
                sourcePosition: { x: sh.x, y: sh.y, z: sh.z },
                kind: 'projectile',
                tier: 'specialist',
              },
              tankIdOfBody(this.ctx, t),
            );
            pushEvent(this.ctx, 'hit', t.x, t.y + 1.2, t.z, {
              value: this.ctx.rules.config.enemies.towerShotDamage,
              kind: 'tower',
            });
            towerConsumed = true;
            break;
          }
        }
        if (!towerConsumed) {
          const ground = this.ctx.world.groundHeightAt(sh.x, sh.z);
          if (sh.y <= ground + 0.05) {
            towerConsumed = true;
          } else {
            for (const o of this.ctx.world.obstacles) {
              if (pointInBox(sh.x, sh.z, o.x, o.z, o.w + 1.8, o.d + 1.8)) {
                towerConsumed = true;
                break;
              }
            }
          }
        }
        if (towerConsumed || sh.life <= 0) continue;
        keep.push(sh);
        continue;
      }
      const h = this.ctx.world.groundHeightAt(sh.x, sh.z);
      let exploded = false;
      if (sh.y <= h + 0.05) {
        sh.y = h + 0.05;
        exploded = true;
      }
      if (!exploded) {
        const r = 0.9;
        for (const o of this.ctx.world.obstacles) {
          if (pointInBox(sh.x, sh.z, o.x, o.z, o.w + r * 2, o.d + r * 2)) {
            exploded = true;
            break;
          }
        }
      }
      if (!exploded) {
        const nearby = this.ctx.enemySpatial.queryCircle(sh.x, sh.z, 4.7);
        for (const e of nearby) {
          if (!e.alive || e.type === 'gunTower') continue;
          const projectileRadius = 0.7;
          const dimensions = this.ctx.enemies.dimensionsFor(e);
          const rr = (dimensions?.collisionRadius ?? this.ctx.enemies.radiusFor(e)) + projectileRadius;
          const withinHeight = !dimensions || projectileWithinVerticalBody(
            sh.y,
            projectileRadius,
            e.y,
            dimensions.collisionHeight,
          );
          if (withinHeight && dist2(sh.x, sh.z, e.x, e.z) < rr * rr) {
            exploded = true;
            break;
          }
        }
      }
      if (exploded || sh.life <= 0) {
        this.explode(sh);
        continue;
      }
      keep.push(sh);
    }
    s.shells = keep;
  }

  private explode(sh: ShellState): void {
    const s = this.ctx.state;
    const w = this.ctx.rules.config.weapons;
    this.ctx.eventBus.emit('projectile.impacted', { shellId: sh.id, kind: sh.kind, x: sh.x, y: sh.y, z: sh.z, chargeRatio: sh.chargeRatio });
    if (sh.kind === 'enemy') {
      pushEvent(this.ctx, 'enemyProjectileImpact', sh.x, sh.y, sh.z, {
        value: sh.hitRadius ?? 0.6,
        kind: 'world',
        id: sh.ownerEnemyId,
        tier: sh.sourceTier,
        sizeClass: sh.sourceSizeClass,
        presentationProfileId: sh.sourcePresentationProfileId,
        eventSequence: sh.sourceAttackSequence,
        attackSemantic: 'projectileImpact',
      });
      return;
    }
    const resolver = this.ctx.rules.resolver;
    const combat = sh.combat;
    const radius = combat?.splashRadius ?? w.cannonRadius;
    const dmg = combat?.damage ?? w.cannonDamage;
    pushEvent(this.ctx, this.ctx.rules.packId === 'legacy' ? 'enemyExplosion' : 'playerCannonImpact', sh.x, sh.y, sh.z, {
      id: sh.id,
      value: radius,
      kind: 'cannon',
      chargeRatio: sh.chargeRatio,
      ...(sh.ownerTankId !== undefined ? { tankId: sh.ownerTankId } : {}),
    });
    const innerRatio = resolver.resolve('weapon.splashInnerRatio');
    const innerMult = resolver.resolve('weapon.splashInnerMultiplier');
    const outerMult = resolver.resolve('weapon.splashOuterMultiplier');
    const splashNearby = this.ctx.enemySpatial.queryCircle(sh.x, sh.z, radius + 4);
    let firstHitEnemyId: number | null = null;
    const shellAttribution: CombatAttribution = {
      sourcePlayerId: sh.ownerPlayerId ?? null,
      sourceTankId: sh.ownerTankId ?? null,
      sourceStation: null,
      sourceKind: 'cannon',
      sourceWeaponId: sh.weaponId,
    };
    for (const e of splashNearby) {
      if (!e.alive) continue;
      const d = dist(sh.x, sh.z, e.x, e.z);
      const rr = this.ctx.enemies.radiusFor(e);
      if (d < radius + rr) {
        const falloff = d < radius * innerRatio ? innerMult : outerMult;
        this.ctx.damage.applyEnemy(e, dmg * falloff, 'cannon', sh.weaponId, shellAttribution);
        if (firstHitEnemyId === null) firstHitEnemyId = e.id;
      }
    }
    if (firstHitEnemyId !== null) this.ctx.progression?.notifyCannonHit(firstHitEnemyId, sh.ownerTankId);
    for (const b of s.barrels) {
      if (b.exploded) continue;
      const d = dist(sh.x, sh.z, b.x, b.z);
      if (d < this.ctx.rules.matchConfig.barrelRadius + 0.8) {
        this.ctx.damage.applyBarrel(b, 999, shellAttribution);
      }
    }
    // C2: self-splash targets the shell owner tank. Legacy shells without an
    // owner id keep the documented single-tank compatibility projection.
    const ownerBody =
      sh.ownerTankId !== undefined && sh.ownerTankId !== null
        ? this.ctx.state.fleet.tanks.find((e) => e.id === sh.ownerTankId)?.body
        : null;
    const splashTarget = ownerBody ?? (sh.ownerTankId === undefined ? s.tank : null);
    const equivalentSelfDamage = resolveCannonSelfSplashDamage(sh);
    if (splashTarget) {
      const tankD = dist(sh.x, sh.z, splashTarget.x, splashTarget.z);
      if (tankD < radius + 1.5) {
        this.ctx.damage.applyTank(
          equivalentSelfDamage,
          'splash',
          sh.weaponId,
          {
            sourcePosition: { x: sh.x, y: sh.y, z: sh.z },
            kind: 'explosive',
          },
          sh.ownerTankId,
        );
      }
    }
    // C7: friendly cannon resolves independently for every allied tank in
    // the blast. Damage = equivalent self-splash × 0.5, then the target's
    // defenses (the shooter's Friendly Shield never applies). Knockback is
    // the full authored radial impulse; the owner is excluded (its firing
    // recoil is the only owner impulse).
    if (sh.kind === 'cannon' && sh.ownerTankId !== undefined && sh.ownerTankId !== null) {
      const blastRadius = radius + 1.5;
      for (const ally of s.fleet.tanks) {
        if (ally.id === sh.ownerTankId || ally.body.deadT > 0) continue;
        const d = dist(sh.x, sh.z, ally.body.x, ally.body.z);
        if (d >= blastRadius) continue;
        this.ctx.damage.applyTank(
          equivalentSelfDamage * 0.5,
          'friendlyCannon',
          sh.weaponId,
          {
            sourcePosition: { x: sh.x, y: sh.y, z: sh.z },
            kind: 'explosive',
          },
          ally.id,
        );
        const kbRadius = Math.max(
          0.001,
          combat ? radius * combat.knockbackRadiusMultiplier : radius,
        );
        const falloff = Math.pow(
          Math.max(0, 1 - d / kbRadius),
          combat?.knockbackFalloffExponent ?? 1.25,
        );
        const horizontal =
          (combat?.knockbackMin ?? 1.5) +
          ((combat?.knockbackMax ?? 8) - (combat?.knockbackMin ?? 1.5)) * falloff;
        const vertical = (combat?.knockbackVertical ?? 2.5) * falloff;
        const dirX = d > 0.001 ? (ally.body.x - sh.x) / d : 0;
        const dirZ = d > 0.001 ? (ally.body.z - sh.z) / d : 0;
        const ivx = horizontal * dirX;
        const ivz = horizontal * dirZ;
        const ivy = vertical;
        const len = Math.hypot(ivx, ivy, ivz);
        if (len <= 0.001) continue;
        // F5: target tank physics — authored impulse × resistance ÷ mass.
        const tankRules = this.ctx.fleetSystem?.getTank(ally.id)?.rules;
        const mass = tankRules?.resolve('tank.mass') ?? 1;
        const resistance = tankRules?.resolve('tank.knockbackResistance') ?? 1;
        this.ctx.impulses.apply({
          sourceId: sh.weaponId ?? 'cannon',
          kind: 'cannon',
          direction: { x: ivx / len, y: ivy / len, z: ivz / len },
          magnitude: len * (resistance / Math.max(0.001, mass)),
          yawImpulse: 0,
          rollImpulse: 0,
          verticalScale: 1,
          launchThreshold: 0.25,
          tankId: ally.id,
        });
      }
    }
    // Knockback is a separate effect from damage: radial impulse pushes
    // enemies away (never the tank; content sets tank multiplier to 0).
    const weapon = sh.weaponId ? this.ctx.rules.weapons.get(sh.weaponId) : undefined;
    const kbStat = (id: string, fallback: number): number =>
      weapon ? (weapon.statBlock[id] ?? fallback) : fallback;
    this.ctx.radialImpulses.apply({
      originX: sh.x,
      originY: sh.y,
      originZ: sh.z,
      radius: combat ? radius * combat.knockbackRadiusMultiplier : radius * kbStat('weapon.splashKnockbackRadiusMultiplier', 1),
      maxImpulse: combat ? combat.knockbackMax : kbStat('weapon.splashKnockbackMax', 8),
      minImpulse: combat ? combat.knockbackMin : kbStat('weapon.splashKnockbackMin', 1.5),
      verticalImpulse: combat ? combat.knockbackVertical : kbStat('weapon.splashKnockbackVertical', 2.5),
      falloffExponent: combat ? combat.knockbackFalloffExponent : kbStat('weapon.splashKnockbackFalloffExponent', 1.25),
      source: 'cannon',
      affectsTank: false,
      affectsEnemies: true,
    });
  }

  /** F5: owner launch grace — the owner is a valid target only after the
   * shell exits its hurt volume. */
  private shellInsideOwnerVolume(
    point: { x: number; y: number; z: number },
    owner: TankState,
    sh: ShellState,
  ): boolean {
    const capsule = resolveTankHurtCapsule(owner);
    const dx = point.x - owner.x;
    const dz = point.z - owner.z;
    const horizontal = Math.hypot(dx, dz);
    const radius = capsule.radius + (sh.tankHitRadius ?? 0.7);
    return (
      horizontal <= radius &&
      point.y >= owner.y - 0.2 &&
      point.y <= capsule.segmentEndY + 0.4
    );
  }
}
