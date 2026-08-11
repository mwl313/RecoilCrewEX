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
  return new Match('c4-shard', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
}

function place(m: Match, tankId: number, x: number, z: number): void {
  const body = m.state.fleet.tanks[tankId].body;
  body.x = x;
  body.y = world.groundHeightAt(x, z);
  body.z = z;
}

describe('C4 XP shard ownership lifecycle', () => {
  it('TankId 0 is a valid locked owner (never falsy)', () => {
    const m = twoSolo();
    m.runtime.systems.xpShards.spawn(10, 2, 2, 'p1', 0);
    const shard = m.state.xpShards[0];
    expect(shard.ownerTankId).toBe(0);
    expect(shard.sourceTankId).toBe(0);
    expect(shard.ownershipExpiresAt).not.toBeNull();
    expect(shard.ownerTankId === null).toBe(false);
    // Tank 1 cannot collect Tank 0's locked shard.
    place(m, 1, 2, 2);
    for (let i = 0; i < 10; i++) m.step(1 / 30);
    expect(m.state.xpShards.length).toBe(1);
    expect(m.state.fleet.tanks[1].progression.totalXpCollected).toBe(0);
  });

  it('only the owner tank magnetizes/collects while locked', () => {
    const m = twoSolo();
    place(m, 0, 50, 50);
    place(m, 1, 20, 0);
    m.runtime.systems.xpShards.spawn(10, 2, 0, 'p1', 0);
    const shard = m.state.xpShards[0];
    // Tank 1 has a boosted magnet but must not attract Tank 0's shard.
    m.runtime.fleetSystem.getTank(1)!.rules.addModifier({
      id: 'tankTemporary:1:magnet:test',
      stat: 'progression.magnetRadius',
      operation: 'multiply',
      value: 50,
      source: 'tankTemporary:1:test',
      priority: 30,
      stacking: 'replace',
    });
    place(m, 1, shard.x + 2, shard.z);
    const before = { x: shard.x, z: shard.z };
    for (let i = 0; i < 30; i++) m.step(1 / 30);
    expect(shard.x).toBe(before.x);
    expect(shard.z).toBe(before.z);
    // Owner collects.
    place(m, 0, shard.x, shard.z);
    for (let i = 0; i < 10 && m.state.xpShards.length > 0; i++) m.step(1 / 30);
    expect(m.state.xpShards.length).toBe(0);
    expect(m.state.fleet.tanks[0].progression.totalXpCollected).toBe(10);
    expect(m.state.fleet.tanks[1].progression.totalXpCollected).toBe(0);
  });

  it('neutralizes at the authoritative deadline and records neutralizedAt', () => {
    const m = twoSolo();
    place(m, 0, 50, 50);
    place(m, 1, 60, 60);
    m.runtime.systems.xpShards.spawn(10, 2, 2, 'p1', 0);
    const shard = m.state.xpShards[0];
    for (let i = 0; i < 250; i++) m.step(1 / 30); // > 8s lock
    expect(shard.ownerTankId).toBeNull();
    expect(shard.neutralizedAt).not.toBeNull();
    expect(shard.sourceTankId).toBe(0);
  });

  it('neutral shards are collected by the nearest living tank', () => {
    const m = twoSolo();
    place(m, 0, 0, 0);
    place(m, 1, 30, 0);
    m.runtime.systems.xpShards.spawn(10, 5, 0, 'p1', 0);
    const shard = m.state.xpShards[0];
    // Force neutralization immediately.
    shard.ownerTankId = null;
    shard.neutralizedAt = m.state.time;
    shard.ownershipExpiresAt = null;
    for (let i = 0; i < 10 && m.state.xpShards.length > 0; i++) m.step(1 / 30);
    expect(m.state.xpShards.length).toBe(0);
    expect(m.state.fleet.tanks[0].progression.totalXpCollected).toBe(10);
  });

  it('collector tank resolver magnet radius applies to neutral shards', () => {
    const m = twoSolo();
    place(m, 0, 0, 0);
    place(m, 1, 8, 0);
    m.runtime.systems.xpShards.spawn(10, 5, 0, 'p1', 0);
    const shard = m.state.xpShards[0];
    shard.ownerTankId = null;
    shard.neutralizedAt = m.state.time;
    shard.ownershipExpiresAt = null;
    // Shrink Tank 0's magnet so the neutral shard ignores it.
    m.runtime.fleetSystem.getTank(0)!.rules.addModifier({
      id: 'tankTemporary:0:magnet:test',
      stat: 'progression.magnetRadius',
      operation: 'multiply',
      value: 0.05,
      source: 'tankTemporary:0:test',
      priority: 30,
      stacking: 'replace',
    });
    const before = { x: shard.x, z: shard.z };
    expect(Math.hypot(shard.x - 0, shard.z - 0)).toBeCloseTo(5, 5);
    for (let i = 0; i < 30; i++) m.step(1 / 30);
    // Tank 1 (nearest living with a normal magnet) attracts the shard.
    expect(Math.hypot(shard.x - before.x, shard.z - before.z)).toBeGreaterThan(0);
  });
});
