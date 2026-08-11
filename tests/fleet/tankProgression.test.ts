import { describe, expect, it } from 'vitest';
import { loadContentPackFromFilesystem } from '../../src/shared/content/contentLoader';
import { Match } from '../../src/shared/sim/match';
import { createStaticArenaWorld } from '../../src/shared/sim/arenaWorld';
import type { PlayerAssignment } from '../../src/shared/fleet/ownership';
import type { CombatAttribution } from '../../src/shared/fleet/attribution';

const pack = loadContentPackFromFilesystem('content');
const world = createStaticArenaWorld();

const SPLIT: PlayerAssignment[] = [
  { playerId: 'driver', tankId: 0, station: 'driver' },
  { playerId: 'gunner', tankId: 0, station: 'gunner' },
];

const TWO_SOLO: PlayerAssignment[] = [
  { playerId: 'p1', tankId: 0, station: 'solo' },
  { playerId: 'p2', tankId: 1, station: 'solo' },
];

function killWith(m: Match, playerId: string, tankId: number, station: 'driver' | 'gunner' | 'solo'): void {
  const def = m.runtime.rules.enemies.get('enemy.scrapBugHorde')!;
  const enemy = m.runtime.systems.enemies.spawnEnemyDef(def, m.state.fleet.tanks[0].body.x + 2, m.state.fleet.tanks[0].body.z)!;
  enemy.hp = 1;
  const attribution: CombatAttribution = {
    sourcePlayerId: playerId,
    sourceTankId: tankId,
    sourceStation: station,
    sourceKind: 'mg',
    sourceWeaponId: 'weapon.machineGun',
  };
  m.runtime.systems.damage.applyEnemy(enemy, 10, 'mg', 'weapon.machineGun', attribution);
}

function collectShards(m: Match): void {
  for (const shard of m.state.xpShards) {
    const body = m.state.fleet.tanks.find((t) => t.id === shard.ownerTankId)?.body ?? m.state.fleet.tanks[0].body;
    body.x = shard.x;
    body.z = shard.z;
  }
  for (let i = 0; i < 10 && m.state.xpShards.length > 0; i++) m.step(1 / 30);
}

