import { describe, expect, it } from 'vitest';
import { makeMatch, step } from './helpers';

describe('authoritative live upgrade selection (M08 no pause)', () => {
  it('gameplay continues during selection and resolves after single selection', () => {
    const m = makeMatch();
    m.systems.progression.addXp(20);
    expect(m.state.matchFlow).toBe('playing'); // F3: shared flow stays playing
    expect(m.state.fleet.tanks[0].progression.activeLevelUp).not.toBeNull();
    const timeAtStart = m.state.time;
    step(m, 30);
    expect(m.state.time).toBeGreaterThan(timeAtStart);
    const active = m.state.teamProgression.activeSelection!;
    m.submitProgressionSelection('single', active.offerId, 1);
    expect(m.state.matchFlow).toBe('playing');
    step(m, 5);
    expect(m.state.time).toBeGreaterThan(timeAtStart + 1);
  });

  it('invalid role/index/offer are rejected; selection applies once', () => {
    const m = makeMatch();
    m.systems.progression.addXp(20);
    const active = m.state.teamProgression.activeSelection!;
    expect(m.submitProgressionSelection('driver', active.offerId, 9).accepted).toBe(false);
    expect(m.submitProgressionSelection('gunner', 'nope', 0).accepted).toBe(false);
    expect(m.submitProgressionSelection('single', active.offerId, 0).accepted).toBe(true);
    expect(m.submitProgressionSelection('single', active.offerId, 2).accepted).toBe(false);
  });

  it('ten-second wall-clock timeout auto-picks deterministically', () => {
    const m = makeMatch();
    m.systems.progression.addXp(20);
    const active = m.state.teamProgression.activeSelection!;
    expect(m.checkProgressionTimeout(active.expiresAtWallMs! + 10_000)).toBe(true);
    expect(m.state.teamProgression.activeSelection).toBeNull();
    expect(m.state.matchFlow).toBe('playing');
  });

  it('gameplay inputs apply during the live offer', () => {
    const m = makeMatch();
    m.systems.progression.addXp(20);
    m.setDriverInput({ throttle: 1, steer: 0, dashPressed: false, jumpPressed: false });
    step(m, 5);
    expect(Math.hypot(m.state.tank.vx, m.state.tank.vz)).toBeGreaterThan(0);
  });

  it('level cards create independent multiply modifiers', () => {
    const m = makeMatch();
    m.systems.progression.addXp(20);
    m.submitProgressionSelection('single', m.state.teamProgression.activeSelection!.offerId, 0);
    m.systems.progression.addXp(45);
    m.submitProgressionSelection('single', m.state.teamProgression.activeSelection!.offerId, 0);
    // C3: level-up modifiers land on the tank resolver, never the match.
    expect(m.fleetSystem.primary().rules.resolver.modifierCount()).toBeGreaterThanOrEqual(2);
    expect(m.rules.resolver.modifierSources().some((s) => s.startsWith('tankUpgrade:'))).toBe(false);
  });
});
