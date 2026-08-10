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

export class TankRulesRuntime {
  readonly tankId: TankId;
  readonly archetypeId: string;
  private readonly matchRules: MatchRules;

  constructor(tankId: TankId, archetypeId: string, matchRules: MatchRules) {
    this.tankId = tankId;
    this.archetypeId = archetypeId;
    this.matchRules = matchRules;
  }

  /** Shared match rules (content pack, mode, difficulty, arena, enemies). */
  get shared(): MatchRules {
    return this.matchRules;
  }

  /** Per-tank resolver seam (currently the match resolver, shared). */
  get resolver(): StatResolver {
    return this.matchRules.resolver;
  }

  movementBlock(): MovementRulesBlock {
    return this.matchRules.movementBlock();
  }
}
