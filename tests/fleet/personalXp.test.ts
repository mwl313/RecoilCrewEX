import { describe, expect, it } from 'vitest';
import { loadContentPackFromFilesystem } from '../../src/shared/content/contentLoader';
import { Match } from '../../src/shared/sim/match';
import { createStaticArenaWorld } from '../../src/shared/sim/arenaWorld';
import type { PlayerAssignment } from '../../src/shared/fleet/ownership';
import type { CombatAttribution } from '../../src/shared/fleet/attribution';
import { environmentAttribution } from '../../src/shared/fleet/attribution';
import { HudProjector } from '../../src/client/presentation/hudViewModel';
import { localization } from '../../src/client/localization/localizationService';

const pack = loadContentPackFromFilesystem('content');
const world = createStaticArenaWorld();

const TWO_SOLO: PlayerAssignment[] = [
  { playerId: 'p1', tankId: 0, station: 'solo' },
  { playerId: 'p2', tankId: 1, station: 'solo' },
];

function attribution(playerId: string, tankId: number): CombatAttribution {
  return {
    sourcePlayerId: playerId,
    sourceTankId: tankId,
    sourceStation: 'solo',
    sourceKind: 'mg',
    sourceWeaponId: 'weapon.machineGun',
  };
}

describe('tank XP and kill attribution (C3)', () => {
  it('credits only the killer tank and never shares levels', () => {
    const m = new Match('m07-xp', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const progression = m.runtime.systems.progression;
    progression.addTankXp(0, 100);
    progression.addTankXp(1, 25);
    const tank0 = m.state.fleet.tanks[0].progression;
    const tank1 = m.state.fleet.tanks[1].progression;
    expect(tank0.level).toBeGreaterThan(tank1.level);
    expect(tank0.totalXpCollected).toBeGreaterThan(0);
    expect(tank1.totalXpCollected).toBe(25);
    // Players mirror their assigned tank only (statistics/HUD projection).
    const p1 = m.state.fleet.players.find((p) => p.playerId === 'p1')!.progression;
    const p2 = m.state.fleet.players.find((p) => p.playerId === 'p2')!.progression;
    expect(p1.totalXpCollected).toBe(tank0.totalXpCollected);
    expect(p2.totalXpCollected).toBe(tank1.totalXpCollected);
    // Team progression is untouched by tank XP.
    expect(m.state.teamProgression.totalXpCollected).toBe(0);
  });

  it('spawns owner-locked shards from a player kill and awards the owner', () => {
    const m = new Match('m07-kill', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const def = m.runtime.rules.enemies.get('enemy.scrapBugHorde')!;
    const enemy = m.runtime.systems.enemies.spawnEnemyDef(def, 2, 2)!;
    enemy.hp = 1;
    m.runtime.systems.damage.applyEnemy(enemy, 10, 'mg', 'weapon.machineGun', attribution('p1', 0));
    const shards = m.state.xpShards;
    expect(shards.length).toBeGreaterThan(0);
    for (const shard of shards) {
      expect(shard.ownerPlayerId).toBe('p1');
      expect(shard.ownerTankId).toBe(0);
    }
    // Tank 1 cannot steal the shard.
    const tank1 = m.state.fleet.tanks[1].body;
    tank1.x = shards[0].x;
    tank1.z = shards[0].z;
    for (let i = 0; i < 10; i++) m.step(1 / 30);
    expect(m.state.xpShards.length).toBeGreaterThan(0);
    // Tank 0 collects it for p1.
    const tank0 = m.state.fleet.tanks[0].body;
    tank0.x = shards[0].x;
    tank0.z = shards[0].z;
    for (let i = 0; i < 10; i++) m.step(1 / 30);
    expect(m.state.xpShards.length).toBe(0);
    expect(m.state.fleet.tanks[0].progression.totalXpCollected).toBeGreaterThan(0);
    expect(m.state.fleet.tanks[1].progression.totalXpCollected).toBe(0);
  });

  it('a split tank collects shards for either occupant into the shared tank', () => {
    const assignments: PlayerAssignment[] = [
      { playerId: 'driver', tankId: 0, station: 'driver' },
      { playerId: 'gunner', tankId: 0, station: 'gunner' },
    ];
    const m = new Match('m07-split', 'none', pack, world, 'mode.mainStage', assignments);
    m.runtime.systems.xpShards.spawn(40, 1, 1, 'gunner', 0);
    const tank0 = m.state.fleet.tanks[0].body;
    tank0.x = 1;
    tank0.z = 1;
    for (let i = 0; i < 10; i++) m.step(1 / 30);
    const gunner = m.state.fleet.players.find((p) => p.playerId === 'gunner')!.progression;
    const driver = m.state.fleet.players.find((p) => p.playerId === 'driver')!.progression;
    // C3 supersession: the tank owns XP; both occupants share it.
    expect(m.state.fleet.tanks[0].progression.totalXpCollected).toBe(40);
    expect(gunner.totalXpCollected).toBe(40);
    expect(driver.totalXpCollected).toBe(40);
  });

  it('environment kills award no tank XP', () => {
    const m = new Match('m07-env', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const def = m.runtime.rules.enemies.get('enemy.scrapBugHorde')!;
    const enemy = m.runtime.systems.enemies.spawnEnemyDef(def, 2, 2)!;
    enemy.hp = 1;
    m.runtime.systems.damage.applyEnemy(enemy, 10, 'crash', undefined, environmentAttribution());
    expect(m.state.xpShards.length).toBe(0);
    expect(m.state.fleet.tanks.every((t) => t.progression.totalXpCollected === 0)).toBe(true);
  });

  it('barrel triggers carry captured attribution', () => {
    const m = new Match('m07-barrel', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const barrel = m.state.barrels[0];
    m.runtime.systems.damage.applyBarrel(barrel, 1, attribution('p1', 0));
    expect(barrel.triggerAttribution?.sourcePlayerId).toBe('p1');
    expect(barrel.triggerAttribution?.sourceKind).toBe('mg');
  });

  it('HUD presents the local player personal level', () => {
    const m = new Match('m07-hud', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    m.runtime.systems.progression.addTankXp(1, 60);
    const projector = new HudProjector(localization);
    const view = projector.project(m.state, {
      role: 'driver',
      localPlayerId: 'p2',
      peerConnected: true,
      ping: 0,
      fps: 60,
      pointerLocked: true,
      session: { kind: 'multiplayer', showRoleIdentity: true, showPeerStatus: true },
      objective: null,
      rules: { progressionEnabled: true },
    });
    const p2 = m.state.fleet.players.find((p) => p.playerId === 'p2')!.progression;
    expect(view.progression.level).toBe(p2.level);
    expect(view.progression.currentXp).toBe(p2.currentXp);
  });
});
