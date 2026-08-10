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
