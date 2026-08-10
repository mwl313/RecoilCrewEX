import { describe, expect, it } from 'vitest';
import { RoomManager, type SocketLike } from '../../src/server/room';
import { FLEET_DEFAULT_TANK_ID, validateFleetAssignments } from '../../src/shared/fleet/ownership';

class FakeSocket implements SocketLike {
  sent: Record<string, unknown>[] = [];
  send(msg: unknown) {
    this.sent.push(msg as Record<string, unknown>);
  }
  close() {}
  last(t: string) {
    return [...this.sent].reverse().find((m) => m.t === t);
  }
}

function makeManager() {
  let now = 1000000;
  const manager = new RoomManager({ now: () => now });
  return {
    manager,
    advance(ms: number) {
      now += ms;
    },
  };
}

function stepSeconds(manager: RoomManager, advance: (ms: number) => void, seconds: number) {
  const ticks = Math.round(seconds * 30);
  for (let i = 0; i < ticks; i++) {
    advance(1000 / 30);
    manager.tick(1 / 30);
  }
}

function startCrew() {
  const { manager, advance } = makeManager();
  const a = new FakeSocket();
  const b = new FakeSocket();
  manager.handle(a, { t: 'create' });
  const code = a.last('created')!.code as string;
  manager.handle(b, { t: 'join', code });
  manager.handle(a, { t: 'ready', ready: true });
  manager.handle(b, { t: 'ready', ready: true });
  stepSeconds(manager, advance, 3.4);
  const room = manager.rooms.get(code)!;
  return { manager, advance, a, b, code, room, created: a.last('created')!, joined: b.last('joined')! };
}

describe('fleet identity over the network (M01)', () => {
  it('created/joined payloads carry stable playerId/tankId/assignment', () => {
    const { created, joined } = startCrew();
    expect(created.playerId).toBeTypeOf('string');
    expect(created.tankId).toBe(FLEET_DEFAULT_TANK_ID);
    expect(created.assignment).toEqual({
      playerId: created.playerId,
      tankId: FLEET_DEFAULT_TANK_ID,
      station: 'driver',
    });
    expect(joined.playerId).toBeTypeOf('string');
    expect(joined.tankId).toBe(FLEET_DEFAULT_TANK_ID);
    expect(joined.assignment).toEqual({
      playerId: joined.playerId,
      tankId: FLEET_DEFAULT_TANK_ID,
      station: 'gunner',
    });
  });

  it('match owns one stable tank and one assignment per player', () => {
    const { room, created, joined } = startCrew();
    const match = room.match!;
    expect(match.getTankId()).toBe(FLEET_DEFAULT_TANK_ID);
    const assignments = match.getAssignments();
    expect(assignments).toHaveLength(2);
    expect(validateFleetAssignments(assignments).valid).toBe(true);
    expect(match.assignmentForPlayer(created.playerId as string)?.station).toBe('driver');
    expect(match.assignmentForPlayer(joined.playerId as string)?.station).toBe('gunner');
    expect(match.assignmentForPlayer('stranger')).toBeNull();
  });

  it('rejects input and actions targeting another tank id', () => {
    const { manager, a, b, room, joined } = startCrew();
    const match = room.match!;
    manager.handle(a, {
      t: 'input',
      seq: 1,
      tankId: 7,
      driver: { throttle: 1, steer: 0, dashPressed: false, jumpPressed: false },
    });
    expect(a.last('error')?.code).toBe('wrong_tank');
    expect(match.getDriverInput().throttle).toBe(0);

    manager.handle(a, {
      t: 'input',
      seq: 2,
      tankId: FLEET_DEFAULT_TANK_ID,
      driver: { throttle: 1, steer: -0.5, dashPressed: true, jumpPressed: false },
    });
    expect(match.getDriverInput().throttle).toBe(1);
    expect(match.getDriverInput().steer).toBe(-0.5);

    manager.handle(b, {
      t: 'action',
      actionSeq: 1,
      tankId: 9,
      action: 'mgStart',
    });
    expect(b.last('error')?.code).toBe('wrong_tank');

    manager.handle(b, {
      t: 'action',
      actionSeq: 2,
      tankId: FLEET_DEFAULT_TANK_ID,
      action: 'mgStart',
    });
    expect(b.last('actionResult')?.accepted).toBe(true);
    // Sequence protection still works for the owning tank.
    manager.handle(b, {
      t: 'action',
      actionSeq: 2,
      tankId: FLEET_DEFAULT_TANK_ID,
      action: 'mgStart',
    });
    const actionResults = b.sent.filter((m) => m.t === 'actionResult');
    expect(actionResults).toHaveLength(1); // duplicate seq ignored, no second result
    void joined;
  });

  it('stamps tank/player ownership on fired shells and shot events', () => {
    const { manager, b, room, joined } = startCrew();
    const match = room.match!;
    const bPlayerId = joined.playerId as string;
    // Refresh the gunner's input freshness so the input-timeout clear does
    // not wipe action latches between sends.
    manager.handle(b, {
      t: 'input',
      seq: 1,
      tankId: FLEET_DEFAULT_TANK_ID,
      gunner: { aimYaw: Math.PI / 2, aimPitch: 0.05, primary: false, secondary: false },
    });
    manager.handle(b, {
      t: 'action',
      actionSeq: 2,
      tankId: FLEET_DEFAULT_TANK_ID,
      action: 'secondaryPressed',
    });
    expect(b.last('actionResult')?.accepted).toBe(true);
    manager.tick(1 / 30); // step latches the hold state
    manager.handle(b, {
      t: 'action',
      actionSeq: 3,
      tankId: FLEET_DEFAULT_TANK_ID,
      action: 'secondaryReleased',
    });
    expect(b.last('actionResult')?.accepted).toBe(true);
    manager.tick(1 / 30);
    const shell = match.state.shells.find((s) => s.kind === 'cannon');
    expect(shell).toBeDefined();
    expect(shell?.ownerTankId).toBe(FLEET_DEFAULT_TANK_ID);
    expect(shell?.ownerPlayerId).toBe(bPlayerId);
    const shot = b.sent
      .filter((m) => m.t === 'event')
      .map((m) => m.event as Record<string, unknown>)
      .find((e) => e.type === 'shot');
    expect(shot?.tankId).toBe(FLEET_DEFAULT_TANK_ID);
    expect(shot?.playerId).toBe(bPlayerId);
  });
});
