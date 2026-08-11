import { describe, expect, it } from 'vitest';
import { loadContentPackFromFilesystem } from '../../src/shared/content/contentLoader';
import { Match } from '../../src/shared/sim/match';
import { createStaticArenaWorld } from '../../src/shared/sim/arenaWorld';
import type { PlayerAssignment } from '../../src/shared/fleet/ownership';

const pack = loadContentPackFromFilesystem('content');
const world = createStaticArenaWorld();

function assignments(count: number): PlayerAssignment[] {
  return Array.from({ length: count }, (_, tankId) => ({
    playerId: `p${tankId}`,
    tankId,
    station: 'solo' as const,
  }));
}

function pile(m: Match, x: number, z: number): void {
  for (const tank of m.state.fleet.tanks) {
    tank.body.x = x;
    tank.body.y = world.groundHeightAt(x, z);
    tank.body.z = z;
    tank.body.shieldedT = 0;
  }
}

function minPairDistance(m: Match): number {
  const bodies = m.state.fleet.tanks.map((t) => t.body);
  let min = Infinity;
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      min = Math.min(
        min,
        Math.hypot(bodies[i].x - bodies[j].x, bodies[i].z - bodies[j].z),
      );
    }
  }
  return min;
}

describe('C8 allied collision hardening', () => {
  it('four-tank pile separates without overlap or contact damage', () => {
    const m = new Match('c8-pile', 'none', pack, world, 'mode.mainStage', assignments(4));
    pile(m, 0, 0);
    const integrity = m.state.fleet.tanks.map((t) => t.body.integrity);
    for (let i = 0; i < 3; i++) m.step(1 / 30);
    expect(minPairDistance(m)).toBeGreaterThan(1.4); // two default radii × 0.9
    m.state.fleet.tanks.forEach((t, i) => expect(t.body.integrity).toBe(integrity[i]));
  });

  it('exact overlap resolves deterministically', () => {
    const a = new Match('c8-overlap-a', 'none', pack, world, 'mode.mainStage', assignments(2));
    const b = new Match('c8-overlap-b', 'none', pack, world, 'mode.mainStage', assignments(2));
    pile(a, 0, 0);
    pile(b, 0, 0);
    a.step(1 / 30);
    b.step(1 / 30);
    const da = minPairDistance(a);
    const db = minPairDistance(b);
    expect(da).toBeGreaterThan(0.5);
    expect(da).toBeCloseTo(db, 6);
  });

  it('closing velocity sign removes only inward normal components', () => {
    const m = new Match('c8-closing', 'none', pack, world, 'mode.mainStage', assignments(2));
    const a = m.state.fleet.tanks[0].body;
    const b = m.state.fleet.tanks[1].body;
    a.x = 0;
    a.z = 0;
    b.x = 2;
    b.z = 0;
    a.vx = 5;
    b.vx = -5;
    a.shieldedT = 0;
    b.shieldedT = 0;
    m.step(1 / 30);
    // Both tanks should no longer be closing on each other.
    expect(a.vx).toBeLessThan(5);
    expect(b.vx).toBeGreaterThan(-5);
  });

  it('cannon-launched tanks separate without damage', () => {
    const m = new Match('c8-launch', 'none', pack, world, 'mode.mainStage', assignments(3));
    pile(m, 0, 0);
    m.runtime.systems.impulses.apply({
      sourceId: 'test',
      kind: 'cannon',
      direction: { x: 0, y: 1, z: 1 },
      magnitude: 30,
      yawImpulse: 0,
      rollImpulse: 0,
      verticalScale: 1,
      launchThreshold: 0.25,
      tankId: 0,
    });
    const integrity = m.state.fleet.tanks.map((t) => t.body.integrity);
    for (let i = 0; i < 6; i++) m.step(1 / 30);
    expect(minPairDistance(m)).toBeGreaterThan(1.0);
    m.state.fleet.tanks.forEach((t, i) => expect(t.body.integrity).toBe(integrity[i]));
  });

  it('fleet lifecycle: one disabled continues, all disabled defeats, repair restores', () => {
    const m = new Match('c8-lifecycle', 'none', pack, world, 'mode.mainStage', assignments(2));
    const a = m.state.fleet.tanks[0];
    const b = m.state.fleet.tanks[1];
    a.body.integrity = 0;
    a.body.deadT = 3;
    a.body.shieldedT = 0;
    m.step(1 / 30);
    expect(a.disabled).toBe(true);
    expect(a.repairRemaining).toBeGreaterThan(0);
    expect(m.state.phase).toBe('running'); // Tank B still active
    // Repair completes after the respawn timer.
    for (let i = 0; i < 95; i++) m.step(1 / 30);
    expect(a.disabled).toBe(false);
    expect(a.body.integrity).toBeGreaterThan(0);
    // All disabled → fleet defeat.
    const m2 = new Match('c8-defeat', 'none', pack, world, 'mode.mainStage', assignments(2));
    for (const t of m2.state.fleet.tanks) {
      t.body.integrity = 0;
      t.body.deadT = 3;
      t.body.shieldedT = 0;
    }
    for (let i = 0; i < 10; i++) m2.step(1 / 30);
    expect(m2.state.phase).toBe('results');
  });
});
