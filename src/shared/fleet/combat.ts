/**
 * Fleet combat helpers (M04): resolve which tank an enemy or world system
 * targets. Stable TankIds are used; array position is never identity.
 */
import type { SystemContext } from '../sim/systems/systemContext';
import type { EnemyState, TankState } from '../types';
import type { TankId } from './ownership';

export function allTankBodies(ctx: SystemContext): TankState[] {
  return ctx.state.fleet.tanks.map((t) => t.body);
}

export function livingTankBodies(ctx: SystemContext): TankState[] {
  return ctx.state.fleet.tanks
    .filter((t) => t.body.deadT <= 0)
    .map((t) => t.body);
}

export function nearestLivingTankBody(
  ctx: SystemContext,
  x: number,
  z: number,
): TankState | null {
  let best: TankState | null = null;
  let bestD = Infinity;
  for (const t of livingTankBodies(ctx)) {
    const d = (t.x - x) ** 2 + (t.z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

export function nearestLivingTankId(
  ctx: SystemContext,
  x: number,
  z: number,
): TankId | null {
  const body = nearestLivingTankBody(ctx, x, z);
  if (!body) return null;
  return ctx.state.fleet.tanks.find((t) => t.body === body)?.id ?? null;
}

/** Tank body an enemy should act toward: its target, else nearest living. */
export function enemyTargetBody(ctx: SystemContext, e: EnemyState): TankState {
  const targeted = ctx.state.fleet.tanks.find(
    (t) => t.id === e.targetTankId && t.body.deadT <= 0,
  );
  if (targeted) return targeted.body;
  const nearest = nearestLivingTankBody(ctx, e.x, e.z);
  if (nearest) return nearest;
  return ctx.state.fleet.tanks[0]?.body ?? (null as never);
}

/** Resolve a tank body by id, with primary-tank compatibility fallback. */
export function tankBodyById(
  ctx: SystemContext,
  tankId: TankId | undefined,
): TankState {
  if (tankId !== undefined) {
    const entity = ctx.state.fleet.tanks.find((t) => t.id === tankId);
    if (entity) return entity.body;
  }
  return ctx.state.fleet.tanks[0].body;
}

export function tankIdOfBody(ctx: SystemContext, body: TankState): TankId | undefined {
  return ctx.state.fleet.tanks.find((t) => t.body === body)?.id;
}
