/**
 * Generic player/tank/station ownership primitives (Fleet Expansion M01).
 *
 * These are the stable semantic identities the fleet architecture is built
 * on. Array position is never identity. During M01 the game still runs one
 * tank, but every ownership record already uses these primitives so later
 * milestones can grow the fleet without redefining identity.
 */

export type PlayerId = string;
export type TankId = number;
export type TankControlMode = 'solo' | 'split';
export type TankStation = 'solo' | 'driver' | 'gunner';

/** Authoritative binding between one player and one station on one tank. */
export interface PlayerAssignment {
  playerId: PlayerId;
  tankId: TankId;
  station: TankStation;
}

/** Per-match authoritative ownership context for one simulated tank. */
export interface MatchOwnership {
  tankId: TankId;
  /** Player currently owning the Driver station of this tank, if assigned. */
  driverPlayerId: PlayerId | null;
  /** Player currently owning the Gunner station of this tank, if assigned. */
  gunnerPlayerId: PlayerId | null;
  /** Per-tank station ownership (M04+; primary fields mirror tankId). */
  byTank: Map<TankId, { driverPlayerId: PlayerId | null; gunnerPlayerId: PlayerId | null }>;
}

/** Compatibility tank id used while the fleet still contains one tank. */
export const FLEET_DEFAULT_TANK_ID: TankId = 0;

export const TANK_STATIONS: readonly TankStation[] = ['solo', 'driver', 'gunner'];

export function stationControlMode(station: TankStation): TankControlMode {
  return station === 'solo' ? 'solo' : 'split';
}

/** Map the legacy role name ('single' included) onto a generic station. */
export function roleToStation(role: 'driver' | 'gunner' | 'single'): TankStation {
  return role === 'single' ? 'solo' : role;
}

export function singlePlayerAssignment(playerId: PlayerId = 'single'): PlayerAssignment {
  return { playerId, tankId: FLEET_DEFAULT_TANK_ID, station: 'solo' };
}

export function splitPlayerAssignment(
  playerId: PlayerId,
  role: 'driver' | 'gunner',
): PlayerAssignment {
  return { playerId, tankId: FLEET_DEFAULT_TANK_ID, station: role };
}

export function createMatchOwnership(tankId: TankId = FLEET_DEFAULT_TANK_ID): MatchOwnership {
  const ownership: MatchOwnership = {
    tankId,
    driverPlayerId: null,
    gunnerPlayerId: null,
    byTank: new Map(),
  };
  ownership.byTank.set(tankId, { driverPlayerId: null, gunnerPlayerId: null });
  return ownership;
}

/** Per-tank station ownership record (created on demand). */
export function ownershipForTank(
  ownership: MatchOwnership,
  tankId: TankId,
): { driverPlayerId: PlayerId | null; gunnerPlayerId: PlayerId | null } {
  let record = ownership.byTank.get(tankId);
  if (!record) {
    record = { driverPlayerId: null, gunnerPlayerId: null };
    ownership.byTank.set(tankId, record);
  }
  return record;
}

/**
 * Build the compatibility assignments for a room/match. Single Player is one
 * solo station; classic multiplayer is one split tank with driver/gunner
 * seats. The current game only ever produces these two shapes.
 */
export function defaultAssignments(
  sessionKind: 'singlePlayer' | 'multiplayer',
  players: ReadonlyArray<{ playerId: PlayerId; seat: 'driver' | 'gunner' }>,
): PlayerAssignment[] {
  if (sessionKind === 'singlePlayer' || players.length === 0) {
    return [singlePlayerAssignment()];
  }
  return players.map((p) => splitPlayerAssignment(p.playerId, p.seat));
}

export interface FleetAssignmentValidation {
  valid: boolean;
  errors: string[];
}

/**
 * Validate the invariant every fleet layout must satisfy:
 * - each player assigned at most once;
 * - each station on each tank occupied at most once;
 * - a solo tank has no extra occupants.
 */
export function validateFleetAssignments(
  assignments: readonly PlayerAssignment[],
): FleetAssignmentValidation {
  const errors: string[] = [];
  const playerSeen = new Set<PlayerId>();
  const stationSeen = new Set<string>();
  assignments.forEach((a, i) => {
    if (playerSeen.has(a.playerId)) {
      errors.push(`player ${a.playerId} assigned more than once`);
    }
    playerSeen.add(a.playerId);
    const key = `${a.tankId}:${a.station}`;
    if (stationSeen.has(key)) {
      errors.push(`station ${a.station} on tank ${a.tankId} occupied more than once`);
    }
    stationSeen.add(key);
    if (a.station === 'solo') {
      const extra = assignments.some((o, j) => j !== i && o.tankId === a.tankId);
      if (extra) errors.push(`solo tank ${a.tankId} has extra occupants`);
    }
  });
  return { valid: errors.length === 0, errors };
}
