/**
 * Fleet combat helpers (M04): resolve which tank an enemy or world system
 * targets. Stable TankIds are used; array position is never identity.
 */
import type { SystemContext } from '../sim/systems/systemContext';
import type { EnemyState, TankState } from '../types';
import type { TankId } from './ownership';

/**
 * Development assertion for invalid TankIds. Fleet-critical authority must
 * never silently fall back to another tank; in tests/dev this throws, and
 * callers use the nullable lookup to reject safely.
 */
export function assertValidTankId(tankId: TankId | null | undefined): asserts tankId is TankId {
  if (typeof tankId !== 'number' || !Number.isInteger(tankId) || tankId < 0) {
    throw new Error(`invalid TankId: ${String(tankId)}`);
  }
}

/**
 * Development assertion that a TankId is structurally valid AND exists in
 * the authoritative fleet. Fleet-critical code uses this so a missing id is
 * caught in dev instead of silently falling back to another tank.
 */
export function assertTankExists(
  ctx: SystemContext,
  tankId: TankId | null | undefined,
): asserts tankId is TankId {
  assertValidTankId(tankId);
  if (!ctx.state.fleet.tanks.some((t) => t.id === tankId)) {
    throw new Error(`unknown TankId: ${String(tankId)}`);
  }
}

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
export function enemyTargetBody(ctx: SystemContext, e: EnemyState): TankState | null {
  const targeted = ctx.state.fleet.tanks.find(
    (t) => t.id === e.targetTankId && t.body.deadT <= 0,
  );
  if (targeted) return targeted.body;
  const nearest = nearestLivingTankBody(ctx, e.x, e.z);
  return nearest;
}

/**
 * Resolve a tank body by id. Returns null for missing/invalid ids; callers
 * must reject rather than silently mutating another tank.
 */
export function tankBodyByIdOrNull(
  ctx: SystemContext,
  tankId: TankId | null | undefined,
): TankState | null {
  if (tankId === null || tankId === undefined) return null;
  const entity = ctx.state.fleet.tanks.find((t) => t.id === tankId);
  return entity?.body ?? null;
}

export function tankIdOfBody(ctx: SystemContext, body: TankState): TankId | undefined {
  return ctx.state.fleet.tanks.find((t) => t.body === body)?.id;
}
