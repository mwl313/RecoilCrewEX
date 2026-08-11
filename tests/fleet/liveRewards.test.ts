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

function twoSolo(): Match {
  return new Match('f3-rewards', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
}

function startReveal(m: Match, nowMs: number): number {
  const chest = m.runtime.systems.progression.spawnChest('mapStart', 3, 3);
  chest.lifecycle = 'closed';
  const offer = m.runtime.systems.progression.openChest(chest.id, nowMs, 0);
  expect(offer).not.toBeNull();
  expect(m.checkProgressionTimeout(nowMs + 401)).toBe(true);
  expect(m.state.fleet.tanks[0].progression.activeRelicReveal).not.toBeNull();
  return m.state.fleet.tanks[0].progression.activeRelicReveal!.result.acquisitionSequence;
}

describe('F3 live per-tank rewards', () => {
  it('match flow stays playing while an upgrade offer and relic reveal are active', () => {
    const m = twoSolo();
    m.runtime.systems.progression.addTankXp(0, 20);
    m.runtime.systems.progression.step(0);
    expect(m.state.fleet.tanks[0].progression.activeLevelUp).not.toBeNull();
    expect(m.state.matchFlow).toBe('playing');
    startReveal(m, 1000);
    expect(m.state.matchFlow).toBe('playing');
    // Gameplay input still applies while both rewards are live.
    const tank = m.state.fleet.tanks[0].body;
    const zBefore = tank.z;
    m.setDriverInput({ throttle: 1, steer: 0, dashPressed: false, jumpPressed: false }, 1, { playerId: 'p1' }, 0);
    for (let i = 0; i < 10; i++) m.step(1 / 30);
    expect(tank.z).not.toBeCloseTo(zBefore, 3);
  });

  it('relic reveal auto-dismisses at the bounded deadline without acknowledgement', () => {
    const m = twoSolo();
    startReveal(m, 1000);
    const reveal = m.state.fleet.tanks[0].progression.activeRelicReveal!;
    expect(m.checkProgressionTimeout(reveal.autoDismissAtWallMs - 1)).toBe(false);
    expect(m.state.fleet.tanks[0].progression.activeRelicReveal).not.toBeNull();
    expect(m.checkProgressionTimeout(reveal.autoDismissAtWallMs + 1)).toBe(true);
    expect(m.state.fleet.tanks[0].progression.activeRelicReveal).toBeNull();
    expect(m.state.matchFlow).toBe('playing');
  });

  it('two tanks hold concurrent upgrade transactions while gameplay continues', () => {
    const m = twoSolo();
    const progression = m.runtime.systems.progression;
    progression.addTankXp(0, 20);
    progression.addTankXp(1, 20);
    progression.step(0);
    expect(m.state.fleet.tanks[0].progression.activeLevelUp).not.toBeNull();
    expect(m.state.fleet.tanks[1].progression.activeLevelUp).not.toBeNull();
    expect(m.state.matchFlow).toBe('playing');
    const a = m.state.fleet.tanks[0].body;
    const b = m.state.fleet.tanks[1].body;
    const aZ = a.z;
    const bZ = b.z;
    m.setDriverInput({ throttle: 1, steer: 0, dashPressed: false, jumpPressed: false }, 1, { playerId: 'p1' }, 0);
    m.setDriverInput({ throttle: -1, steer: 0, dashPressed: false, jumpPressed: false }, 1, { playerId: 'p2' }, 1);
    for (let i = 0; i < 15; i++) m.step(1 / 30);
    expect(a.z).not.toBeCloseTo(aZ, 3);
    expect(b.z).not.toBeCloseTo(bZ, 3);
  });
});
