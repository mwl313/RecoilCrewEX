import { describe, expect, it } from 'vitest';
import { loadContentPackFromFilesystem } from '../../src/shared/content/contentLoader';
import { Match } from '../../src/shared/sim/match';
import { createStaticArenaWorld } from '../../src/shared/sim/arenaWorld';
import type { PlayerAssignment } from '../../src/shared/fleet/ownership';
import { statModifier } from '../../src/shared/stats/statModifier';

const pack = loadContentPackFromFilesystem('content');
const world = createStaticArenaWorld();

function soloAssignments(archetypes: string[]): {
  assignments: PlayerAssignment[];
  archetypeIds: Map<number, string>;
} {
  const assignments: PlayerAssignment[] = archetypes.map((_, tankId) => ({
    playerId: `p${tankId}`,
    tankId,
    station: 'solo' as const,
  }));
  return {
    assignments,
    archetypeIds: new Map(archetypes.map((id, tankId) => [tankId, id])),
  };
}

describe('F1 tank rules isolation', () => {
  it('Tank A upgrade modifier changes only Tank A and its revision', () => {
    const { assignments, archetypeIds } = soloAssignments(['archetype.striker', 'archetype.striker']);
    const m = new Match('f1-upgrade', 'none', pack, world, 'mode.mainStage', assignments, archetypeIds);
    const a = m.runtime.fleetSystem.getTank(0)!;
    const b = m.runtime.fleetSystem.getTank(1)!;
    const aRev = a.rules.rulesRevision;
    const bRev = b.rules.rulesRevision;
    const bBase = b.rules.resolve('tank.maxIntegrity');
    const matchBase = m.rules.resolver.resolve('tank.maxIntegrity');
    a.rules.addModifier(
      statModifier('f1.tankA.integrity', 'tank.maxIntegrity', 'multiply', 1.5, {
        source: 'tankUpgrade:0:f1',
        priority: 30,
        stacking: 'replace',
      }),
    );
    expect(a.rules.resolve('tank.maxIntegrity')).toBeCloseTo(bBase * 1.5, 5);
    expect(b.rules.resolve('tank.maxIntegrity')).toBe(bBase);
    expect(m.rules.resolver.resolve('tank.maxIntegrity')).toBe(matchBase);
    expect(a.rules.rulesRevision).toBeGreaterThan(aRev);
    expect(b.rules.rulesRevision).toBe(bRev);
  });

  it('Tank B relic stacks change only Tank B and its revision', () => {
    const { assignments, archetypeIds } = soloAssignments(['archetype.striker', 'archetype.striker']);
    const m = new Match('f1-relic', 'none', pack, world, 'mode.mainStage', assignments, archetypeIds);
    const a = m.runtime.fleetSystem.getTank(0)!;
    const b = m.runtime.fleetSystem.getTank(1)!;
    const aRev = a.rules.rulesRevision;
    const bRev = b.rules.rulesRevision;
    m.state.fleet.tanks[1].relics.stacks['relic.hearty_tank'] = 1;
    m.runtime.systems.progression.projectionRefresh();
    const aBase = a.rules.resolve('tank.maxIntegrity');
    expect(b.rules.resolve('tank.maxIntegrity')).toBeGreaterThan(aBase);
    expect(a.rules.resolve('tank.maxIntegrity')).toBe(aBase);
    expect(b.rules.rulesRevision).toBeGreaterThan(bRev);
    expect(a.rules.rulesRevision).toBe(aRev);
  });

  it('Scout/Siege archetype damage factor applies exactly once', () => {
    const { assignments, archetypeIds } = soloAssignments(['archetype.scout', 'archetype.siege']);
    const m = new Match('f1-factor', 'none', pack, world, 'mode.mainStage', assignments, archetypeIds);
    const scout = m.runtime.fleetSystem.getTank(0)!;
    const siege = m.runtime.fleetSystem.getTank(1)!;
    const baseMg = m.rules.resolver.getBase('weapon.mgDamage');
    const baseCannon = m.rules.resolver.getBase('weapon.cannonDamage');
    // Resolved values contain the factor once (not squared).
    expect(scout.rules.resolve('weapon.mgDamage')).toBeCloseTo(baseMg * 0.92, 5);
    expect(siege.rules.resolve('weapon.mgDamage')).toBeCloseTo(baseMg * 0.88, 5);
    expect(siege.rules.resolve('weapon.cannonDamage')).toBeCloseTo(baseCannon * 1.28, 5);
    // modifyEnemyDamage must not multiply the factor again.
    const def = m.runtime.rules.enemies.get('enemy.scrapBugHorde')!;
    const enemy = m.runtime.systems.enemies.spawnEnemyDef(def, 5, 5)!;
    const scoutResolved = scout.rules.resolve('weapon.mgDamage');
    const siegeResolved = siege.rules.resolve('weapon.mgDamage');
    expect(
      m.runtime.systems.progression.modifyEnemyDamage(scoutResolved, 'mg', { enemy, tankId: 0 }),
    ).toBeCloseTo(scoutResolved, 5);
    expect(
      m.runtime.systems.progression.modifyEnemyDamage(siegeResolved, 'mg', { enemy, tankId: 1 }),
    ).toBeCloseTo(siegeResolved, 5);
  });

  it('selected tank/loadout/rig resolution comes from the archetype binding', () => {
    const { assignments, archetypeIds } = soloAssignments(['archetype.vanguard']);
    const m = new Match('f1-rig', 'none', pack, world, 'mode.mainStage', assignments, archetypeIds);
    const rules = m.runtime.fleetSystem.getTank(0)!.rules;
    expect(rules.tankDefinitionId).toBe('tank.default');
    expect(rules.loadoutDefinitionId).toBe('loadout.default');
    expect(rules.selectedTankDefinition.id).toBe('tank.default');
    expect(rules.selectedLoadoutDefinition.id).toBe('loadout.default');
    // Content currently reuses one rig: the architecture resolves it through
    // the selected tank definition (truthful; no fabricated distinct art).
    expect(rules.rig).toBe(m.rules.tank.rig);
  });

  it('existing Single Player and one-Split behavior resolve through the tank resolver', () => {
    const single = new Match('f1-sp', 'none', pack, world, 'mode.singlePlayerMainStage', [
      { playerId: 'p1', tankId: 0, station: 'solo' },
    ]);
    const spRules = single.runtime.fleetSystem.primary().rules;
    expect(spRules.resolve('tank.forwardSpeed')).toBe(
      single.rules.resolver.resolve('tank.forwardSpeed'),
    );

    const split = new Match('f1-split', 'none', pack, world, 'mode.mainStage', [
      { playerId: 'driver', tankId: 0, station: 'driver' },
      { playerId: 'gunner', tankId: 0, station: 'gunner' },
    ]);
    const splitRules = split.runtime.fleetSystem.primary().rules;
    expect(splitRules.resolve('weapon.cannonDamage')).toBe(
      split.rules.resolver.resolve('weapon.cannonDamage'),
    );
  });
});
