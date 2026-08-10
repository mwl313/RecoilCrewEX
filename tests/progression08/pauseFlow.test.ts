import { describe, expect, it } from 'vitest';
import { makeMatch, spawnEnemy, step } from './helpers';

describe('live reward flow (M08: no global pause)', () => {
  it('enemy movement and tank physics continue during upgrade selection', () => {
    const m = makeMatch();
    const e = spawnEnemy(m, 'enemy.scrapBug', m.state.tank.x + 8, m.state.tank.z);
    m.systems.progression.addXp(20);
    m.setDriverInput({ throttle: 1, steer: 0, dashPressed: false, jumpPressed: false });
    const enemyX = e.x;
    const tankZ = m.state.tank.z;
    step(m, 30);
    expect(e.x).not.toBe(enemyX);
    expect(m.state.tank.z).not.toBe(tankZ);
    expect(m.state.time).toBeGreaterThan(0);
  });

  it('horde/stage timers advance because sim time is not frozen', () => {
    const m = makeMatch();
    m.systems.progression.addXp(20);
    const stageTime = m.systems.stage.state.farmingTimeRemaining;
    step(m, 30);
    expect(m.systems.stage.state.farmingTimeRemaining).toBeLessThan(stageTime);
  });

  it('wall-clock selection timeout resolves the live offer while gameplay continues', () => {
    const m = makeMatch();
    m.systems.progression.addXp(20);
    const active = m.state.teamProgression.activeSelection!;
    step(m, 60);
    expect(m.state.time).toBeGreaterThan(0);
    expect(m.checkProgressionTimeout(active.expiresAtWallMs! + 1)).toBe(true);
    expect(m.state.matchFlow).toBe('playing');
  });
});
