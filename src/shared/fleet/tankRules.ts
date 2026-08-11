/**
 * Per-tank resolved rules (Fleet Expansion M03, corrected C2).
 *
 * Every `TankRuntime` owns a real `StatResolver`, seeded from the same
 * match base block and difficulty modifiers but completely independent of
 * the match resolver and of every other tank. Archetype modifiers are
 * installed as tank-local, namespaced resolver modifiers; upgrade/relic/
 * temporary modifiers plug into the same API in later correction phases.
 */
import type { MatchRules } from '../rules/matchRules';
import type { TankId } from './ownership';
import type { MovementRulesBlock } from '../stats/rulesRevision';
import type { StatModifier } from '../stats/statModifier';
import { StatResolver } from '../stats/statResolver';
import { MOVEMENT_STAT_IDS, TANK_STAT_IDS, WEAPON_STAT_IDS } from '../stats/statIds';
import type { GameConfig } from '../config';
import type { TankRigDefinition } from '../content/schemas/tank';
import { archetypeById } from './archetypes';

export class TankRulesRuntime {
  readonly tankId: TankId;
  readonly archetypeId: string;
  /** C9: bound tank/loadout definitions from the archetype registry. */
  readonly tankDefinitionId: string;
  readonly loadoutDefinitionId: string;
  /** C2: genuinely independent per-tank resolver (never the match resolver). */
  readonly resolver: StatResolver;
  private readonly matchRules: MatchRules;
  private tankRulesRev = 1;
  private tankMovementRev = 1;
  private dirty = false;
  private configCache: GameConfig | null = null;
  private movementCache: MovementRulesBlock | null = null;

  constructor(tankId: TankId, archetypeId: string, matchRules: MatchRules) {
    this.tankId = tankId;
    this.archetypeId = archetypeId;
    this.matchRules = matchRules;
    const archetype = archetypeById(archetypeId);
    this.tankDefinitionId = archetype?.tankDefinitionId ?? matchRules.tank.id;
    this.loadoutDefinitionId = archetype?.loadoutDefinitionId ?? matchRules.loadout.id;
    this.resolver = matchRules.createTankResolver();
    this.resolver.onChange = (stat) => {
      this.tankRulesRev++;
      if (MOVEMENT_STAT_IDS.has(stat)) this.tankMovementRev++;
      this.dirty = true;
      this.configCache = null;
      this.movementCache = null;
    };
    if (archetype) {
      const source = `archetype:${tankId}:${archetypeId}`;
      for (const modifier of archetype.modifiers) {
        this.resolver.addModifier({
          id: `${source}:${modifier.statId}`,
          stat: modifier.statId,
          operation: modifier.operation,
          value: modifier.value,
          source,
          priority: modifier.priority ?? 0,
          stacking: modifier.stacking ?? 'replace',
          ...(modifier.tags ? { tags: modifier.tags } : {}),
        });
        // The authored cooldown stat is `weapon.cannonCooldown`, but the
        // authoritative per-tank cooldown is composed from the match-level
        // `match.cannonCooldown` (difficulty overrides target it). Mirror the
        // archetype factor so per-tank resolution stays authoritative.
        if (modifier.statId === 'weapon.cannonCooldown') {
          this.resolver.addModifier({
            id: `${source}:match.cannonCooldown`,
            stat: 'match.cannonCooldown',
            operation: modifier.operation,
            value: modifier.value,
            source,
            priority: modifier.priority ?? 0,
            stacking: modifier.stacking ?? 'replace',
          });
        }
      }
    }
  }

  /** Shared match rules (content pack, mode, difficulty, arena, enemies). */
  get shared(): MatchRules {
    return this.matchRules;
  }

  /** Resolved rig for this tank's weapon mount geometry. */
  get rig(): TankRigDefinition {
    return this.matchRules.tank.rig;
  }

  get rulesRevision(): number {
    return this.tankRulesRev;
  }

  get movementRulesRevision(): number {
    return this.tankMovementRev;
  }

  /** Per-tank resolved stat from the independent resolver. */
  resolve(statId: string): number {
    // Compose over the match resolver's current value (difficulty and any
    // still-match-scoped upgrade/relic modifiers) so tank-local modifiers
    // layer on top without sharing modifier state. Until C3/C6 migrate
    // progression/relic modifiers onto tanks, this keeps single-tank weapon
    // behavior byte-identical while isolating per-tank additions.
    const matchBase = this.matchRules.resolver.resolve(statId);
    return this.resolver.resolveWithBase(statId, matchBase);
  }

  /** Authored base value for the stat (cap math / diagnostics). */
  getBase(statId: string): number {
    return this.resolver.getBase(statId);
  }

  /** Frozen GameConfig projection resolved for this tank only. */
  get config(): GameConfig {
    if (this.dirty || !this.configCache) this.refreshConfig();
    return this.configCache!;
  }

  addModifier(modifier: StatModifier): void {
    this.resolver.addModifier(modifier);
  }

  removeModifier(id: string): boolean {
    return this.resolver.removeModifier(id);
  }

  removeModifiersBySource(source: string): void {
    this.resolver.removeModifiersBySource(source);
  }

  removeModifiersBySourcePrefix(prefix: string): void {
    this.resolver.removeModifiersBySourcePrefix(prefix);
  }

  clearModifiers(): void {
    this.resolver.clearModifiers();
  }

  /** Expire timed tank-local modifiers; advances this tank's revision only. */
  updateTimedModifiers(dt: number): void {
    this.resolver.update(dt);
  }

  /** Source identifiers of installed tank-local modifiers (diagnostics). */
  modifierSources(): string[] {
    return this.resolver.modifierSources();
  }

  /** Compact resolved movement/weapon block for this tank (client-ready). */
  movementBlock(): MovementRulesBlock {
    if (this.movementCache && !this.dirty) return this.movementCache;
    const source = this.matchRules.movementBlock();
    const block: MovementRulesBlock = {
      tank: { ...source.tank },
      match: { ...source.match },
      turret: { ...source.turret },
      weapon: { ...source.weapon } as MovementRulesBlock['weapon'],
      tankRig: source.tankRig,
    };
    const tank = block.tank as unknown as Record<string, number>;
    for (const statId of TANK_STAT_IDS) {
      const key = statId.slice('tank.'.length);
      if (key in tank) tank[key] = this.resolve(statId);
    }
    const weapon = block.weapon as unknown as Record<string, number>;
    for (const statId of WEAPON_STAT_IDS) {
      const key = statId.slice('weapon.'.length);
      if (key in weapon) weapon[key] = this.resolve(statId);
    }
    this.movementCache = block;
    this.dirty = false;
    return block;
  }

  private refreshConfig(): void {
    const base = this.matchRules.config;
    const config: GameConfig = { ...base };
    config.tank = { ...base.tank };
    for (const statId of TANK_STAT_IDS) {
      const key = statId.slice('tank.'.length);
      if (key in config.tank) {
        (config.tank as unknown as Record<string, number>)[key] = this.resolve(statId);
      }
    }
    config.weapons = { ...base.weapons };
    for (const statId of WEAPON_STAT_IDS) {
      const key = statId.slice('weapon.'.length);
      if (key in config.weapons) {
        (config.weapons as Record<string, number>)[key] = this.resolve(statId);
      }
    }
    this.configCache = config;
    this.dirty = false;
  }
}
