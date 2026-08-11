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

describe('C6 tank-local relic isolation', () => {
  it('Tank A relic stacks never modify Tank B or the match resolver', () => {
    const m = new Match('c6-relic-resolve', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const progression = m.runtime.systems.progression;
    m.state.fleet.tanks[0].relics.stacks['relic.hearty_tank'] = 1;
    progression.projectionRefresh();

    const rulesA = m.runtime.fleetSystem.getTank(0)!.rules;
    const rulesB = m.runtime.fleetSystem.getTank(1)!.rules;
    const baseMax = rulesB.resolve('tank.maxIntegrity');
    expect(rulesA.resolve('tank.maxIntegrity')).toBeGreaterThan(baseMax);
    expect(rulesB.resolve('tank.maxIntegrity')).toBe(baseMax);
    expect(m.rules.resolver.resolve('tank.maxIntegrity')).toBe(baseMax);
    // B's resolver has no relic modifiers at all.
    expect(
      rulesB.modifierSources().some((s) => s.startsWith('progression:relic:')),
    ).toBe(false);
  });

  it('relic damage modifiers apply only to the owning tank', () => {
    const m = new Match('c6-relic-damage', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const progression = m.runtime.systems.progression;
    m.state.fleet.tanks[0].relics.stacks['relic.glass_cannon'] = 1;
    progression.projectionRefresh();

    const def = m.runtime.rules.enemies.get('enemy.scrapBugHorde')!;
    const enemy = m.runtime.systems.enemies.spawnEnemyDef(def, 5, 5)!;
    // Outgoing +20% for Tank A only.
    expect(progression.modifyEnemyDamage(100, 'mg', { enemy, tankId: 0 })).toBeCloseTo(120, 5);
    expect(progression.modifyEnemyDamage(100, 'mg', { enemy, tankId: 1 })).toBe(100);
    // Incoming -15% (multiplier 1.15) for Tank A only.
    expect(progression.modifyTankDamage(100, 'bug', 0)).toBeCloseTo(115, 5);
    expect(progression.modifyTankDamage(100, 'bug', 1)).toBe(100);
  });

  it('damage to Tank A uses Tank A target modifiers, not Tank B', () => {
    const m = new Match('c6-relic-target', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const progression = m.runtime.systems.progression;
    m.state.fleet.tanks[1].relics.stacks['relic.glass_cannon'] = 1;
    progression.projectionRefresh();
    // Tank B owns GLASS CANNON; Tank A must not receive its +15% incoming.
    expect(progression.modifyTankDamage(100, 'bug', 0)).toBe(100);
    expect(progression.modifyTankDamage(100, 'bug', 1)).toBeCloseTo(115, 5);
  });

  it('cannon kill heal repairs only the owning tank', () => {
    const m = new Match('c6-relic-heal', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const progression = m.runtime.systems.progression;
    m.state.fleet.tanks[1].relics.stacks['relic.vampire_rounds'] = 2;
    progression.projectionRefresh();
    const tankA = m.state.fleet.tanks[0].body;
    const tankB = m.state.fleet.tanks[1].body;
    tankA.integrity = 80;
    tankB.integrity = 80;
    const def = m.runtime.rules.enemies.get('enemy.scrapBugHorde')!;
    const enemy = m.runtime.systems.enemies.spawnEnemyDef(def, 5, 5)!;
    enemy.hp = 1;
    m.runtime.systems.damage.applyEnemy(enemy, 9999, 'cannon', 'weapon.mainCannon', {
      sourcePlayerId: 'p2',
      sourceTankId: 1,
      sourceStation: 'solo',
      sourceKind: 'cannon',
    });
    expect(tankB.integrity).toBe(90);
    expect(tankA.integrity).toBe(80);
  });

  it('revive and cooldown effects target the owning tank', () => {
    const m = new Match('c6-relic-revive', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const progression = m.runtime.systems.progression;
    const tankA = m.state.fleet.tanks[0];
    const tankB = m.state.fleet.tanks[1];
    tankB.relics.stacks['relic.phoenix_core'] = 1;
    tankB.relics.stacks['relic.rapid_reload'] = 1;
    progression.projectionRefresh();

    tankB.body.integrity = 0;
    tankB.body.deadT = 1;
    tankB.body.shieldedT = 0;
    progression.notifyWipeout(1);
    expect(tankB.body.integrity).toBeGreaterThan(0);
    expect(tankB.body.deadT).toBe(0);
    expect(tankA.body.integrity).not.toBe(0);

    tankA.turret.cannonCooldown = 1.6;
    tankB.turret.cannonCooldown = 1.6;
    progression.notifyCannonHit(99, 1);
    expect(tankB.turret.cannonCooldown).toBeCloseTo(1.28, 5);
    expect(tankA.turret.cannonCooldown).toBe(1.6);
  });

  it('twin shell stacks are tank-scoped', () => {
    const m = new Match('c6-relic-twin', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const progression = m.runtime.systems.progression;
    m.state.fleet.tanks[1].relics.stacks['relic.twin_shell'] = 1;
    progression.projectionRefresh();
    expect(progression.twinShellAdditionalShots(1)).toBe(1);
    expect(progression.twinShellAdditionalShots(0)).toBe(0);
  });
});
