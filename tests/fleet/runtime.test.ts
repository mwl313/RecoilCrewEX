import { describe, expect, it } from 'vitest';
import { MatchRuntime } from '../../src/shared/sim/matchRuntime';
import { FLEET_DEFAULT_TANK_ID } from '../../src/shared/fleet/ownership';

describe('per-tank runtime (M03)', () => {
  it('fleet system owns one TankRuntime per fleet entity', () => {
    const runtime = new MatchRuntime('m03-fleet', 'none');
    const fleet = runtime.fleetSystem;
    expect(fleet.tanks.size).toBe(1);
    const tank = fleet.getTank(FLEET_DEFAULT_TANK_ID);
    expect(tank).not.toBeNull();
    expect(tank!.tankId).toBe(FLEET_DEFAULT_TANK_ID);
    expect(tank!.entity).toBe(runtime.state.fleet.tanks[0]);
    expect(tank!.body).toBe(runtime.state.tank);
    expect(tank!.turret).toBe(runtime.state.turret);
    expect(fleet.getTank(42)).toBeNull();
    expect(fleet.livingTanks()).toHaveLength(1);
    expect(fleet.nearestLivingTank(0, 0)?.tankId).toBe(FLEET_DEFAULT_TANK_ID);
  });

  it('per-tank weapon systems and loadouts are distinct instances', () => {
    const a = new MatchRuntime('m03-a', 'none');
    const b = new MatchRuntime('m03-b', 'none');
    expect(a.fleetSystem.primary().weaponSystem).not.toBe(b.fleetSystem.primary().weaponSystem);
    expect(a.fleetSystem.primary().loadout).not.toBe(b.fleetSystem.primary().loadout);
    // M11: legacy match-level projections were removed.
    expect('weaponSystem' in a).toBe(false);
    expect('loadout' in a).toBe(false);
  });

  it('routes driver/gunner input into the owning tank runtime', () => {
    const runtime = new MatchRuntime('m03-input', 'none');
    runtime.setDriverInput(
      { throttle: 0.8, steer: 0.25, dashPressed: false, jumpPressed: false },
      1,
      { playerId: 'single' },
    );
    runtime.setGunnerInput(
      { aimYaw: -0.5, aimPitch: 0.2, primary: true, secondary: false },
      2,
      { playerId: 'single' },
    );
    const tank = runtime.fleetSystem.primary();
    expect(tank.getDriverInput()).toMatchObject({ throttle: 0.8, steer: 0.25 });
    expect(tank.getGunnerInput()).toMatchObject({ aimYaw: -0.5, primary: true });
    runtime.clearGunnerInput();
    expect(tank.getGunnerInput().primary).toBe(false);
    expect(runtime.state.turret.cannonHeld).toBe(false);
  });

  it('consumes driver edges exactly once through the fleet step', () => {
    const runtime = new MatchRuntime('m03-edges', 'none');
    runtime.setDriverInput(
      { throttle: 0, steer: 0, dashPressed: true, jumpPressed: true },
      1,
      { playerId: 'single' },
    );
    runtime.step(1 / 30);
    runtime.step(1 / 30);
    const events = runtime.takeEvents();
    const jumps = events.filter((e) => e.type === 'jump');
    const dashes = events.filter((e) => e.type === 'dash');
    expect(jumps).toHaveLength(1);
    expect(dashes).toHaveLength(1);
    expect(jumps[0].tankId).toBe(FLEET_DEFAULT_TANK_ID);
    expect(jumps[0].playerId).toBe('single');
  });

  it('per-tank rules runtime exposes the resolved movement block', () => {
    const runtime = new MatchRuntime('m03-rules', 'none');
    const tankRules = runtime.fleetSystem.primary().rules;
    expect(tankRules.tankId).toBe(FLEET_DEFAULT_TANK_ID);
    expect(tankRules.archetypeId).toBe('tank.default');
    const block = tankRules.movementBlock();
    expect(block.tank.forwardSpeed).toBeGreaterThan(0);
    // C2 supersession: the per-tank resolver is genuinely independent; it
    // composes over the match resolver's current values but is never the
    // same object (tank-local modifiers cannot leak).
    expect(tankRules.resolver).not.toBe(runtime.rules.resolver);
    expect(tankRules.resolve('tank.maxIntegrity')).toBe(
      runtime.rules.resolver.resolve('tank.maxIntegrity'),
    );
  });

  it('keeps deterministic one-tank simulation parity through the fleet system', () => {
    const a = new MatchRuntime('m03-parity-a', 'none');
    const b = new MatchRuntime('m03-parity-b', 'none');
    for (let i = 0; i < 120; i++) {
      a.setDriverInput(
        { throttle: Math.sin(i * 0.1), steer: Math.cos(i * 0.07), dashPressed: i === 30, jumpPressed: i === 60 },
        i + 1,
        { playerId: 'single' },
      );
      b.setDriverInput(
        { throttle: Math.sin(i * 0.1), steer: Math.cos(i * 0.07), dashPressed: i === 30, jumpPressed: i === 60 },
        i + 1,
        { playerId: 'single' },
      );
      a.step(1 / 30);
      b.step(1 / 30);
    }
    expect(a.state.tank).toEqual(b.state.tank);
    expect(a.state.turret).toEqual(b.state.turret);
    expect(a.fleetSystem.primary().getDriverInput()).toEqual(b.fleetSystem.primary().getDriverInput());
  });
});
