import { describe, expect, it } from 'vitest';
import { loadContentPackFromFilesystem } from '../../src/shared/content/contentLoader';
import { Match } from '../../src/shared/sim/match';
import { createStaticArenaWorld } from '../../src/shared/sim/arenaWorld';
import type { PlayerAssignment } from '../../src/shared/fleet/ownership';
import { dist } from '../../src/shared/math';

const pack = loadContentPackFromFilesystem('content');
const world = createStaticArenaWorld();

const TWO_SOLO: PlayerAssignment[] = [
  { playerId: 'p1', tankId: 0, station: 'solo' },
  { playerId: 'p2', tankId: 1, station: 'solo' },
];

function twoSoloMatch(): Match {
  return new Match('c2-weapons', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
}

function placeTankB(m: Match): void {
  const b = m.runtime.fleetSystem.getTank(1)!.body;
  b.x = 40;
  b.y = world.groundHeightAt(40, 40);
  b.z = 40;
  b.yaw = 0;
  b.vx = 0;
  b.vy = 0;
  b.vz = 0;
}

describe('C2 weapon firing context', () => {
  it('Tank B MG begins at Tank B and recoils only Tank B', () => {
    const m = twoSoloMatch();
    placeTankB(m);
    const tankA = m.state.fleet.tanks[0].body;
    const tankB = m.runtime.fleetSystem.getTank(1)!;
    const aVelBefore = { vx: tankA.vx, vy: tankA.vy, vz: tankA.vz };

    tankB.applyGunnerAction('mgStart', 1, {});
    tankB.weaponStep(1 / 30, tankB.getGunnerInput());

    const shots = m.takeEvents().filter((e) => e.type === 'shot');
    const shot = shots.find((e) => e.kind === 'mg');
    expect(shot).toBeDefined();
    expect(shot?.tankId).toBe(1);
    if (shot && typeof shot.x === 'number' && typeof shot.z === 'number') {
      expect(dist(shot.x, shot.z, tankB.body.x, tankB.body.z)).toBeLessThan(3);
      expect(dist(shot.x, shot.z, tankA.x, tankA.z)).toBeGreaterThan(10);
    }
    const impulse = m.runtime.takeImpulseEvents()[0];
    expect(impulse.tankId).toBe(1);
    expect(impulse.source).toBe('mg');
    expect(Math.hypot(tankB.body.vx, tankB.body.vz)).toBeGreaterThan(0);
    expect(tankA.vx).toBe(aVelBefore.vx);
    expect(tankA.vy).toBe(aVelBefore.vy);
    expect(tankA.vz).toBe(aVelBefore.vz);
  });

  it('Tank B cannon shell begins at Tank B with owner Tank B', () => {
    const m = twoSoloMatch();
    placeTankB(m);
    const tankA = m.state.fleet.tanks[0].body;
    const tankB = m.runtime.fleetSystem.getTank(1)!;
    const aVelBefore = { vx: tankA.vx, vy: tankA.vy, vz: tankA.vz };

    // The main-stage loadout grants cannon charge, so a press begins a hold
    // and the release fires the shell.
    tankB.applyGunnerAction('secondaryPressed', 1, {});
    tankB.weaponStep(1 / 30, tankB.getGunnerInput());
    tankB.applyGunnerAction('secondaryReleased', 2, {});
    tankB.weaponStep(1 / 30, tankB.getGunnerInput());

    const shell = m.state.shells.at(-1)!;
    expect(shell.kind).toBe('cannon');
    expect(shell.ownerTankId).toBe(1);
    expect(dist(shell.x, shell.z, tankB.body.x, tankB.body.z)).toBeLessThan(3);
    expect(dist(shell.x, shell.z, tankA.x, tankA.z)).toBeGreaterThan(10);
    const shot = m.takeEvents().find((e) => e.type === 'shot' && e.kind === 'cannon');
    expect(shot?.tankId).toBe(1);
    const impulse = m.runtime.takeImpulseEvents()[0];
    expect(impulse.tankId).toBe(1);
    expect(impulse.source).toBe('cannon');
    expect(Math.hypot(tankB.body.vx, tankB.body.vz)).toBeGreaterThan(0);
    expect(tankA.vx).toBe(aVelBefore.vx);
    expect(tankA.vy).toBe(aVelBefore.vy);
    expect(tankA.vz).toBe(aVelBefore.vz);
  });

  it('tank-local resolver modifiers never leak to Tank A or the match', () => {
    const m = twoSoloMatch();
    const tankA = m.runtime.fleetSystem.getTank(0)!;
    const tankB = m.runtime.fleetSystem.getTank(1)!;

    expect(tankA.rules.resolver).not.toBe(tankB.rules.resolver);
    expect(tankA.rules.resolver).not.toBe(m.rules.resolver);
    expect(tankB.rules.resolver).not.toBe(m.rules.resolver);

    const aBase = tankA.rules.resolve('tank.maxIntegrity');
    const matchBase = m.rules.resolver.resolve('tank.maxIntegrity');
    const aMgBase = tankA.rules.resolve('weapon.mgDamage');

    tankB.rules.addModifier({
      id: 'tankUpgrade:1:test:integrity',
      stat: 'tank.maxIntegrity',
      operation: 'multiply',
      value: 1.5,
      source: 'tankUpgrade:1:test',
      priority: 30,
      stacking: 'replace',
    });
    tankB.rules.addModifier({
      id: 'tankUpgrade:1:test:mg',
      stat: 'weapon.mgDamage',
      operation: 'multiply',
      value: 1.25,
      source: 'tankUpgrade:1:test',
      priority: 30,
      stacking: 'replace',
    });

    expect(tankB.rules.resolve('tank.maxIntegrity')).toBeCloseTo(aBase * 1.5, 5);
    expect(tankB.rules.resolve('weapon.mgDamage')).toBeCloseTo(aMgBase * 1.25, 5);
    expect(tankA.rules.resolve('tank.maxIntegrity')).toBe(aBase);
    expect(tankA.rules.resolve('weapon.mgDamage')).toBe(aMgBase);
    expect(m.rules.resolver.resolve('tank.maxIntegrity')).toBe(matchBase);
    expect(m.rules.resolver.resolve('weapon.mgDamage')).toBe(aMgBase);
  });

  it('tower projectiles remain alive until impact or lifetime expiry', () => {
    const m = twoSoloMatch();
    m.runtime.systems.projectiles.spawn(
      80, 1, 80, 0, 0, 0, 6, 'tower', 3, undefined,
      { team: 'enemy' },
    );
    m.step(1 / 30);
    expect(m.state.shells.filter((s) => s.kind === 'tower')).toHaveLength(1);
    for (let i = 0; i < 89; i++) m.step(1 / 30);
    expect(m.state.shells.filter((s) => s.kind === 'tower')).toHaveLength(1);
    m.step(1 / 30);
    expect(m.state.shells.filter((s) => s.kind === 'tower')).toHaveLength(0);
  });
});
