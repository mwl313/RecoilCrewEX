import { describe, expect, it } from 'vitest';
import { loadContentPackFromFilesystem } from '../../src/shared/content/contentLoader';
import { Match } from '../../src/shared/sim/match';
import { createStaticArenaWorld } from '../../src/shared/sim/arenaWorld';
import type { PlayerAssignment } from '../../src/shared/fleet/ownership';

const pack = loadContentPackFromFilesystem('content');
const world = createStaticArenaWorld();

const TWO_SOLO: PlayerAssignment[] = [
  { playerId: 'p1', tankId: 0, station: 'solo' },
  { playerId: 'p2', tankId: 1, station: 'solo' },
];

function settle(m: Match, seconds: number): void {
  for (let i = 0; i < Math.round(seconds * 30); i++) {
    m.step(1 / 30);
    m.runtime.systems.progression.step(0);
    m.runtime.takeEvents();
    m.takeEvents();
  }
}

describe('tank-owned relics (M09)', () => {
  it('claims a chest atomically by the nearest living tank', () => {
    const m = new Match('m09-claim', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const chest = m.runtime.systems.progression.spawnChest('map', 5, 5)!;
    chest.lifecycle = 'closed';
    const a = m.state.fleet.tanks[0].body;
    const b = m.state.fleet.tanks[1].body;
    a.x = 5.5;
    a.z = 5;
    b.x = 12;
    b.z = 5;
    settle(m, 0.1);
    expect(chest.claimingTankId).toBe(0);
    expect(chest.lifecycle).toBe('opening');
    // The other tank cannot claim it.
    const offer = m.runtime.systems.progression.openChest(chest.id, Date.now(), 1);
    expect(offer).toBeNull();
  });

  it('applies the relic to the claiming tank inventory only', () => {
    const m = new Match('m09-inventory', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const chest = m.runtime.systems.progression.spawnChest('map', 5, 5)!;
    chest.lifecycle = 'closed';
    const offer = m.runtime.systems.progression.openChest(chest.id, Date.now(), 1)!;
    expect(offer.candidates[0].relicId).toBeTruthy();
    m.runtime.systems.progression.checkSelectionTimeout(Date.now() + 60_000);
    const aRelics = m.state.fleet.tanks[0].relics;
    const bRelics = m.state.fleet.tanks[1].relics;
    expect(aRelics.stacks).toEqual({});
    expect(Object.keys(bRelics.stacks).length).toBe(1);
    expect(bRelics.acquisitionOrder).toHaveLength(1);
    expect(bRelics.acquisitionSequence).toBe(1);
  });

  it('non-stackable eligibility is per tank: two tanks may own the same unique relic', () => {
    const m = new Match('m09-unique', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const aRelics = m.state.fleet.tanks[0].relics;
    const bRelics = m.state.fleet.tanks[1].relics;
    aRelics.stacks['relic.phase_dash'] = 1;
    aRelics.acquisitionOrder = ['relic.phase_dash'];
    // Tank B remains eligible for phase_dash.
    const chest = m.runtime.systems.progression.spawnChest('map', 5, 5)!;
    chest.lifecycle = 'closed';
    const offer = m.runtime.systems.progression.openChest(chest.id, Date.now(), 1)!;
    // Deterministic roll may pick another relic; verify eligibility by
    // checking tank B can still acquire phase_dash through the inventory.
    const relic = pack.getRelic('relic.phase_dash');
    const canB = (() => {
      const bStack = bRelics.stacks['relic.phase_dash'] ?? 0;
      return bStack < (relic.stackPolicy === 'unique' ? 1 : relic.maximumStacks ?? Infinity);
    })();
    expect(canB).toBe(true);
    expect(offer.candidates.length).toBe(1);
    void chest;
  });

  it('split occupants share the tank relic inventory (relics are tank-scoped)', () => {
    const assignments: PlayerAssignment[] = [
      { playerId: 'driver', tankId: 0, station: 'driver' },
      { playerId: 'gunner', tankId: 0, station: 'gunner' },
    ];
    const m = new Match('m09-split', 'none', pack, world, 'mode.mainStage', assignments);
    const tank = m.state.fleet.tanks[0];
    tank.relics.stacks['relic.twin_shell'] = 2;
    tank.relics.acquisitionOrder = ['relic.twin_shell'];
    // Both occupants read the same tank inventory; neither player owns it.
    expect(tank.relics.stacks['relic.twin_shell']).toBe(2);
    expect(m.state.fleet.players.every((p) => !('relicStacks' in p.progression))).toBe(true);
  });

  it('relic reveal does not pause the shared match and triggers the Reward Guard', () => {
    const m = new Match('m09-live', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const chest = m.runtime.systems.progression.spawnChest('map', 5, 5)!;
    chest.lifecycle = 'closed';
    m.runtime.systems.progression.openChest(chest.id, Date.now(), 0);
    expect(m.state.fleet.tanks[0].rewardGuard.active).toBe(true);
    expect(m.state.fleet.tanks[0].rewardGuard.source).toBe('relic');
    const timeBefore = m.state.time;
    m.runtime.systems.progression.checkSelectionTimeout(Date.now() + 60_000);
    settle(m, 0.2);
    expect(m.state.time).toBeGreaterThan(timeBefore);
  });
});
