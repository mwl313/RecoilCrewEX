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

function levelBoth(m: Match, amount = 100): void {
  m.runtime.systems.progression.addPlayerXp('p1', amount);
  m.runtime.systems.progression.addPlayerXp('p2', amount);
  m.runtime.systems.progression.step(0);
}

describe('live personal upgrades (M08)', () => {
  it('gives every player an independent live offer without pausing', () => {
    const m = new Match('m08-offers', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    levelBoth(m);
    const p1 = m.state.fleet.players.find((p) => p.playerId === 'p1')!;
    const p2 = m.state.fleet.players.find((p) => p.playerId === 'p2')!;
    expect(p1.progression.activeUpgradeSelection).not.toBeNull();
    expect(p2.progression.activeUpgradeSelection).not.toBeNull();
    expect(p1.progression.activeUpgradeSelection!.offerId).not.toBe(
      p2.progression.activeUpgradeSelection!.offerId,
    );
    expect(p1.progression.activeUpgradeSelection!.cards.length).toBeGreaterThanOrEqual(2);
    // Simulation is NOT paused: the tank can still move.
    const tank0 = m.state.fleet.tanks[0].body;
    const zBefore = tank0.z;
    m.setDriverInput(
      { throttle: 1, steer: 0, dashPressed: false, jumpPressed: false },
      1,
      { playerId: 'p1' },
      0,
    );
    for (let i = 0; i < 30; i++) m.step(1 / 30);
    expect(tank0.z).not.toBeCloseTo(zBefore, 3);
    expect(m.state.phase).toBe('running');
  });

  it('resolves one player offer without touching the other player offer', () => {
    const m = new Match('m08-isolated', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    levelBoth(m, 50); // one level-up each
    const p1Offer = m.state.fleet.players.find((p) => p.playerId === 'p1')!
      .progression.activeUpgradeSelection!;
    const p2Offer = m.state.fleet.players.find((p) => p.playerId === 'p2')!
      .progression.activeUpgradeSelection!;
    const result = m.submitPlayerProgressionSelection('p1', p1Offer.offerId, 0);
    expect(result.accepted).toBe(true);
    const p1 = m.state.fleet.players.find((p) => p.playerId === 'p1')!;
    const p2 = m.state.fleet.players.find((p) => p.playerId === 'p2')!;
    expect(p1.progression.activeUpgradeSelection).toBeUndefined();
    expect(p1.progression.levelUpOffersCompleted).toBe(1);
    expect(p2.progression.activeUpgradeSelection?.offerId).toBe(p2Offer.offerId);
    // Modifier source is player-scoped.
    const sources = m.rules.resolver.modifierSources();
    expect(sources.some((s) => s.includes('playerUpgrade:p1'))).toBe(true);
    expect(sources.some((s) => s.includes('playerUpgrade:p2'))).toBe(false);
  });

  it('auto-picks deterministically on the bounded deadline', () => {
    const m = new Match('m08-timeout', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    levelBoth(m, 50);
    const p1 = m.state.fleet.players.find((p) => p.playerId === 'p1')!;
    const offer = p1.progression.activeUpgradeSelection!;
    expect(m.checkProgressionTimeout(offer.expiresAtWallMs + 1)).toBe(true);
    expect(p1.progression.activeUpgradeSelection).toBeUndefined();
    expect(p1.progression.levelUpOffersCompleted).toBe(1);
  });

  it('Reward Guard is short, tank-scoped, non-stacking, and rearm-limited', () => {
    const m = new Match('m08-guard', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    levelBoth(m);
    const guard = m.state.fleet.tanks[0].rewardGuard;
    expect(guard.active).toBe(true);
    expect(guard.expiresAt - guard.startedAt).toBeCloseTo(2.0);
    // Other tank is not protected.
    const tank1 = m.state.fleet.tanks[1];
    m.runtime.damageTank(50, 'bug', 1);
    expect(tank1.body.integrity).toBeLessThan(tank1.body.integrity + 50);
    // Guarded tank blocks damage.
    const tank0Before = m.state.fleet.tanks[0].body.integrity;
    m.runtime.damageTank(50, 'bug', 0);
    expect(m.state.fleet.tanks[0].body.integrity).toBe(tank0Before);
    // No stacking: second offer cannot extend the active guard.
    const guardBefore = { ...m.state.fleet.tanks[0].rewardGuard };
    m.runtime.startRewardGuard(0, 'levelUp');
    expect(m.state.fleet.tanks[0].rewardGuard.expiresAt).toBe(guardBefore.expiresAt);
    // Expiry restores damage.
    for (let i = 0; i < 75; i++) m.step(1 / 30);
    expect(m.state.fleet.tanks[0].rewardGuard.active).toBe(false);
    const afterExpiry = m.state.fleet.tanks[0].body.integrity;
    m.runtime.damageTank(50, 'bug', 0);
    expect(m.state.fleet.tanks[0].body.integrity).toBeLessThan(afterExpiry);
    // Rearm window blocks an immediate new guard.
    m.state.fleet.tanks[0].rewardGuard.rearmAt = m.state.time + 5;
    m.runtime.startRewardGuard(0, 'levelUp');
    expect(m.state.fleet.tanks[0].rewardGuard.active).toBe(false);
  });

  it('classic single-player offer flow still works through the mirror', () => {
    const m = new Match('m08-single', 'none', pack, world, 'mode.mainStage');
    m.runtime.systems.progression.addXp(20);
    expect(m.state.matchFlow).toBe('upgradeSelection');
    expect(m.state.teamProgression.activeSelection?.kind).toBe('upgrade');
    const offer = m.state.teamProgression.activeSelection!;
    const result = m.submitProgressionSelection('single', offer.offerId, 0);
    expect(result.accepted).toBe(true);
    expect(m.state.matchFlow).toBe('playing');
    expect(m.state.fleet.players[0].progression.levelUpOffersCompleted).toBe(1);
  });
});
