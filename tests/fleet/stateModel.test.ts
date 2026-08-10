import { describe, expect, it } from 'vitest';
import { MatchRuntime } from '../../src/shared/sim/matchRuntime';
import {
  defaultAssignments,
  FLEET_DEFAULT_TANK_ID,
  validateFleetAssignments,
  type PlayerAssignment,
} from '../../src/shared/fleet/ownership';

describe('fleet state model (M02)', () => {
  it('single-player default is one solo fleet tank with shared compat refs', () => {
    const runtime = new MatchRuntime('m02-single', 'none');
    const s = runtime.state;
    expect(s.fleet.tanks).toHaveLength(1);
    const tankEntity = s.fleet.tanks[0];
    expect(tankEntity.id).toBe(FLEET_DEFAULT_TANK_ID);
    expect(tankEntity.controlMode).toBe('solo');
    expect(tankEntity.archetypeId).toBeTypeOf('string');
    expect(tankEntity.body).toBe(s.tank); // compatibility projection, same object
    expect(tankEntity.turret).toBe(s.turret);
    expect(tankEntity.disabled).toBe(false);
    expect(tankEntity.repairRemaining).toBe(0);
    expect(tankEntity.relics).toEqual({ stacks: {}, acquisitionOrder: [], acquisitionSequence: 0 });
    expect(tankEntity.rewardGuard).toEqual({ active: false, startedAt: 0, expiresAt: 0, rearmAt: 0, source: null });
    expect(s.fleet.players).toHaveLength(1);
    expect(s.fleet.players[0].assignment.station).toBe('solo');
    expect(s.fleet.assignments).toEqual(runtime.getAssignments());
    expect(validateFleetAssignments(s.fleet.assignments).valid).toBe(true);
  });

  it('classic multiplayer room produces one split fleet tank with two players', () => {
    const assignments: PlayerAssignment[] = defaultAssignments('multiplayer', [
      { playerId: 'p-driver', seat: 'driver' },
      { playerId: 'p-gunner', seat: 'gunner' },
    ]);
    const runtime = new MatchRuntime('m02-split', 'none', undefined, undefined, undefined, undefined, assignments);
    const s = runtime.state;
    expect(s.fleet.tanks).toHaveLength(1);
    expect(s.fleet.tanks[0].controlMode).toBe('split');
    expect(s.fleet.players).toHaveLength(2);
    expect(s.fleet.players.map((p) => p.assignment.station)).toEqual(['driver', 'gunner']);
    expect(s.fleet.assignments).toEqual(assignments);
    expect(runtime.assignmentForPlayer('p-driver')?.tankId).toBe(FLEET_DEFAULT_TANK_ID);
  });

  it('looks fleet tanks up by stable id, never by index assumptions alone', () => {
    const runtime = new MatchRuntime('m02-lookup', 'none');
    const entity = runtime.getFleetTank(FLEET_DEFAULT_TANK_ID);
    expect(entity).not.toBeNull();
    expect(entity?.id).toBe(FLEET_DEFAULT_TANK_ID);
    expect(runtime.getFleetTank(99)).toBeNull();
    expect(runtime.primaryTankEntity().id).toBe(FLEET_DEFAULT_TANK_ID);
  });

  it('serializes the fleet block with value-identical tank/turret projections', () => {
    const runtime = new MatchRuntime('m02-wire', 'none');
    const s = runtime.state;
    s.tank.x = 12.5;
    s.tank.yaw = 0.75;
    const wire = JSON.parse(JSON.stringify(s)) as typeof s;
    expect(wire.fleet.tanks).toHaveLength(1);
    expect(wire.fleet.tanks[0].body.x).toBe(12.5);
    expect(wire.fleet.tanks[0].body.yaw).toBe(0.75);
    expect(wire.tank.x).toBe(12.5);
    expect(wire.tank.yaw).toBe(0.75);
    expect(wire.turret).toEqual(wire.fleet.tanks[0].turret);
    expect(wire.fleet.tanks[0].body.tankId).toBe(FLEET_DEFAULT_TANK_ID);
    expect(wire.fleet.assignments[0].playerId).toBe('single');
  });

  it('keeps the compat projection authoritative during simulation', () => {
    const runtime = new MatchRuntime('m02-sim', 'none');
    const s = runtime.state;
    runtime.setDriverInput(
      { throttle: 1, steer: 0, dashPressed: false, jumpPressed: false },
      1,
      { playerId: 'single' },
    );
    runtime.step(1 / 30);
    expect(s.fleet.tanks[0].body).toBe(s.tank);
    expect(s.fleet.tanks[0].body.x).toBe(s.tank.x);
    // The fleet entity is the authoritative source; compat stays identical.
    expect(s.fleet.tanks[0].body.vx).toBe(s.tank.vx);
  });
});
