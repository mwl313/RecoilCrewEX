/**
 * Generic 1–4 player fleet lobby model (Fleet Expansion M05).
 *
 * The host owns the fleet structure (preset or custom tank slots); players
 * claim stations inside it. The server never trusts a client-submitted final
 * fleet; it only applies validated requests to its authoritative layout.
 */
import type { PlayerId, TankControlMode, TankId, TankStation } from './ownership';
import { TANK_STATIONS } from './ownership';
import { identityColorForTank, type TankIdentityColorId } from './tankIdentity';

export type FleetPresetId =
  | 'sharedCrew'
  | 'dualAssault'
  | 'mixedCrew'
  | 'twoCrews'
  | 'fullSquadron'
  | 'custom';

export interface FleetStationSlotView {
  station: TankStation;
  playerId: PlayerId | null;
}

export interface FleetTankSlotView {
  tankId: TankId;
  /** C4: stable server-assigned identity color for this tank slot. */
  identityColorId: TankIdentityColorId;
  controlMode: TankControlMode;
  archetypeId: string;
  stations: FleetStationSlotView[];
}

export interface FleetLobbyView {
  revision: number;
  preset: FleetPresetId;
  tanks: FleetTankSlotView[];
}

export interface FleetLobbyValidation {
  valid: boolean;
  errors: string[];
}

export function stationsForMode(mode: TankControlMode): TankStation[] {
  return mode === 'solo' ? ['solo'] : ['driver', 'gunner'];
}

/** Presets only create layout data; gameplay never branches on preset names. */
export function presetTanks(preset: FleetPresetId): Array<{ tankId: TankId; controlMode: TankControlMode }> {
  switch (preset) {
    case 'dualAssault':
      return [
        { tankId: 0, controlMode: 'solo' },
        { tankId: 1, controlMode: 'solo' },
      ];
    case 'mixedCrew':
      return [
        { tankId: 0, controlMode: 'split' },
        { tankId: 1, controlMode: 'solo' },
      ];
    case 'twoCrews':
      return [
        { tankId: 0, controlMode: 'split' },
        { tankId: 1, controlMode: 'split' },
      ];
    case 'fullSquadron':
      return [0, 1, 2, 3].map((tankId) => ({ tankId, controlMode: 'solo' as const }));
    case 'custom':
      return [];
    case 'sharedCrew':
    default:
      return [{ tankId: 0, controlMode: 'split' }];
  }
}

export function emptyFleetLobby(preset: FleetPresetId = 'sharedCrew'): FleetLobbyView {
  return {
    revision: 0,
    preset,
    tanks: presetTanks(preset).map(({ tankId, controlMode }) => ({
      tankId,
      identityColorId: identityColorForTank(tankId).id,
      controlMode,
      archetypeId: 'tank.default',
      stations: stationsForMode(controlMode).map((station) => ({ station, playerId: null })),
    })),
  };
}

/**
 * Validate layout invariants (design 7.1/7.2): 1–4 tanks, unique stations
 * per tank, one player per station, one station per player, no unassigned
 * player, and no station occupied by a disconnected player.
 */
export function validateFleetLobby(
  layout: FleetLobbyView,
  players: ReadonlyArray<{ playerId: PlayerId; connected: boolean }>,
): FleetLobbyValidation {
  const errors: string[] = [];
  if (layout.tanks.length < 1 || layout.tanks.length > 4) {
    errors.push(`fleet must contain 1-4 tanks (has ${layout.tanks.length})`);
  }
  const stationSeen = new Set<string>();
  const playerSeen = new Set<PlayerId>();
  const playerConnected = new Map(players.map((p) => [p.playerId, p.connected]));
  for (const tank of layout.tanks) {
    const required = stationsForMode(tank.controlMode);
    if (tank.stations.length !== required.length) {
      errors.push(`tank ${tank.tankId} requires stations ${required.join('/')}`);
    }
    for (const slot of tank.stations) {
      const key = `${tank.tankId}:${slot.station}`;
      if (stationSeen.has(key)) errors.push(`station ${slot.station} duplicated on tank ${tank.tankId}`);
      stationSeen.add(key);
      if (slot.playerId !== null) {
        if (playerSeen.has(slot.playerId)) {
          errors.push(`player ${slot.playerId} assigned more than once`);
        }
        playerSeen.add(slot.playerId);
        if (playerConnected.get(slot.playerId) === false) {
          errors.push(`player ${slot.playerId} is disconnected`);
        }
      }
    }
  }
  for (const player of players) {
    if (player.connected && !playerSeen.has(player.playerId)) {
      errors.push(`connected player ${player.playerId} has no station`);
    }
  }
  return { valid: errors.length === 0, errors };
}

/** Assigned players from a layout (station order, tank order). */
export function fleetLobbyAssignments(
  layout: FleetLobbyView,
): Array<{ playerId: PlayerId; tankId: TankId; station: TankStation }> {
  const out: Array<{ playerId: PlayerId; tankId: TankId; station: TankStation }> = [];
  for (const tank of layout.tanks) {
    for (const slot of tank.stations) {
      if (slot.playerId !== null) {
        out.push({ playerId: slot.playerId, tankId: tank.tankId, station: slot.station });
      }
    }
  }
  return out;
}

export function isFleetStation(value: unknown): value is TankStation {
  return typeof value === 'string' && (TANK_STATIONS as readonly string[]).includes(value);
}

export function isFleetPreset(value: unknown): value is FleetPresetId {
  return (
    typeof value === 'string' &&
    ['sharedCrew', 'dualAssault', 'mixedCrew', 'twoCrews', 'fullSquadron', 'custom'].includes(value)
  );
}
