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

function twoSolo(w = world): Match {
  return new Match('f5-cannon', 'none', pack, w, 'mode.mainStage', TWO_SOLO);
}

function fireShell(m: Match, x: number, z: number, dx: number, dz: number): void {
  m.runtime.systems.projectiles.spawn(
    x,
    world.groundHeightAt(x, z) + 1,
    z,
    dx,
    0,
    dz,
    80,
    'cannon',
    1,
    'weapon.mainCannon',
    {
      damage: 12,
      splashRadius: 3.4,
      knockbackMax: 8,
      knockbackMin: 1.5,
      knockbackVertical: 2.5,
      knockbackRadiusMultiplier: 1,
      knockbackFalloffExponent: 1.25,
      chargeRatio: 0,
      ownerTankId: 0,
      ownerPlayerId: 'p1',
    },
  );
}

describe('F5 cannon collision and target physics', () => {
  it('an ally behind a wall is never hit; an ally in front of a wall is', () => {
    const walledWorld = createStaticArenaWorld();
    const walled = twoSolo(walledWorld);
    const ally = walled.state.fleet.tanks[1].body;
    ally.x = 8;
    ally.z = 0;
    ally.shieldedT = 0;
    walled.runtime.world.obstacles.push({
      id: 'f5-wall',
      x: 4,
      z: 0,
      w: 1,
      d: 4,
      h: 3,
      type: 'wall',
    });
    fireShell(walled, 0, 0, 1, 0);
    for (let i = 0; i < 10 && walled.state.shells.length > 0; i++) {
      walled.runtime.systems.projectiles.update(1 / 60);
    }
    expect(ally.integrity).toBe(100);
    const wallIndex = walledWorld.obstacles.findIndex((o) => o.id === 'f5-wall');
    if (wallIndex >= 0) walledWorld.obstacles.splice(wallIndex, 1);

    const open = twoSolo();
    const ally2 = open.state.fleet.tanks[1].body;
    ally2.x = 8;
    ally2.z = 0;
    ally2.shieldedT = 0;
    fireShell(open, 0, 0, 1, 0);
    for (let i = 0; i < 10 && open.state.shells.length > 0; i++) {
      open.runtime.systems.projectiles.update(1 / 60);
    }
    expect(ally2.integrity).toBeLessThan(100);
  });

  it('target mass and resistance scale allied knockback', () => {
    const light = twoSolo();
    const lightBody = light.state.fleet.tanks[1].body;
    lightBody.x = 3;
    lightBody.z = 0;
    lightBody.shieldedT = 0;
    fireShell(light, 0, 0, 1, 0);
    for (let i = 0; i < 10 && light.state.shells.length > 0; i++) {
      light.runtime.systems.projectiles.update(1 / 60);
    }
    const lightSpeed = Math.hypot(lightBody.vx, lightBody.vy, lightBody.vz);

    const heavy = twoSolo();
    const heavyBody = heavy.state.fleet.tanks[1].body;
    heavyBody.x = 3;
    heavyBody.z = 0;
    heavyBody.shieldedT = 0;
    heavy.runtime.fleetSystem.getTank(1)!.rules.addModifier({
      id: 'f5.mass',
      stat: 'tank.mass',
      operation: 'multiply',
      value: 2,
      source: 'tankTemporary:1:f5',
      priority: 30,
      stacking: 'replace',
    });
    fireShell(heavy, 0, 0, 1, 0);
    for (let i = 0; i < 10 && heavy.state.shells.length > 0; i++) {
      heavy.runtime.systems.projectiles.update(1 / 60);
    }
    const heavySpeed = Math.hypot(heavyBody.vx, heavyBody.vy, heavyBody.vz);
    expect(heavySpeed).toBeLessThan(lightSpeed * 0.75);
    expect(lightSpeed).toBeGreaterThan(0);
  });

  it('high-speed crossing resolves without NaN or persistent overlap', () => {
    const m = twoSolo();
    const a = m.state.fleet.tanks[0].body;
    const b = m.state.fleet.tanks[1].body;
    a.x = 0;
    a.z = 0;
    b.x = 2.2;
    b.z = 0;
    a.vx = 60;
    b.vx = -60;
    a.shieldedT = 0;
    b.shieldedT = 0;
    for (let i = 0; i < 3; i++) m.step(1 / 30);
    for (const body of [a, b]) {
      expect(Number.isFinite(body.x)).toBe(true);
      expect(Number.isFinite(body.y)).toBe(true);
      expect(Number.isFinite(body.z)).toBe(true);
      expect(Number.isNaN(body.vx)).toBe(false);
    }
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    expect(d).toBeGreaterThan(1.5); // no persistent overlap after separation
  });

  it('cannon-launched tank crossing near a wall stays finite and separated', () => {
    const freshWorld = createStaticArenaWorld();
    const m = twoSolo(freshWorld);
    freshWorld.obstacles.push({
      id: 'f5-wall2',
      x: 10,
      z: 0,
      w: 1,
      d: 4,
      h: 3,
      type: 'wall',
    });
    const a = m.state.fleet.tanks[0].body;
    const b = m.state.fleet.tanks[1].body;
    a.x = 0;
    a.z = 0;
    b.x = 8;
    b.z = 0;
    a.shieldedT = 0;
    b.shieldedT = 0;
    m.runtime.systems.impulses.apply({
      sourceId: 'test',
      kind: 'cannon',
      direction: { x: 1, y: 0, z: 0 },
      magnitude: 60,
      yawImpulse: 0,
      rollImpulse: 0,
      verticalScale: 1,
      launchThreshold: 0.25,
      tankId: 0,
    });
    for (let i = 0; i < 6; i++) m.step(1 / 30);
    for (const body of [a, b]) {
      expect(Number.isFinite(body.x)).toBe(true);
      expect(Number.isFinite(body.z)).toBe(true);
    }
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.2);
    expect(a.integrity).toBeGreaterThanOrEqual(96); // wall crash is self-damage only
    expect(b.integrity).toBe(100);
    const wallIndex2 = freshWorld.obstacles.findIndex((o) => o.id === 'f5-wall2');
    if (wallIndex2 >= 0) freshWorld.obstacles.splice(wallIndex2, 1);
  });
});
