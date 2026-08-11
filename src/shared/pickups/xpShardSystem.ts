import { pushEvent, type SystemContext } from '../sim/systems/systemContext';
import type { XpShardState } from '../types';
import { nearestLivingTankId } from '../fleet/combat';
import type { TankId } from '../fleet/ownership';
import type { XpPickupDefinition } from '../content/schemas/progression';

/**
 * Authoritative XP shard pickups. Normal kills create shards; purge never
 * does. Magnet radius + proximity acceleration are content/stat-driven.
 */
export class XpShardSystem {
  constructor(private readonly ctx: SystemContext) {}

  spawn(
    value: number,
    x: number,
    z: number,
    ownerPlayerId?: string,
    ownerTankId?: TankId | null,
  ): void {
    if (!this.ctx.rules.progressionEnabled) return;
    const s = this.ctx.state;
    const def = this.ctx.rules.xpPickupContent;
    const life = def?.life ?? 30;
    const lockSeconds = def?.ownershipLockSeconds ?? 8;
    const sourceTank = ownerTankId ?? null;
    s.xpShards.push({
      id: s.nextXpShardId++,
      value,
      x,
      y: this.ctx.world.groundHeightAt(x, z) + 0.6,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      collected: false,
      sourceTankId: sourceTank,
      ownerTankId: sourceTank,
      ownershipExpiresAt:
        sourceTank !== null ? s.time + lockSeconds : null,
      neutralizedAt: null,
      ownerPlayerId,
    });
    void life;
  }

  update(dt: number): void {
    const s = this.ctx.state;
    if (!this.ctx.rules.progressionEnabled) {
      this.expire(dt);
      return;
    }
    const def = this.ctx.rules.xpPickupContent;
    if (!def) {
      this.expire(dt);
      return;
    }
    const { collectRadius, minimumPullSpeed, maximumPullSpeed, accelerationExponent } = def.magnet;
    for (const shard of s.xpShards) {
      if (shard.collected) continue;
      shard.age += dt;
      if (shard.age > def.life) {
        shard.collected = true;
        this.ctx.progression?.noteMissedShard(shard.value);
        continue;
      }
      // C4 authoritative neutralization (simulation time; never client).
      if (
        shard.ownerTankId !== null &&
        shard.ownershipExpiresAt !== null &&
        s.time >= shard.ownershipExpiresAt
      ) {
        shard.ownerTankId = null;
        shard.neutralizedAt = s.time;
      }
      if (shard.ownerTankId !== null) {
        // Locked: only the owner tank can attract/collect.
        const owner = s.fleet.tanks.find((e) => e.id === shard.ownerTankId);
        if (!owner || owner.body.deadT > 0) continue;
        this.magnetAndCollect(shard, owner.body, def, shard.ownerTankId, dt);
      } else {
        // Neutral: nearest living eligible tank attracts/collects.
        const collectorId = nearestLivingTankId(this.ctx, shard.x, shard.z);
        if (collectorId === null) continue;
        const collector = s.fleet.tanks.find((e) => e.id === collectorId);
        if (!collector) continue;
        this.magnetAndCollect(shard, collector.body, def, collectorId, dt);
      }
    }
    // Collected and expired shards never accumulate in authoritative state.
    s.xpShards = s.xpShards.filter((shard) => !shard.collected);
  }

  private magnetAndCollect(
    shard: XpShardState,
    body: { x: number; y: number; z: number },
    def: XpPickupDefinition,
    collectorTankId: TankId,
    dt: number,
  ): void {
    const magnet = this.magnetRadiusFor(collectorTankId);
    const dx = body.x - shard.x;
    const dz = body.z - shard.z;
    const d = Math.hypot(dx, dz);
    if (d < def.magnet.collectRadius) {
      shard.collected = true;
      this.ctx.progression?.addTankXp(collectorTankId, shard.value, shard.x, shard.y, shard.z);
      pushXpEvent(this.ctx, shard, shard.value);
      return;
    }
    if (d < magnet) {
      const closeness = 1 - d / Math.max(0.001, magnet);
      const pull =
        def.magnet.minimumPullSpeed +
        (def.magnet.maximumPullSpeed - def.magnet.minimumPullSpeed) *
          Math.pow(closeness, def.magnet.accelerationExponent);
      const nx = dx / (d || 1);
      const nz = dz / (d || 1);
      shard.vx = nx * pull;
      shard.vz = nz * pull;
      shard.x += shard.vx * dt;
      shard.z += shard.vz * dt;
      shard.y += (body.y + 0.7 - shard.y) * Math.min(1, dt * 3);
    }
  }

  /** C4: collector tank's own magnet radius (per-tank resolver). */
  private magnetRadiusFor(tankId: TankId): number {
    const tankRules = this.ctx.fleetSystem?.getTank(tankId)?.rules;
    if (tankRules) {
      try {
        return tankRules.resolve('progression.magnetRadius');
      } catch {
        // fall through to the match resolver for legacy layouts
      }
    }
    return this.ctx.rules.resolver.resolve('progression.magnetRadius');
  }

  private expire(dt: number): void {
    const s = this.ctx.state;
    for (const shard of s.xpShards) {
      if (shard.collected) continue;
      shard.age += dt;
      if (shard.age > (this.ctx.rules.xpPickupContent?.life ?? 30)) shard.collected = true;
    }
    s.xpShards = s.xpShards.filter((shard) => !shard.collected);
  }
}

export function pushXpEvent(ctx: SystemContext, shard: XpShardState, gained: number): void {
  pushEvent(ctx, 'pickup', shard.x, shard.y, shard.z, { kind: 'xp', value: gained });
}
