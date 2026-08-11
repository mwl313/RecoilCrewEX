/**
 * Shared tank identity palette (Fleet Correction C4, design §11).
 *
 * Dependency-free: no Three.js, no content imports. The server assigns one
 * semantic identity color to every tank slot; clients render it for XP
 * shards, world markers, minimap, lobby, HUD, results, and nameplates.
 */
import type { TankId } from './ownership';

export type TankIdentityColorId =
  | 'fleet-blue'
  | 'fleet-violet'
  | 'fleet-lime'
  | 'fleet-magenta';

export interface TankIdentityColor {
  id: TankIdentityColorId;
  /** CSS hex (shared renderers convert to their own color space). */
  hex: string;
  /** 0xRRGGBB numeric (Three.js-friendly). */
  numeric: number;
}

/** Stable slot order; TankId 0 → fleet-blue, 1 → fleet-violet, ... */
export const TANK_IDENTITY_COLORS: readonly TankIdentityColor[] = Object.freeze([
  { id: 'fleet-blue', hex: '#3C8DFF', numeric: 0x3c8dff },
  { id: 'fleet-violet', hex: '#B36CFF', numeric: 0xb36cff },
  { id: 'fleet-lime', hex: '#A4E64D', numeric: 0xa4e64d },
  { id: 'fleet-magenta', hex: '#FF5FA2', numeric: 0xff5fa2 },
]);

/** Original neutral XP color used after a shard neutralizes. */
export const NEUTRAL_XP_COLOR = Object.freeze({
  id: 'neutral-xp' as const,
  hex: '#8FE8FF',
  numeric: 0x8fe8ff,
});

export const TANK_IDENTITY_COLOR_IDS: readonly TankIdentityColorId[] = Object.freeze(
  TANK_IDENTITY_COLORS.map((c) => c.id),
);

export function identityColorForTank(tankId: TankId): TankIdentityColor {
  return TANK_IDENTITY_COLORS[tankId % TANK_IDENTITY_COLORS.length] ?? TANK_IDENTITY_COLORS[0];
}

export function identityColorById(id: TankIdentityColorId): TankIdentityColor {
  return TANK_IDENTITY_COLORS.find((c) => c.id === id) ?? TANK_IDENTITY_COLORS[0];
}

export function isTankIdentityColorId(value: unknown): value is TankIdentityColorId {
  return typeof value === 'string' && (TANK_IDENTITY_COLOR_IDS as readonly string[]).includes(value);
}
