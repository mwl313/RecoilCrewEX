/**
 * Selectable tank archetypes (Fleet Expansion M10).
 *
 * Archetypes are sidegrades: each binds a tank definition, a loadout, an
 * allowed control mode set, comparison stats, and a set of stat modifiers
 * applied to the tank's resolver at construction. The server validates every
 * selection; clients never compose arbitrary tank/loadout ids.
 */
import type { TankControlMode, TankId } from './ownership';
import type { StackingRule, StatOperation } from '../stats/statModifier';

export interface ArchetypeStatModifier {
  statId: string;
  operation: StatOperation;
  value: number;
  priority?: number;
  stacking?: StackingRule;
  tags?: readonly string[];
}

export interface VehicleArchetypeDefinition {
  id: string;
  label: string;
  description: string;
  iconAssetId: string;
  tankDefinitionId: string;
  loadoutDefinitionId: string;
  allowedControlModes: TankControlMode[];
  powerRating: number;
  comparisonStats: {
    integrity: number;
    mobility: number;
    firepower: number;
    handling: number;
  };
  modifiers: ArchetypeStatModifier[];
}

const MULT = (statId: string, value: number): ArchetypeStatModifier => ({
  statId,
  operation: 'multiply',
  value,
  priority: 35,
  stacking: 'replace',
  tags: ['archetype'],
  ...(statId === 'weapon.cannonCooldown' ? { operation: 'multiply' as const } : {}),
});

export const VEHICLE_ARCHETYPES: readonly VehicleArchetypeDefinition[] = [
  {
    id: 'archetype.striker',
    label: 'STRIKER',
    description: 'Balanced all-rounder. No extreme specialization.',
    iconAssetId: 'archetype.striker',
    tankDefinitionId: 'tank.default',
    loadoutDefinitionId: 'loadout.default',
    allowedControlModes: ['solo', 'split'],
    powerRating: 5,
    comparisonStats: { integrity: 3, mobility: 3, firepower: 3, handling: 3 },
    modifiers: [],
  },
  {
    id: 'archetype.scout',
    label: 'SCOUT',
    description: 'Speed, steering and Dash. Lower integrity, lighter firepower.',
    iconAssetId: 'archetype.scout',
    tankDefinitionId: 'tank.default',
    loadoutDefinitionId: 'loadout.default',
    allowedControlModes: ['solo', 'split'],
    powerRating: 5,
    comparisonStats: { integrity: 2, mobility: 5, firepower: 2, handling: 4 },
    modifiers: [
      MULT('tank.forwardSpeed', 1.22),
      MULT('tank.accel', 1.18),
      MULT('tank.steerHigh', 1.25),
      MULT('tank.steerLow', 1.25),
      MULT('tank.dashImpulse', 1.2),
      MULT('tank.dashCooldown', 0.8),
      MULT('tank.maxIntegrity', 0.82),
      MULT('weapon.mgDamage', 0.92),
      MULT('weapon.cannonDamage', 0.92),
    ],
  },
  {
    id: 'archetype.vanguard',
    label: 'VANGUARD',
    description: 'High integrity and stability. Slower acceleration and steering.',
    iconAssetId: 'archetype.vanguard',
    tankDefinitionId: 'tank.default',
    loadoutDefinitionId: 'loadout.default',
    allowedControlModes: ['solo', 'split'],
    powerRating: 5,
    comparisonStats: { integrity: 5, mobility: 2, firepower: 3, handling: 2 },
    modifiers: [
      MULT('tank.maxIntegrity', 1.3),
      MULT('tank.forwardSpeed', 0.9),
      MULT('tank.accel', 0.82),
      MULT('tank.steerHigh', 0.85),
      MULT('tank.steerLow', 0.85),
      MULT('tank.recoilImpulse', 0.85),
    ],
  },
  {
    id: 'archetype.siege',
    label: 'SIEGE',
    description: 'Cannon power and splash. Long reload and poor mobility.',
    iconAssetId: 'archetype.siege',
    tankDefinitionId: 'tank.default',
    loadoutDefinitionId: 'loadout.default',
    allowedControlModes: ['solo', 'split'],
    powerRating: 5,
    comparisonStats: { integrity: 3, mobility: 2, firepower: 5, handling: 2 },
    modifiers: [
      MULT('weapon.cannonDamage', 1.28),
      MULT('weapon.chargeFullSplashRadiusMultiplier', 1.2),
      MULT('weapon.cannonCooldown', 1.25),
      MULT('weapon.mgDamage', 0.88),
      MULT('tank.forwardSpeed', 0.88),
      MULT('tank.accel', 0.85),
      MULT('tank.steerHigh', 0.9),
      MULT('tank.steerLow', 0.9),
    ],
  },
];

export function archetypeById(id: string): VehicleArchetypeDefinition | null {
  return VEHICLE_ARCHETYPES.find((a) => a.id === id) ?? null;
}

export function defaultArchetypeId(): string {
  return 'archetype.striker';
}

/** Validate the registry against resolved content at match build time. */
export function validateArchetypeRegistry(
  hasTank: (id: string) => boolean,
  hasLoadout: (id: string) => boolean,
): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const archetype of VEHICLE_ARCHETYPES) {
    if (ids.has(archetype.id)) errors.push(`duplicate archetype ${archetype.id}`);
    ids.add(archetype.id);
    if (!hasTank(archetype.tankDefinitionId)) {
      errors.push(`${archetype.id} references missing tank ${archetype.tankDefinitionId}`);
    }
    if (!hasLoadout(archetype.loadoutDefinitionId)) {
      errors.push(`${archetype.id} references missing loadout ${archetype.loadoutDefinitionId}`);
    }
    if (archetype.powerRating < 1 || archetype.powerRating > 10) {
      errors.push(`${archetype.id} powerRating out of range`);
    }
  }
  return errors;
}

export function archetypeModifierSource(tankId: TankId, archetypeId: string): string {
  return `archetype:${tankId}:${archetypeId}`;
}

/** Resolved archetype factor for one stat (1 = no archetype change). */
export function archetypeFactorFor(archetypeId: string, statId: string): number {
  const archetype = archetypeById(archetypeId);
  if (!archetype) return 1;
  let factor = 1;
  for (const mod of archetype.modifiers) {
    if (mod.statId === statId && mod.operation === 'multiply') factor *= mod.value;
  }
  return factor;
}
