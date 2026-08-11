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

const THREE_SOLO: PlayerAssignment[] = [
  { playerId: 'p1', tankId: 0, station: 'solo' },
  { playerId: 'p2', tankId: 1, station: 'solo' },
  { playerId: 'p3', tankId: 2, station: 'solo' },
];

function place(m: Match, tankId: number, x: number, z: number): void {
  const body = m.state.fleet.tanks[tankId].body;
  body.x = x;
  body.y = world.groundHeightAt(x, z);
  body.z = z;
  body.shieldedT = 0; // clear spawn invulnerability for deterministic blasts
}

/** Blast at a world point using a player cannon shell owned by tank 0. */
function blast(m: Match, x: number, z: number): void {
  const y = world.groundHeightAt(x, z) + 0.8;
  m.runtime.systems.projectiles.spawn(x, y, z, 0, 0, 0, 0, 'cannon', 0, 'weapon.mainCannon', {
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
  });
  m.runtime.systems.projectiles.update(1 / 30);
}

describe('C7 friendly cannon', () => {
  it('direct allied blast deals half equivalent self-splash damage and knocks the ally', () => {
    const m = new Match('c7-blast', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    place(m, 0, 0, 0);
    place(m, 1, 10, 10);
    const a = m.state.fleet.tanks[0].body;
    const b = m.state.fleet.tanks[1].body;
  blast(m, b.x, b.z);
  expect(b.integrity).toBeCloseTo(97.5, 5); // 5 × 0.5
    expect(a.integrity).toBe(100);
    expect(Math.hypot(b.vx, b.vy, b.vz)).toBeGreaterThan(0); // full radial knockback
    expect(a.vx).toBe(0); // owner keeps only its firing recoil (none here)
    expect(a.vz).toBe(0);
  });

  it('target Friendly Shield reduces friendly damage, never knockback', () => {
    const one = new Match('c7-shield1', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    place(one, 0, 0, 0);
    place(one, 1, 10, 10);
    one.state.fleet.tanks[1].relics.stacks['relic.friendly_shield'] = 1;
    one.runtime.systems.progression.projectionRefresh();
    const b1 = one.state.fleet.tanks[1].body;
    blast(one, b1.x, b1.z);
    expect(b1.integrity).toBeCloseTo(98.75, 5); // 2.5 × 0.5
    expect(Math.hypot(b1.vx, b1.vy, b1.vz)).toBeGreaterThan(0);

    const two = new Match('c7-shield2', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    place(two, 0, 0, 0);
    place(two, 1, 10, 10);
    two.state.fleet.tanks[1].relics.stacks['relic.friendly_shield'] = 2;
    two.runtime.systems.progression.projectionRefresh();
    const b2 = two.state.fleet.tanks[1].body;
    blast(two, b2.x, b2.z);
    expect(b2.integrity).toBe(100); // 100% reduction
    expect(Math.hypot(b2.vx, b2.vy, b2.vz)).toBeGreaterThan(0); // shield never removes impulse
  });

  it('the shooter Friendly Shield never protects the target', () => {
    const m = new Match('c7-shooter-shield', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    place(m, 0, 0, 0);
    place(m, 1, 10, 10);
    m.state.fleet.tanks[0].relics.stacks['relic.friendly_shield'] = 2;
    m.runtime.systems.progression.projectionRefresh();
    const b = m.state.fleet.tanks[1].body;
    blast(m, b.x, b.z);
    expect(b.integrity).toBeCloseTo(97.5, 5);
  });

  it('multiple allies each resolve the blast independently', () => {
    const m = new Match('c7-multi', 'none', pack, world, 'mode.mainStage', THREE_SOLO);
    place(m, 0, 0, 0);
    place(m, 1, 10, 10);
    place(m, 2, 10, 14);
    const b = m.state.fleet.tanks[1].body;
    blast(m, b.x, b.z);
    expect(b.integrity).toBeCloseTo(97.5, 5);
    expect(m.state.fleet.tanks[2].body.integrity).toBeCloseTo(97.5, 5);
    expect(m.state.fleet.tanks[0].body.integrity).toBe(100);
  });

  it('MG and Dash never damage tanks', () => {
    const m = new Match('c7-no-friendly', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const b = m.state.fleet.tanks[1].body;
    const before = b.integrity;
    expect(m.runtime.systems.damage.applyTank(10, 'mg', undefined, {}, 1).applied).toBe(false);
    expect(m.runtime.systems.damage.applyTank(10, 'dash', undefined, {}, 1).applied).toBe(false);
    expect(b.integrity).toBe(before);
  });
});
