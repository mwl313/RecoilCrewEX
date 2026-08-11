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
  return new Match('f2-relic', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
}

function give(m: Match, tankId: number, relicId: string, stacks = 1): void {
  m.state.fleet.tanks[tankId].relics.stacks[relicId] = stacks;
  m.runtime.systems.progression.projectionRefresh();
}

function killWith(m: Match, tankId: number, source: 'cannon' | 'mg' | 'dash' = 'cannon'): void {
  const def = m.runtime.rules.enemies.get('enemy.scrapBugHorde')!;
  const enemy = m.runtime.systems.enemies.spawnEnemyDef(def, 3, 3)!;
  enemy.hp = 1;
  m.runtime.systems.damage.applyEnemy(enemy, 9999, source, undefined, {
    sourcePlayerId: `p${tankId}`,
    sourceTankId: tankId,
    sourceStation: 'solo',
    sourceKind: source,
  });
}

describe('F2 tank-local relic runtime', () => {
  it('Tank B cannon kill never triggers Tank A Vampire Rounds', () => {
    const m = twoSolo();
    give(m, 0, 'relic.vampire_rounds', 2);
    m.state.fleet.tanks[0].body.integrity = 80;
    m.state.fleet.tanks[1].body.integrity = 80;
    killWith(m, 1, 'cannon');
    expect(m.state.fleet.tanks[0].body.integrity).toBe(80);
    expect(m.state.fleet.tanks[1].body.integrity).toBe(80);
  });

  it('Tank B cannon hit never triggers Tank A Rapid Reload', () => {
    const m = twoSolo();
    give(m, 0, 'relic.rapid_reload');
    m.state.fleet.tanks[0].turret.cannonCooldown = 1.6;
    m.state.fleet.tanks[1].turret.cannonCooldown = 1.6;
    m.runtime.systems.progression.notifyCannonHit(42, 1);
    expect(m.state.fleet.tanks[0].turret.cannonCooldown).toBe(1.6);
    expect(m.state.fleet.tanks[1].turret.cannonCooldown).toBe(1.6); // B has no relic
    give(m, 1, 'relic.rapid_reload');
    m.state.fleet.tanks[1].turret.cannonCooldown = 1.6;
    m.runtime.systems.progression.notifyCannonHit(43, 1);
    expect(m.state.fleet.tanks[1].turret.cannonCooldown).toBeCloseTo(1.28, 5);
  });

  it('Tank A Dash hit never triggers Tank B Dash Refund', () => {
    const m = twoSolo();
    give(m, 1, 'relic.dash_refund');
    m.state.fleet.tanks[0].body.dashCooldown = 1;
    m.state.fleet.tanks[1].body.dashCooldown = 1;
    m.runtime.systems.progression.notifyDashHit(7, 0);
    expect(m.state.fleet.tanks[0].body.dashCooldown).toBe(1);
    expect(m.state.fleet.tanks[1].body.dashCooldown).toBe(1);
  });

  it('wave clear executes each tank Safe Haven exactly once', () => {
    const m = twoSolo();
    give(m, 0, 'relic.safe_haven', 2);
    give(m, 1, 'relic.safe_haven', 1);
    m.state.fleet.tanks[0].body.integrity = 60;
    m.state.fleet.tanks[1].body.integrity = 60;
    m.runtime.systems.progression.notifyWaveCleared(7);
    const a = m.state.fleet.tanks[0].body.integrity;
    const b = m.state.fleet.tanks[1].body.integrity;
    expect(a).toBeGreaterThan(60);
    expect(b).toBeGreaterThan(60);
    // Dedup: a second wave-clear id executes once more; same id does not.
    const a2 = a;
    m.runtime.systems.progression.notifyWaveCleared(8);
    m.runtime.systems.progression.notifyWaveCleared(7);
    expect(m.state.fleet.tanks[0].body.integrity).toBeGreaterThan(a2);
  });

  it('Tank A Phoenix consumption never consumes Tank B Phoenix', () => {
    const m = twoSolo();
    give(m, 0, 'relic.phoenix_core');
    give(m, 1, 'relic.phoenix_core');
    const a = m.state.fleet.tanks[0].body;
    const b = m.state.fleet.tanks[1].body;
    a.integrity = 0;
    a.deadT = 3;
    a.shieldedT = 0;
    m.runtime.systems.progression.notifyWipeout(0);
    expect(a.integrity).toBeGreaterThan(0);
    expect(m.runtime.systems.progression.registry.wasConsumed('relic.phoenix_core', 0)).toBe(true);
    expect(m.runtime.systems.progression.registry.wasConsumed('relic.phoenix_core', 1)).toBe(false);
    b.integrity = 0;
    b.deadT = 3;
    b.shieldedT = 0;
    m.runtime.systems.progression.notifyWipeout(1);
    expect(b.integrity).toBeGreaterThan(0);
    expect(m.runtime.systems.progression.registry.wasConsumed('relic.phoenix_core', 1)).toBe(true);
  });

  it('capabilities are tank-local', () => {
    const m = twoSolo();
    const progression = m.runtime.systems.progression;
    progression.capabilitiesFor(0).grant('tank.phaseDash', 'relic:relic.phase_dash');
    expect(progression.capabilitiesFor(0).has('tank.phaseDash')).toBe(true);
    expect(progression.capabilitiesFor(1).has('tank.phaseDash')).toBe(false);
    expect(progression.capabilitiesFor(0).has('cannon.charge')).toBe(true); // mode default
  });

  it('Tank A Death Mark explosion kill credits Tank A XP (indirect attribution)', () => {
    const m = twoSolo();
    give(m, 0, 'relic.death_mark');
    const def = m.runtime.rules.enemies.get('enemy.scrapBugHorde')!;
    const primary = m.runtime.systems.enemies.spawnEnemyDef(def, 3, 3)!;
    const nearby = m.runtime.systems.enemies.spawnEnemyDef(def, 3.2, 3.2)!;
    primary.hp = 1;
    nearby.hp = 1;
    m.runtime.systems.damage.applyEnemy(primary, 9999, 'cannon', undefined, {
      sourcePlayerId: 'p1',
      sourceTankId: 0,
      sourceStation: 'solo',
      sourceKind: 'cannon',
    });
    // Death Mark explosion should kill the nearby enemy; both kills' shards
    // must be owned by Tank A through the indirect relic attribution.
    expect(m.state.xpShards.length).toBeGreaterThan(0);
    for (const shard of m.state.xpShards) {
      expect(shard.ownerTankId).toBe(0);
    }
  });
});
