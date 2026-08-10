import { describe, expect, it, vi } from 'vitest';
import { loadContentPackFromFilesystem } from '../../src/shared/content/contentLoader';
import { Match } from '../../src/shared/sim/match';
import { createStaticArenaWorld } from '../../src/shared/sim/arenaWorld';
import type { PlayerAssignment } from '../../src/shared/fleet/ownership';
import type { SocketLike } from '../../src/server/room';

const pack = loadContentPackFromFilesystem('content');
const world = createStaticArenaWorld();

const TWO_CREWS: PlayerAssignment[] = [
  { playerId: 'a', tankId: 0, station: 'driver' },
  { playerId: 'b', tankId: 0, station: 'gunner' },
  { playerId: 'c', tankId: 1, station: 'driver' },
  { playerId: 'd', tankId: 1, station: 'gunner' },
];

describe('multiple split-control tanks (M06)', () => {
  it('simulates two split tanks with independent driver/gunner inputs', () => {
    const m = new Match('m06-two-crews', 'none', pack, world, 'mode.mainStage', TWO_CREWS);
    expect(m.state.fleet.tanks.map((t) => t.controlMode)).toEqual(['split', 'split']);
    m.setDriverInput({ throttle: 1, steer: 0, dashPressed: false, jumpPressed: false }, 1, { playerId: 'a' }, 0);
    m.setDriverInput({ throttle: -1, steer: 0.4, dashPressed: false, jumpPressed: false }, 1, { playerId: 'c' }, 1);
    m.setGunnerInput({ aimYaw: 0.3, aimPitch: 0.1, primary: true, secondary: false }, 1, { playerId: 'b' }, 0);
    m.setGunnerInput({ aimYaw: -0.8, aimPitch: 0.2, primary: false, secondary: false }, 1, { playerId: 'd' }, 1);
    expect(m.runtime.fleetSystem.getTank(0)!.getDriverInput().throttle).toBe(1);
    expect(m.runtime.fleetSystem.getTank(1)!.getDriverInput().throttle).toBe(-1);
    expect(m.runtime.fleetSystem.getTank(0)!.getGunnerInput().primary).toBe(true);
    expect(m.runtime.fleetSystem.getTank(1)!.getGunnerInput().aimYaw).toBe(-0.8);
    expect(m.runtime.ownershipFor(0).driverPlayerId).toBe('a');
    expect(m.runtime.ownershipFor(0).gunnerPlayerId).toBe('b');
    expect(m.runtime.ownershipFor(1).driverPlayerId).toBe('c');
    expect(m.runtime.ownershipFor(1).gunnerPlayerId).toBe('d');
  });

  it('routes gunner actions to the correct tank only', () => {
    const m = new Match('m06-actions', 'none', pack, world, 'mode.mainStage', TWO_CREWS);
    const accepted = m.applyGunnerAction('secondaryPressed', 1, undefined, { playerId: 'b' }, 0);
    expect(accepted.accepted).toBe(true);
    m.step(1 / 30);
    m.applyGunnerAction('secondaryReleased', 2, undefined, { playerId: 'b' }, 0);
    m.step(1 / 30);
    const shells = m.state.shells.filter((s) => s.ownerTankId === 0);
    expect(shells.length).toBeGreaterThan(0);
    expect(m.state.shells.some((s) => s.ownerTankId === 1)).toBe(false);
  });

  it('relays driver input only to the gunner of the same tank', async () => {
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
      preset: 'twoCrews',
      lobbyRevision: room.lobbyRevision,
    });
    const c = join();
    manager.handle(c, { t: 'join', code });
    const d = join();
    manager.handle(d, { t: 'join', code });
    const assignments: Array<{ tankId: number; station: 'driver' | 'gunner' }> = [
      { tankId: 0, station: 'driver' },
      { tankId: 0, station: 'gunner' },
      { tankId: 1, station: 'driver' },
      { tankId: 1, station: 'gunner' },
    ];
    for (let i = 0; i < 4; i++) {
      manager.handle(sockets[i], {
        t: 'lobbyClaimStation',
        tankId: assignments[i].tankId,
        station: assignments[i].station,
        lobbyRevision: room.lobbyRevision,
      });
    }
    for (const socket of sockets) {
      manager.handle(socket, { t: 'lobbyReadySet', ready: true, lobbyRevision: room.lobbyRevision });
    }
    let now = 1000000;
    for (let i = 0; i < 150; i++) {
      now += 1000 / 30;
      manager.tick(1 / 30);
    }
    const match = room.match!;
    expect(match.state.fleet.tanks).toHaveLength(2);
    const clients = sockets.map((s) => manager.getClient(s)!);
    expect(clients.map((cl) => `${cl.tankId}:${cl.station}`)).toEqual([
      '0:driver',
      '0:gunner',
      '1:driver',
      '1:gunner',
    ]);

    sockets[0].sent.length = 0;
    sockets[1].sent.length = 0;
    sockets[2].sent.length = 0;
    sockets[3].sent.length = 0;
    manager.handle(sockets[0], {
      t: 'input',
      seq: 1,
      tankId: 0,
      driver: { throttle: 1, steer: 0, dashPressed: true, jumpPressed: false },
    });
    const relaysToB = sockets[1].sent.filter((m) => m.t === 'driverInputRelay');
    const relaysToD = sockets[3].sent.filter((m) => m.t === 'driverInputRelay');
    expect(relaysToB).toHaveLength(1);
    expect(relaysToB[0].tankId).toBe(0);
    expect((relaysToB[0].driver as { dashPressed: boolean }).dashPressed).toBe(true);
    expect(relaysToD).toHaveLength(0);

    manager.handle(sockets[2], {
      t: 'input',
      seq: 1,
      tankId: 1,
      driver: { throttle: -1, steer: 0, dashPressed: false, jumpPressed: false },
    });
    expect(sockets[3].sent.filter((m) => m.t === 'driverInputRelay')).toHaveLength(1);
    expect(sockets[1].sent.filter((m) => m.t === 'driverInputRelay')).toHaveLength(1);
    expect(match.runtime.fleetSystem.getTank(0)!.getDriverInput().throttle).toBe(1);
    expect(match.runtime.fleetSystem.getTank(1)!.getDriverInput().throttle).toBe(-1);
  });

  it('mixed split + solo composition routes each station correctly', () => {
    const mixed: PlayerAssignment[] = [
      { playerId: 'driver', tankId: 0, station: 'driver' },
      { playerId: 'gunner', tankId: 0, station: 'gunner' },
      { playerId: 'solo', tankId: 1, station: 'solo' },
    ];
    const m = new Match('m06-mixed', 'none', pack, world, 'mode.mainStage', mixed);
    expect(m.state.fleet.tanks.map((t) => t.controlMode)).toEqual(['split', 'solo']);
    m.setDriverInput({ throttle: 0.5, steer: 0, dashPressed: false, jumpPressed: false }, 1, { playerId: 'driver' }, 0);
    m.setGunnerInput({ aimYaw: 0.9, aimPitch: 0.15, primary: false, secondary: false }, 1, { playerId: 'gunner' }, 0);
    m.setDriverInput({ throttle: -0.7, steer: 0, dashPressed: false, jumpPressed: false }, 1, { playerId: 'solo' }, 1);
    m.setGunnerInput({ aimYaw: -0.4, aimPitch: 0.1, primary: true, secondary: false }, 1, { playerId: 'solo' }, 1);
    expect(m.runtime.fleetSystem.getTank(0)!.getDriverInput().throttle).toBe(0.5);
    expect(m.runtime.fleetSystem.getTank(0)!.getGunnerInput().aimYaw).toBe(0.9);
    expect(m.runtime.fleetSystem.getTank(1)!.getDriverInput().throttle).toBe(-0.7);
    expect(m.runtime.fleetSystem.getTank(1)!.getGunnerInput().primary).toBe(true);
  });
});
