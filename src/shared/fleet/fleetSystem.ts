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
   * and impulses are limited (design 31).
   */
  private separateTanks(): void {
    const tanks = [...this.tanks.values()];
    const radius = this.ctx.rules.config.arena.tankRadius;
    const minDistance = radius * 2 * 0.9;
    for (let i = 0; i < tanks.length; i++) {
      for (let j = i + 1; j < tanks.length; j++) {
        const a = tanks[i].body;
        const b = tanks[j].body;
        if (a.deadT > 0 || b.deadT > 0) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= minDistance || d <= 1e-6) continue;
        const overlap = minDistance - d;
        const nx = dx / d;
        const nz = dz / d;
        // Forgiving half-split separation; no damage and no full stop.
        a.x -= nx * overlap * 0.5;
        a.z -= nz * overlap * 0.5;
        b.x += nx * overlap * 0.5;
        b.z += nz * overlap * 0.5;
        a.y = this.ctx.world.groundHeightAt(a.x, a.z);
        b.y = this.ctx.world.groundHeightAt(b.x, b.z);
        // Remove only the inward normal velocity component (limit griefing).
        const va = a.vx * nx + a.vz * nz;
        const vb = b.vx * nx + b.vz * nz;
        if (va < 0) {
          a.vx -= va * nx * 0.4;
          a.vz -= va * nz * 0.4;
        }
        if (vb > 0) {
          b.vx -= vb * nx * 0.4;
          b.vz -= vb * nz * 0.4;
        }
      }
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
