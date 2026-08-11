import { describe, expect, it } from 'vitest';
import { nextThreshold } from '../../src/shared/progression/levelCurve';
import { makeMatch, resolveAnyOffer, resolveAllOffers } from './helpers';

describe('tank experience and queued level-ups (C3)', () => {
  const tank = (m: ReturnType<typeof makeMatch>) => m.state.fleet.tanks[0].progression;

  it('one threshold crossing increments level and queues one offer', () => {
    const m = makeMatch();
    m.systems.progression.addXp(20);
    expect(tank(m).level).toBe(2);
    expect(tank(m).pendingLevelUps).toBe(0); // consumed by the live transaction
    expect(tank(m).xpForNextLevel).toBe(45);
    expect(m.state.matchFlow).toBe('playing'); // F3
    expect(m.state.fleet.tanks[0].progression.activeLevelUp).not.toBeNull();
    resolveAllOffers(m);
    expect(tank(m).pendingLevelUps).toBe(0);
    expect(m.state.matchFlow).toBe('playing');
  });

  it('large XP queues multiple pending level-ups', () => {
    const m = makeMatch();
    m.systems.progression.addXp(50); // xpMultiplier 2 → 100 XP gained
    expect(tank(m).level).toBe(3);
    expect(tank(m).pendingLevelUps).toBe(1); // one consumed by the transaction
  });

  it('continues through overflow thresholds and caps cleanly at level 99', () => {
    const m = makeMatch();
    const curve = m.rules.levelCurveContent!;
    expect(nextThreshold(curve, 9)).toBe(355);
    expect(nextThreshold(curve, 10)).toBe(410);

    m.systems.progression.addXp(1_000_000);
    expect(tank(m).level).toBe(99);
    expect(tank(m).currentXp).toBe(0);
    expect(tank(m).pendingLevelUps).toBe(97); // one consumed by the transaction

    const totalBeforeCapGrant = tank(m).totalXpCollected;
    m.systems.progression.addXp(100);
    expect(tank(m).totalXpCollected).toBe(totalBeforeCapGrant);
  });

  it('pending offers resolve sequentially', () => {
    const m = makeMatch();
    m.systems.progression.addXp(50);
    resolveAnyOffer(m);
    expect(tank(m).pendingLevelUps).toBe(0); // next queued level promoted
    expect(m.state.teamProgression.activeSelection).not.toBeNull();
    resolveAllOffers(m);
    expect(tank(m).pendingLevelUps).toBe(0);
    expect(m.state.matchFlow).toBe('playing');
  });

  it('terminal states suppress new XP', () => {
    const m = makeMatch();
    m.state.phase = 'results';
    const before = tank(m).totalXpCollected;
    m.systems.progression.addXp(50);
    expect(tank(m).totalXpCollected).toBe(before);
  });
});
