import { describe, expect, it } from 'vitest';
import {
  createMatchOwnership,
  defaultAssignments,
  FLEET_DEFAULT_TANK_ID,
  roleToStation,
  singlePlayerAssignment,
  splitPlayerAssignment,
  stationControlMode,
  validateFleetAssignments,
  type PlayerAssignment,
} from '../../src/shared/fleet/ownership';

describe('fleet ownership primitives (M01)', () => {
  it('maps legacy roles onto generic stations', () => {
    expect(roleToStation('driver')).toBe('driver');
    expect(roleToStation('gunner')).toBe('gunner');
    expect(roleToStation('single')).toBe('solo');
    expect(stationControlMode('solo')).toBe('solo');
    expect(stationControlMode('driver')).toBe('split');
    expect(stationControlMode('gunner')).toBe('split');
  });

  it('builds the two compatibility assignment shapes', () => {
    expect(singlePlayerAssignment('me')).toEqual({
      playerId: 'me',
      tankId: FLEET_DEFAULT_TANK_ID,
      station: 'solo',
    });
    expect(splitPlayerAssignment('a', 'driver')).toEqual({
      playerId: 'a',
      tankId: FLEET_DEFAULT_TANK_ID,
      station: 'driver',
    });
    const solo = defaultAssignments('singlePlayer', []);
    expect(solo).toHaveLength(1);
    expect(solo[0].station).toBe('solo');
    const split = defaultAssignments('multiplayer', [
      { playerId: 'a', seat: 'driver' },
      { playerId: 'b', seat: 'gunner' },
    ]);
    expect(split).toEqual([
      { playerId: 'a', tankId: 0, station: 'driver' },
      { playerId: 'b', tankId: 0, station: 'gunner' },
    ]);
    expect(validateFleetAssignments(split).valid).toBe(true);
  });

  it('rejects duplicate players, duplicate stations, and solo extra seats', () => {
    const duplicates: PlayerAssignment[] = [
      { playerId: 'a', tankId: 0, station: 'driver' },
      { playerId: 'a', tankId: 0, station: 'gunner' },
    ];
    const dupCheck = validateFleetAssignments(duplicates);
    expect(dupCheck.valid).toBe(false);
    expect(dupCheck.errors.join(' ')).toContain('assigned more than once');

    const twoDrivers: PlayerAssignment[] = [
      { playerId: 'a', tankId: 0, station: 'driver' },
      { playerId: 'b', tankId: 0, station: 'driver' },
    ];
    const stationCheck = validateFleetAssignments(twoDrivers);
    expect(stationCheck.valid).toBe(false);
    expect(stationCheck.errors.join(' ')).toContain('occupied more than once');

    const soloExtra: PlayerAssignment[] = [
      { playerId: 'a', tankId: 0, station: 'solo' },
      { playerId: 'b', tankId: 0, station: 'gunner' },
    ];
    const soloCheck = validateFleetAssignments(soloExtra);
    expect(soloCheck.valid).toBe(false);
    expect(soloCheck.errors.join(' ')).toContain('extra occupants');
  });

  it('keeps ownership identity stable and tank-scoped', () => {
    const ownership = createMatchOwnership(0);
    ownership.driverPlayerId = 'a';
    ownership.gunnerPlayerId = 'b';
    expect(ownership.tankId).toBe(0);
    expect(ownership.driverPlayerId).toBe('a');
    expect(ownership.gunnerPlayerId).toBe('b');
    // Re-creating ownership never leaks another tank's players.
    const other = createMatchOwnership(1);
    expect(other.driverPlayerId).toBeNull();
    expect(other.gunnerPlayerId).toBeNull();
  });
});
