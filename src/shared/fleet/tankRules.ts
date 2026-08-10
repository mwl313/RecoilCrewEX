/**
 * Per-tank resolved rules (Fleet Expansion M03).
 *
 * Every `TankRuntime` owns a `TankRulesRuntime` so no global resolver can
 * silently own all tanks. During M03 the per-tank runtime delegates to the
 * match's shared `StatResolver`; per-tank modifier sources (player upgrades,
 * relics, archetypes) plug into this seam in M08/M10.
 */
import type { MatchRules } from '../rules/matchRules';
import type { TankId } from './ownership';
import type { MovementRulesBlock } from '../stats/rulesRevision';
import type { StatResolver } from '../stats/statResolver';
import { archetypeFactorFor } from './archetypes';
import { TANK_STAT_IDS } from '../stats/statIds';

export class TankRulesRuntime {
  readonly tankId: TankId;
  readonly archetypeId: string;
  private readonly matchRules: MatchRules;
  private readonly factors = new Map<string, number>();

  constructor(tankId: TankId, archetypeId: string, matchRules: MatchRules) {
    this.tankId = tankId;
    this.archetypeId = archetypeId;
    this.matchRules = matchRules;
    for (const statId of TANK_STAT_IDS) {
      const factor = archetypeFactorFor(archetypeId, statId);
      if (factor !== 1) this.factors.set(statId, factor);
    }
    for (const statId of ['weapon.mgDamage', 'weapon.cannonDamage', 'weapon.cannonCooldown']) {
      const factor = archetypeFactorFor(archetypeId, statId);
      if (factor !== 1) this.factors.set(statId, factor);
    }
  }

  /** Shared match rules (content pack, mode, difficulty, arena, enemies). */
  get shared(): MatchRules {
    return this.matchRules;
  }

  /** Per-tank resolver seam (currently the match resolver, shared). */
  get resolver(): StatResolver {
    return this.matchRules.resolver;
  }

  /** Per-tank resolved stat: shared resolver × archetype factor. */
  resolve(statId: string): number {
    const base = this.matchRules.resolver.resolve(statId);
    const factor = this.factors.get(statId);
    return factor === undefined ? base : base * factor;
  }

  movementBlock(): MovementRulesBlock {
    const block = this.matchRules.movementBlock();
    const tank = block.tank as unknown as Record<string, number>;
    for (const statId of TANK_STAT_IDS) {
      if (!this.factors.has(statId)) continue;
      const key = statId.slice('tank.'.length);
      if (key in tank) tank[key] = this.resolve(statId);
    }
    return block;
  }
}
