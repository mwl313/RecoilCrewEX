/**
 * Combat attribution (Fleet Expansion M07).
 *
 * Every player-originated damage request carries attribution captured at
 * creation time. Delayed sources (projectiles, chain reactions, delayed
 * relic effects) retain it; kill-time lookups are never used as a
 * substitute for the captured owner.
 */
import type { PlayerId, TankId, TankStation } from './ownership';
import type { SystemContext } from '../sim/systems/systemContext';
import type { WeaponFireContext } from '../weapons/weaponFireContext';

export type CombatAttributionKind =
  | 'mg'
  | 'cannon'
  | 'dash'
  | 'contact'
  | 'barrel'
  | 'relic'
  | 'environment';

export interface CombatAttribution {
  sourcePlayerId: PlayerId | null;
  sourceTankId: TankId | null;
  sourceStation: TankStation | null;
  sourceKind: CombatAttributionKind;
  sourceWeaponId?: string;
  sourceRelicId?: string;
}

export function environmentAttribution(): CombatAttribution {
  return {
    sourcePlayerId: null,
    sourceTankId: null,
    sourceStation: null,
    sourceKind: 'environment',
  };
}

/** Attribution for a weapon-fired action on the currently active tank. */
export function weaponAttribution(
  ctx: SystemContext,
  kind: 'mg' | 'cannon',
  weaponId?: string,
): CombatAttribution {
  const tankId = ctx.activeTankId ?? ctx.ownership.tankId;
  const ownership = ctx.ownershipFor(tankId);
  const station: TankStation | null =
    ownership.driverPlayerId === ownership.gunnerPlayerId
      ? 'solo'
      : ownership.gunnerPlayerId !== null
        ? 'gunner'
        : null;
  return {
    sourcePlayerId: ownership.gunnerPlayerId,
    sourceTankId: tankId,
    sourceStation: station,
    sourceKind: kind,
    sourceWeaponId: weaponId,
  };
}

/** C2: attribution built from the explicit firing-tank context. */
export function weaponAttributionFor(
  context: WeaponFireContext,
  kind: 'mg' | 'cannon',
  weaponId?: string,
): CombatAttribution {
  const station: TankStation | null =
    context.ownership.driverPlayerId === context.ownership.gunnerPlayerId
      ? 'solo'
      : context.ownership.gunnerPlayerId !== null
        ? 'gunner'
        : null;
  return {
    sourcePlayerId: context.ownership.gunnerPlayerId,
    sourceTankId: context.tankId,
    sourceStation: station,
    sourceKind: kind,
    sourceWeaponId: weaponId,
  };
}

/** Attribution for a driver-action (Dash/roadkill) on a specific tank. */
export function driverAttribution(
  ctx: SystemContext,
  tankId: TankId,
  kind: 'dash' | 'contact',
): CombatAttribution {
  const ownership = ctx.ownershipFor(tankId);
  const station: TankStation | null =
    ownership.driverPlayerId === ownership.gunnerPlayerId
      ? 'solo'
      : ownership.driverPlayerId !== null
        ? 'driver'
        : null;
  return {
    sourcePlayerId: ownership.driverPlayerId,
    sourceTankId: tankId,
    sourceStation: station,
    sourceKind: kind,
  };
}
