import { describe, expect, it, vi } from 'vitest';
import { loadContentPackFromFilesystem } from '../../src/shared/content/contentLoader';
import { Match } from '../../src/shared/sim/match';
import { createStaticArenaWorld } from '../../src/shared/sim/arenaWorld';
import {
  assertTankExists,
  tankBodyByIdOrNull,
} from '../../src/shared/fleet/combat';
import type { PlayerAssignment } from '../../src/shared/fleet/ownership';
import type { SocketLike } from '../../src/server/room';

const pack = loadContentPackFromFilesystem('content');
const world = createStaticArenaWorld();

const TWO_SOLO: PlayerAssignment[] = [
  { playerId: 'p1', tankId: 0, station: 'solo' },
  { playerId: 'p2', tankId: 1, station: 'solo' },
];

describe('C1 identity fallback removal', () => {
  it('invalid TankId never mutates Tank A', () => {
    const m = new Match('c1-invalid', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const aIntegrity = m.state.fleet.tanks[0].body.integrity;
    const result = m.runtime.systems.damage.applyTank(50, 'bug', undefined, {}, 999);
    expect(result.applied).toBe(false);
    expect(m.state.fleet.tanks[0].body.integrity).toBe(aIntegrity);
    expect(() => assertTankExists(m.runtime.systems, 999)).toThrow();
    expect(tankBodyByIdOrNull(m.runtime.systems, 999)).toBeNull();
    expect(tankBodyByIdOrNull(m.runtime.systems, undefined)).toBeNull();
  });

  it('impulses carry the firing tank id', () => {
    const m = new Match('c1-impulse', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const tank1 = m.runtime.fleetSystem.getTank(1)!;
    m.runtime.systems.recoil.apply({
      tankId: 1,
      sourceId: 'weapon.mainCannon',
      kind: 'cannon',
      direction: { x: 0, y: 1, z: 0 },
      magnitude: 7,
      yawImpulse: 0,
      rollImpulse: 0,
      verticalScale: 1,
      launchThreshold: 0.25,
    });
    const wire = m.runtime.takeImpulseEvents()[0];
    expect(wire.tankId).toBe(1);
    expect(tank1.body.vy).toBeCloseTo(7, 5);
    expect(m.state.fleet.tanks[0].body.vy).toBe(0);
  });

  it('Solo station discrete Gunner actions are accepted', async () => {
    vi.resetModules();
    process.env.FLEET_DEV_PRESET = 'two-solo';
    const { RoomManager } = await import('../../src/server/room');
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
    const manager = new RoomManager();
    const a = new FakeSocket();
    manager.handle(a, { t: 'create' });
    const code = a.last('created')!.code as string;
    const b = new FakeSocket();
    manager.handle(b, { t: 'join', code });
    manager.handle(a, { t: 'ready', ready: true });
    manager.handle(b, { t: 'ready', ready: true });
    let now = 1000000;
    for (let i = 0; i < 150; i++) {
      now += 1000 / 30;
      manager.tick(1 / 30);
    }
    const room = manager.rooms.get(code)!;
    expect(manager.getClient(a)!.station).toBe('solo');
    manager.handle(a, {
      t: 'action',
      actionSeq: 1,
      tankId: 0,
      action: 'mgStart',
    });
    expect(a.last('actionResult')?.accepted).toBe(true);
    delete process.env.FLEET_DEV_PRESET;
  });
});

describe('C1 local acknowledgements and 4-player resilience', () => {
  it('per-client snapshots carry only the local tank acknowledgement', async () => {
    vi.resetModules();
    const { RoomManager } = await import('../../src/server/room');
    class FakeSocket implements SocketLike {
      sent: Record<string, unknown>[] = [];
      send(msg: unknown) {
        this.sent.push(msg as Record<string, unknown>);
      }
      close() {}
      last(t: string) {
        return [...this.sent].reverse().find((m) => m.t === t);
      }
      snapshots() {
        return this.sent.filter((m) => m.t === 'snapshot');
      }
    }
    const manager = new RoomManager();
    const sockets: FakeSocket[] = [];
    const join = (): FakeSocket => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    };
    const host = join();
    manager.handle(host, { t: 'create' });
    const code = host.last('created')!.code as string;
    const b = join();
    manager.handle(b, { t: 'join', code });
    const room = manager.rooms.get(code)!;
    manager.handle(host, {
      t: 'lobbySetFleetPreset',
      preset: 'fullSquadron',
      lobbyRevision: room.lobbyRevision,
    });
    manager.handle(host, {
      t: 'lobbyClaimStation',
      tankId: 0,
      station: 'solo',
      lobbyRevision: room.lobbyRevision,
    });
    manager.handle(b, {
      t: 'lobbyClaimStation',
      tankId: 1,
      station: 'solo',
      lobbyRevision: room.lobbyRevision,
    });
    const c = join();
    manager.handle(c, { t: 'join', code });
    const d = join();
    manager.handle(d, { t: 'join', code });
    for (const socket of sockets) {
      manager.handle(socket, { t: 'lobbyReadySet', ready: true, lobbyRevision: room.lobbyRevision });
    }
    let now = 1000000;
    for (let i = 0; i < 150; i++) {
      now += 1000 / 30;
      manager.tick(1 / 30);
    }
    const match = room.match!;
    // Tank A processes driver seq 90; Tank B only seq 5.
    manager.handle(host, {
      t: 'input',
      seq: 90,
      tankId: 0,
      driver: { throttle: 1, steer: 0, dashPressed: false, jumpPressed: false },
    });
    manager.handle(b, {
      t: 'input',
      seq: 5,
      tankId: 1,
      driver: { throttle: 1, steer: 0, dashPressed: false, jumpPressed: false },
    });
    now += 1000 / 30;
    manager.tick(1 / 30);
    manager.tick(1 / 30);
    const hostAck = host.snapshots().at(-1)?.localAck as
      | { tankId: number; driverInputSeq: number }
      | undefined;
    const bAck = b.snapshots().at(-1)?.localAck as
      | { tankId: number; driverInputSeq: number }
      | undefined;
    expect(hostAck?.tankId).toBe(0);
    expect(hostAck?.driverInputSeq).toBeGreaterThanOrEqual(90);
    expect(bAck?.tankId).toBe(1);
    expect(bAck?.driverInputSeq).toBeLessThan(90);
    expect(match.runtime.fleetSystem.getTank(0)!.ackState().driverInputSeq).toBe(90);
    expect(match.runtime.fleetSystem.getTank(1)!.ackState().driverInputSeq).toBe(5);
  });

  it('player 3 timeout clears only that player tank input', async () => {
    vi.resetModules();
    const { RoomManager } = await import('../../src/server/room');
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
    let now = 1000000;
    const manager = new RoomManager({ now: () => now });
    const sockets: FakeSocket[] = [];
    const join = (): FakeSocket => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    };
    const host = join();
    manager.handle(host, { t: 'create' });
    const code = host.last('created')!.code as string;
    const b = join();
    manager.handle(b, { t: 'join', code });
    const room = manager.rooms.get(code)!;
    manager.handle(host, {
      t: 'lobbySetFleetPreset',
      preset: 'fullSquadron',
      lobbyRevision: room.lobbyRevision,
    });
    manager.handle(host, {
      t: 'lobbyClaimStation',
      tankId: 0,
      station: 'solo',
      lobbyRevision: room.lobbyRevision,
    });
    manager.handle(b, {
      t: 'lobbyClaimStation',
      tankId: 1,
      station: 'solo',
      lobbyRevision: room.lobbyRevision,
    });
    const c = join();
    manager.handle(c, { t: 'join', code });
    const d = join();
    manager.handle(d, { t: 'join', code });
    for (const socket of sockets) {
      manager.handle(socket, { t: 'lobbyReadySet', ready: true, lobbyRevision: room.lobbyRevision });
    }
    for (let i = 0; i < 150; i++) {
      now += 1000 / 30;
      manager.tick(1 / 30);
    }
    const match = room.match!;
    // Player 3 (tank 2) sends input, then goes idle past the timeout.
    manager.handle(sockets[2], {
      t: 'input',
      seq: 1,
      tankId: 2,
      driver: { throttle: 1, steer: 0, dashPressed: false, jumpPressed: false },
    });
    const t2 = match.runtime.fleetSystem.getTank(2)!;
    expect(t2.getDriverInput().throttle).toBe(1);
    now += 2000;
    manager.tick(1 / 30);
    expect(t2.getDriverInput().throttle).toBe(0);
    expect(match.runtime.fleetSystem.getTank(0)!.getDriverInput().throttle).toBe(0);
  });
});
