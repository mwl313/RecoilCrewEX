import { describe, expect, it } from 'vitest';
import { loadContentPackFromFilesystem } from '../../src/shared/content/contentLoader';
import { Match } from '../../src/shared/sim/match';
import { createStaticArenaWorld } from '../../src/shared/sim/arenaWorld';
import {
  emptyFleetLobby,
  fleetLobbyAssignments,
  validateFleetLobby,
} from '../../src/shared/fleet/lobby';
import type { PlayerAssignment } from '../../src/shared/fleet/ownership';
import { identityColorForTank } from '../../src/shared/fleet/tankIdentity';

const pack = loadContentPackFromFilesystem('content');
const world = createStaticArenaWorld();

function playerIds(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `p${i + 1}`);
}

describe('all valid fleet compositions (M11)', () => {
  const cases: Array<{
    name: string;
    preset: 'sharedCrew' | 'dualAssault' | 'mixedCrew' | 'twoCrews' | 'fullSquadron' | 'custom';
    players: number;
    expectedTanks: number;
    expectedModes: Array<'solo' | 'split'>;
  }> = [
    { name: '1 player / 1 Solo tank', preset: 'custom', players: 1, expectedTanks: 1, expectedModes: ['solo'] },
    { name: '2 players / 1 Split tank', preset: 'sharedCrew', players: 2, expectedTanks: 1, expectedModes: ['split'] },
    { name: '2 players / 2 Solo tanks', preset: 'dualAssault', players: 2, expectedTanks: 2, expectedModes: ['solo', 'solo'] },
    { name: '3 players / Split + Solo', preset: 'mixedCrew', players: 3, expectedTanks: 2, expectedModes: ['split', 'solo'] },
    { name: '3 players / 3 Solo tanks', preset: 'custom', players: 3, expectedTanks: 3, expectedModes: ['solo', 'solo', 'solo'] },
    { name: '4 players / 2 Split tanks', preset: 'twoCrews', players: 4, expectedTanks: 2, expectedModes: ['split', 'split'] },
    { name: '4 players / Split + 2 Solo', preset: 'custom', players: 4, expectedTanks: 3, expectedModes: ['split', 'solo', 'solo'] },
    { name: '4 players / 4 Solo tanks', preset: 'fullSquadron', players: 4, expectedTanks: 4, expectedModes: ['solo', 'solo', 'solo', 'solo'] },
  ];

  for (const c of cases) {
    it(c.name, () => {
      const layout = emptyFleetLobby(c.preset);
      if (c.preset === 'custom') {
        // Build the custom layouts by mutating preset data.
        if (c.name.startsWith('1 player')) {
          layout.tanks = [{ tankId: 0, identityColorId: identityColorForTank(0).id, controlMode: 'solo', archetypeId: 'archetype.striker', stations: [{ station: 'solo', playerId: null }] }];
        } else if (c.name.startsWith('3 players / 3')) {
          layout.tanks = [0, 1, 2].map((tankId) => ({
            tankId,
            identityColorId: identityColorForTank(tankId).id,
            controlMode: 'solo' as const,
            archetypeId: 'archetype.striker',
            stations: [{ station: 'solo' as const, playerId: null }],
          }));
        } else if (c.name.startsWith('4 players / Split + 2')) {
          layout.tanks = [
            { tankId: 0, identityColorId: identityColorForTank(0).id, controlMode: 'split' as const, archetypeId: 'archetype.striker', stations: [{ station: 'driver' as const, playerId: null }, { station: 'gunner' as const, playerId: null }] },
            { tankId: 1, identityColorId: identityColorForTank(1).id, controlMode: 'solo' as const, archetypeId: 'archetype.striker', stations: [{ station: 'solo' as const, playerId: null }] },
            { tankId: 2, identityColorId: identityColorForTank(2).id, controlMode: 'solo' as const, archetypeId: 'archetype.striker', stations: [{ station: 'solo' as const, playerId: null }] },
          ];
        }
      }
      const ids = playerIds(c.players);
      let index = 0;
      for (const tank of layout.tanks) {
        for (const slot of tank.stations) {
          if (index < ids.length) slot.playerId = ids[index++];
        }
      }
      const validation = validateFleetLobby(
        layout,
        ids.map((playerId) => ({ playerId, connected: true })),
      );
      expect(validation.valid).toBe(true);
      const assignments: PlayerAssignment[] = fleetLobbyAssignments(layout).map((a) => ({
        ...a,
        playerId: a.playerId,
      }));
      const m = new Match(`m11-${c.name.replace(/\W+/g, '-')}`, 'none', pack, world, 'mode.mainStage', assignments);
      expect(m.state.fleet.tanks).toHaveLength(c.expectedTanks);
      expect(m.state.fleet.tanks.map((t) => t.controlMode)).toEqual(c.expectedModes);
      expect(m.state.fleet.players).toHaveLength(c.players);
      expect(m.runtime.fleetSystem.tanks.size).toBe(c.expectedTanks);
      expect(m.getAssignments()).toHaveLength(c.players);
    });
  }

  it('rejects invalid layouts: duplicate station, unassigned player, two stations per player', () => {
    const layout = emptyFleetLobby('sharedCrew');
    layout.tanks[0].stations[0].playerId = 'a';
    layout.tanks[0].stations[1].playerId = 'a';
    const check = validateFleetLobby(layout, [
      { playerId: 'a', connected: true },
      { playerId: 'b', connected: true },
    ]);
    expect(check.valid).toBe(false);
    expect(check.errors.join(' ')).toContain('assigned more than once');

    const soloExtra = emptyFleetLobby('dualAssault');
    soloExtra.tanks[0].stations[0].playerId = 'a';
    soloExtra.tanks[1].stations[0].playerId = 'b';
    const missing = validateFleetLobby(soloExtra, [
      { playerId: 'a', connected: true },
      { playerId: 'b', connected: true },
      { playerId: 'c', connected: true },
    ]);
    expect(missing.valid).toBe(false);
    expect(missing.errors.join(' ')).toContain('no station');
  });
});
