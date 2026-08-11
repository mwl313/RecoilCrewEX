/**
 * Match-scoped fleet owner (Fleet Expansion M03).
 *
 * One authoritative match owns one `FleetSystem`; the fleet owns a collection
 * of `TankRuntime`s. Shared systems (world, enemies, horde, projectiles,
 * stage) remain match-level — never duplicated per tank.
 */
import type { SystemContext } from '../sim/systems/systemContext';
import type { TankEntityState } from './state';
import type { TankId } from './ownership';
import { TankRuntime, type TankRuntimeHooks } from './tankRuntime';
import { TankRulesRuntime } from './tankRules';

export class FleetSystem {
  readonly tanks = new Map<TankId, TankRuntime>();

  constructor(
    private readonly ctx: SystemContext,
    entities: readonly TankEntityState[],
    hooks: TankRuntimeHooks,
  ) {
    for (const entity of entities) {
      const rules = new TankRulesRuntime(
        entity.id,
        entity.archetypeId,
        ctx.rules,
      );
      this.tanks.set(entity.id, new TankRuntime(ctx, entity, rules, hooks));
    }
  }

  /** Step every tank (kinematics + weapon system) in stable id order. */
  step(dt: number): void {
    for (const tank of this.tanks.values()) {
      tank.stepTank(dt);
      tank.weaponStep(dt, tank.getGunnerInput());
    }
    this.separateTanks();
  }

  /**
   * Allied tank collision: tanks cannot overlap, allied collision never
   * deals damage, separation is forgiving, tangential motion is preserved,
   * and impulses are limited (design 31; corrected C8).
   */
  private separateTanks(): void {
    const tanks = [...this.tanks.values()];
    // C8: per-tank footprint radius (archetype/tank config) and inverse
    // mass from resolved max integrity.
    const radiusFor = (tank: TankRuntime): number => {
      const footprint = (
        tank.rules.config.tank as { footprint?: Array<{ radius: number }> }
      ).footprint;
      if (footprint && footprint.length > 0) {
        return Math.max(...footprint.map((f) => f.radius));
      }
      return this.ctx.rules.config.arena.tankRadius;
    };
    const massFor = (tank: TankRuntime): number =>
      Math.max(1, tank.rules.resolve('tank.maxIntegrity'));
    // 2–4 deterministic passes resolve piles; each pair re-resolves world
    // bounds and static obstacles so tanks never stay embedded.
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < tanks.length; i++) {
        for (let j = i + 1; j < tanks.length; j++) {
          const a = tanks[i];
          const b = tanks[j];
          if (a.body.deadT > 0 || b.body.deadT > 0) continue;
          const ra = radiusFor(a);
          const rb = radiusFor(b);
          const minDistance = (ra + rb) * 0.9;
          const dx = b.body.x - a.body.x;
          const dz = b.body.z - a.body.z;
          const d = Math.hypot(dx, dz);
          if (d >= minDistance) continue;
          let nx: number;
          let nz: number;
          if (d <= 1e-6) {
            // Exact overlap: deterministic fallback normal from stable ids.
            const angle = ((a.tankId * 2.399963229728653) % (Math.PI * 2)) + Math.PI;
            nx = Math.cos(angle);
            nz = Math.sin(angle);
          } else {
            nx = dx / d;
            nz = dz / d;
          }
          const overlap = minDistance - d;
          const invA = 1 / massFor(a);
          const invB = 1 / massFor(b);
          const total = invA + invB;
          const pushA = overlap * (invA / total);
          const pushB = overlap * (invB / total);
          a.body.x -= nx * pushA;
          a.body.z -= nz * pushA;
          b.body.x += nx * pushB;
          b.body.z += nz * pushB;
          // Remove only the inward normal velocity component; tangential
          // motion is preserved and no contact damage is applied.
          const va = a.body.vx * nx + a.body.vz * nz;
          const vb = b.body.vx * nx + b.body.vz * nz;
          if (va > 0) {
            a.body.vx -= va * nx * 0.4;
            a.body.vz -= va * nz * 0.4;
          }
          if (vb < 0) {
            b.body.vx -= vb * nx * 0.4;
            b.body.vz -= vb * nz * 0.4;
          }
          this.resolveWorld(a.body, ra);
          this.resolveWorld(b.body, rb);
        }
      }
    }
  }

  /** Re-anchor a separated tank to terrain, bounds, and static obstacles. */
  private resolveWorld(
    body: { x: number; y: number; z: number },
    radius: number,
  ): void {
    const world = this.ctx.world;
    body.y = world.groundHeightAt(body.x, body.z);
    const bounds = world.bounds;
    const half = world.half;
    if (bounds) {
      body.x = Math.min(Math.max(body.x, (bounds.minX ?? -half) + radius), (bounds.maxX ?? half) - radius);
      body.z = Math.min(Math.max(body.z, (bounds.minZ ?? -half) + radius), (bounds.maxZ ?? half) - radius);
    } else if (half !== undefined && half > 0) {
      body.x = Math.min(Math.max(body.x, -half + radius), half - radius);
      body.z = Math.min(Math.max(body.z, -half + radius), half - radius);
    }
    const resolved = world.resolveCircle(body.x, body.z, radius, body.y);
    if (resolved.hit) {
      body.x = resolved.x;
      body.z = resolved.z;
      body.y = world.groundHeightAt(body.x, body.z);
    }
  }

  getTank(id: TankId): TankRuntime | null {
    return this.tanks.get(id) ?? null;
  }

  primary(): TankRuntime {
    return this.tanks.values().next().value as TankRuntime;
  }

  livingTanks(): TankRuntime[] {
    return [...this.tanks.values()].filter((t) => t.body.deadT <= 0);
  }

  nearestLivingTank(x: number, z: number): TankRuntime | null {
    let best: TankRuntime | null = null;
    let bestD = Infinity;
    for (const tank of this.livingTanks()) {
      const d = (tank.body.x - x) ** 2 + (tank.body.z - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = tank;
      }
    }
    return best;
  }
}
