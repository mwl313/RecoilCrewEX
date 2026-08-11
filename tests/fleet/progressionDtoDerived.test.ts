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

const SPLIT: PlayerAssignment[] = [
  { playerId: 'driver', tankId: 0, station: 'driver' },
  { playerId: 'gunner', tankId: 0, station: 'gunner' },
];

function player(m: Match, playerId: string) {
  return m.state.fleet.players.find((p) => p.playerId === playerId)!;
}

describe('F6 derived player progression DTO', () => {
  it('player views mirror their assigned tank with no cross-tank drift', () => {
    const m = new Match('f6-derived-2solo', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const progression = m.runtime.systems.progression;
    progression.addTankXp(0, 60);
    m.step(1 / 30);
    const p1 = player(m, 'p1').progression;
    const p2 = player(m, 'p2').progression;
    const tank0 = m.state.fleet.tanks[0].progression;
    const tank1 = m.state.fleet.tanks[1].progression;
    expect(p1.level).toBe(tank0.level);
    expect(p1.currentXp).toBe(tank0.currentXp);
    expect(p1.totalXpCollected).toBe(tank0.totalXpCollected);
    expect(p2.totalXpCollected).toBe(0);
    expect(tank1.totalXpCollected).toBe(0);

    progression.addTankXp(1, 60);
    m.step(1 / 30);
    expect(player(m, 'p2').progression.totalXpCollected).toBe(tank1.totalXpCollected);
    expect(player(m, 'p1').progression.totalXpCollected).toBe(tank0.totalXpCollected);
    // Team projection is untouched by tank XP.
    expect(m.state.teamProgression.totalXpCollected).toBe(0);
  });

  it('split occupants see per-station offers derived from the same tank transaction', () => {
    const m = new Match('f6-derived-split', 'none', pack, world, 'mode.mainStage', SPLIT);
    m.runtime.systems.progression.addTankXp(0, 60);
    m.step(1 / 30);
    const tx = m.state.fleet.tanks[0].progression.activeLevelUp!;
    expect(tx).not.toBeNull();
    const driverView = player(m, 'driver').progression.activeUpgradeSelection!;
    const gunnerView = player(m, 'gunner').progression.activeUpgradeSelection!;
    expect(driverView.offerId).toBe(tx.offerId);
    expect(gunnerView.offerId).toBe(tx.offerId);
    expect(driverView.role).toBe('driver');
    expect(gunnerView.role).toBe('gunner');
    expect(driverView.cards).toBe(tx.offers.driver);
    expect(gunnerView.cards).toBe(tx.offers.gunner);
    expect(driverView.selectedIndex).toBeNull();
    expect(gunnerView.selectedIndex).toBeNull();

    const progression = m.runtime.systems.progression;
    expect(progression.submitTankSelection(0, 'driver', tx.offerId, 0).accepted).toBe(true);
    expect(progression.submitTankSelection(0, 'gunner', tx.offerId, 0).accepted).toBe(true);
    m.step(1 / 30);
    const tank = m.state.fleet.tanks[0].progression;
    expect(tank.activeLevelUp).toBeNull();
    expect(tank.levelUpOffersCompleted).toBe(1);
    expect(player(m, 'driver').progression.activeUpgradeSelection).toBeUndefined();
    expect(player(m, 'gunner').progression.activeUpgradeSelection).toBeUndefined();
  });

  it('refreshPlayerProgressionViews is a pure derivation; grant paths never write mirrors', () => {
    const m = new Match('f6-derived-pure', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const progression = m.runtime.systems.progression;
    // Granting only mutates tank state; the derived view is refreshed by the
    // caller/step, never as an authoritative write inside the grant.
    progression.addTankXp(0, 10);
    expect(player(m, 'p1').progression.currentXp).toBe(10);
    expect(m.state.fleet.tanks[0].progression.currentXp).toBe(10);
    m.state.fleet.tanks[0].progression.currentXp = 7;
    progression.refreshPlayerProgressionViews();
    expect(player(m, 'p1').progression.currentXp).toBe(7);
  });
});