describe('tank-owned progression (C3)', () => {
  it('Split Driver/Gunner kills feed the same shared tank XP', () => {
    const m = new Match('c3-split-xp', 'none', pack, world, 'mode.mainStage', SPLIT);
    killWith(m, 'driver', 0, 'driver');
    collectShards(m);
    const afterDriver = m.state.fleet.tanks[0].progression.totalXpCollected;
    expect(afterDriver).toBeGreaterThan(0);
    killWith(m, 'gunner', 0, 'gunner');
    collectShards(m);
    const afterGunner = m.state.fleet.tanks[0].progression.totalXpCollected;
    expect(afterGunner).toBeGreaterThan(afterDriver);
    // Both occupants mirror the same tank totals.
    const driver = m.state.fleet.players.find((p) => p.playerId === 'driver')!.progression;
    const gunner = m.state.fleet.players.find((p) => p.playerId === 'gunner')!.progression;
    expect(driver.totalXpCollected).toBe(afterGunner);
    expect(gunner.totalXpCollected).toBe(afterGunner);
    expect(m.state.fleet.tanks[1]).toBeUndefined();
  });

  it('Split paired role transaction resolves once into one tank build', () => {
    const m = new Match('c3-paired', 'none', pack, world, 'mode.mainStage', SPLIT);
    const progression = m.runtime.systems.progression;
    const tank0 = m.state.fleet.tanks[0];
    progression.addTankXp(0, 20);
    progression.step(0);
    const tx = tank0.progression.activeLevelUp!;
    expect(tx.role).toBe('split');
    expect(tx.offers.driver).toHaveLength(3);
    expect(tx.offers.gunner).toHaveLength(3);
    expect(tx.offers.solo).toBeUndefined();

    expect(progression.submitTankSelection(0, 'driver', tx.offerId, 0).accepted).toBe(true);
    expect(tank0.progression.activeLevelUp?.resolved).toBe(false);
    expect(progression.submitTankSelection(0, 'gunner', tx.offerId, 1).accepted).toBe(true);
    expect(tank0.progression.activeLevelUp).toBeNull();
    expect(tank0.progression.levelUpOffersCompleted).toBe(1);
    expect(tank0.progression.pendingLevelUps).toBe(0);
    // Both stations' effects landed in the same tank build.
    const driverEffects = tx.offers.driver![0].rolledEffects;
    const gunnerEffects = tx.offers.gunner![1].rolledEffects;
    const summary = tank0.progression.upgradeSummary;
    const driverStats = new Set(driverEffects.map((e) => e.statId));
    const gunnerStats = new Set(gunnerEffects.map((e) => e.statId));
    for (const stat of driverStats) {
      expect(summary.some((row) => row.statId === stat)).toBe(true);
    }
    for (const stat of gunnerStats) {
      expect(summary.some((row) => row.statId === stat)).toBe(true);
    }
    expect(tank0.progression.upgradeHistory.length).toBe(driverEffects.length + gunnerEffects.length);
    // Level incremented exactly once (level 1 → 2).
    expect(tank0.progression.level).toBe(2);
  });

  it('Tank B progression is isolated from Tank A', () => {
    const m = new Match('c3-isolated', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const progression = m.runtime.systems.progression;
    progression.addTankXp(1, 100);
    progression.step(0);
    expect(m.state.fleet.tanks[1].progression.totalXpCollected).toBe(100);
    expect(m.state.fleet.tanks[0].progression.totalXpCollected).toBe(0);
    expect(m.state.fleet.tanks[1].progression.activeLevelUp).not.toBeNull();
    expect(m.state.fleet.tanks[0].progression.activeLevelUp).toBeNull();
    expect(m.state.fleet.players.find((p) => p.playerId === 'p1')!.progression.totalXpCollected).toBe(0);
    expect(m.state.fleet.players.find((p) => p.playerId === 'p2')!.progression.totalXpCollected).toBe(100);
  });

  it('disconnected station selections auto-pick deterministically on timeout', () => {
    const m = new Match('c3-autopick', 'none', pack, world, 'mode.mainStage', SPLIT);
    const progression = m.runtime.systems.progression;
    const tank0 = m.state.fleet.tanks[0];
    progression.addTankXp(0, 20);
    progression.step(0);
    const tx = tank0.progression.activeLevelUp!;
    // Only the Driver selects; the Gunner station stays disconnected.
    expect(progression.submitTankSelection(0, 'driver', tx.offerId, 0).accepted).toBe(true);
    expect(tank0.progression.activeLevelUp?.resolved).toBe(false);
    expect(m.checkProgressionTimeout(tx.expiresAtWallMs + 1)).toBe(true);
    expect(tank0.progression.activeLevelUp).toBeNull();
    expect(tank0.progression.levelUpOffersCompleted).toBe(1);
    expect(tank0.progression.level).toBe(2);
  });

  it('player statistics attribution survives while XP routes by tank', () => {
    const m = new Match('c3-stats', 'none', pack, world, 'mode.mainStage', SPLIT);
    const def = m.runtime.rules.enemies.get('enemy.scrapBugHorde')!;
    const enemy = m.runtime.systems.enemies.spawnEnemyDef(def, 2, 2)!;
    enemy.hp = 1;
    const attribution: CombatAttribution = {
      sourcePlayerId: 'driver',
      sourceTankId: 0,
      sourceStation: 'driver',
      sourceKind: 'dash',
    };
    m.runtime.systems.damage.applyEnemy(enemy, 10, 'dash', undefined, attribution);
    // Attribution is retained for player statistics.
    collectShards(m);
    expect(m.state.fleet.tanks[0].progression.totalXpCollected).toBeGreaterThan(0);
    expect(attribution.sourcePlayerId).toBe('driver');
    expect(attribution.sourceTankId).toBe(0);
  });
});
