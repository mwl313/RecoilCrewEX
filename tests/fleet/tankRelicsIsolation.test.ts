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
});
