/**
 * Explicit weapon firing context (Fleet Correction C2, design §8).
 *
 * Every weapon path must read the firing tank's entity, rules, loadout, and
 * ownership from this context — never the primary compatibility tank or the
 * match resolver.
 */
import type { TankEntityState } from '../fleet/state';
import type { TankRulesRuntime } from '../fleet/tankRules';
import type { PlayerId, TankId } from '../fleet/ownership';
import type { LoadoutRuntime } from './loadoutRuntime';

export interface WeaponFireContext {
  tankId: TankId;
  entity: TankEntityState;
  rules: TankRulesRuntime;
  loadout: LoadoutRuntime;
  ownership: {
    driverPlayerId: PlayerId | null;
    gunnerPlayerId: PlayerId | null;
  };
  actionSeq?: number;
}
