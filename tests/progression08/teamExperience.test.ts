import { describe, expect, it } from 'vitest';
import { nextThreshold } from '../../src/shared/progression/levelCurve';
import { makeMatch, resolveAnyOffer, resolveAllOffers } from './helpers';

describe('personal experience and queued level-ups (M07 personal XP)', () => {
  const personal = (m: ReturnType<typeof makeMatch>) => m.state.fleet.players[0].progression;

  it('one threshold crossing increments level and queues one offer', () => {
    const m = makeMatch();
    m.systems.progression.addXp(20);
    expect(personal(m).level).toBe(2);
    expect(personal(m).pendingLevelUps).toBe(0); // promoted into the offer flow
    expect(m.state.teamProgression.pendingLevelUps).toBe(1); // compat bridge
    expect(personal(m).xpForNextLevel).toBe(45);
    expect(m.state.matchFlow).toBe('upgradeSelection');
    resolveAllOffers(m);
    expect(m.state.teamProgression.pendingLevelUps).toBe(0);
    expect(personal(m).pendingLevelUps).toBe(0);
    expect(m.state.matchFlow).toBe('playing');
  });

  it('large XP queues multiple pending level-ups', () => {
    const m = makeMatch();
    m.systems.progression.addXp(50); // xpMultiplier 2 → 100 XP gained
    expect(personal(m).level).toBe(3);
    expect(personal(m).pendingLevelUps).toBe(1); // one already promoted
    expect(m.state.teamProgression.pendingLevelUps).toBe(1);
  });

  it('continues through overflow thresholds and caps cleanly at level 99', () => {
    const m = makeMatch();
    const curve = m.rules.levelCurveContent!;
    expect(nextThreshold(curve, 9)).toBe(355);
    expect(nextThreshold(curve, 10)).toBe(410);

    m.systems.progression.addXp(1_000_000);
    expect(personal(m).level).toBe(99);
    expect(personal(m).currentXp).toBe(0);
    expect(personal(m).pendingLevelUps).toBe(97); // one promoted to the offer
    expect(m.state.teamProgression.pendingLevelUps).toBe(1);

    const totalBeforeCapGrant = personal(m).totalXpCollected;
    m.systems.progression.addXp(100);
    expect(personal(m).totalXpCollected).toBe(totalBeforeCapGrant);
  });

  it('pending offers resolve sequentially', () => {
    const m = makeMatch();
    m.systems.progression.addXp(50);
    resolveAnyOffer(m);
    expect(m.state.teamProgression.pendingLevelUps).toBe(1);
    expect(personal(m).pendingLevelUps).toBe(0); // next queued level promoted
    expect(m.state.teamProgression.activeSelection).not.toBeNull();
    resolveAllOffers(m);
    expect(m.state.teamProgression.pendingLevelUps).toBe(0);
    expect(personal(m).pendingLevelUps).toBe(0);
    expect(m.state.matchFlow).toBe('playing');
  });

  it('terminal states suppress new XP', () => {
    const m = makeMatch();
    m.state.phase = 'results';
    const before = personal(m).totalXpCollected;
    m.systems.progression.addXp(50);
    expect(personal(m).totalXpCollected).toBe(before);
  });
});
