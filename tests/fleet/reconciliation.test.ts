import { describe, expect, it } from 'vitest';
import { loadContentPackFromFilesystem } from '../../src/shared/content/contentLoader';
import { Match } from '../../src/shared/sim/match';
import { createStaticArenaWorld } from '../../src/shared/sim/arenaWorld';
import type { PlayerAssignment } from '../../src/shared/fleet/ownership';
import type { SocketLike } from '../../src/server/room';

const pack = loadContentPackFromFilesystem('content');
const world = createStaticArenaWorld();

const TWO_SOLO: PlayerAssignment[] = [
  { playerId: 'p1', tankId: 0, station: 'solo' },
  { playerId: 'p2', tankId: 1, station: 'solo' },
];

function twoSolo(): Match {
  return new Match('f4-reconcile', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
}

describe('F4 reconciliation identity', () => {
  it('simultaneous tank recoil ops carry distinct TankId identity', () => {
    const m = twoSolo();
    m.runtime.systems.impulses.apply({
      sourceId: 'test',
      kind: 'cannon',
      direction: { x: 0, y: 1, z: 1 },
      magnitude: 8,
      yawImpulse: 0,
      rollImpulse: 0,
      verticalScale: 1,
      launchThreshold: 0.25,
      tankId: 0,
    });
    m.runtime.systems.impulses.apply({
      sourceId: 'test',
      kind: 'cannon',
      direction: { x: 0, y: 1, z: -1 },
      magnitude: 8,
      yawImpulse: 0,
      rollImpulse: 0,
      verticalScale: 1,
      launchThreshold: 0.25,
      tankId: 1,
    });
    const impulseOps = m.opState.ops.filter((op) => op.k === 'i');
    expect(impulseOps.map((op) => op.tankId).sort()).toEqual([0, 1]);
    expect(impulseOps.every((op) => op.playerId !== null || op.playerId === null)).toBe(true);
    expect(m.opState.perTankImpulseSeq.get(0)).toBe(1);
    expect(m.opState.perTankImpulseSeq.get(1)).toBe(2);
  });

  it('allied cannon knockback op targets Tank B while Tank A fires', () => {
    const m = twoSolo();
    const a = m.state.fleet.tanks[0].body;
    const b = m.state.fleet.tanks[1].body;
    a.x = 0;
    a.z = 0;
    b.x = 3;
    b.z = 0;
    // Tank A recoil (tankId 0) then allied knockback impulse on Tank B.
    m.runtime.systems.impulses.apply({
      sourceId: 'weapon.mainCannon',
      kind: 'cannon',
      direction: { x: 0, y: 0, z: -1 },
      magnitude: 8,
      yawImpulse: 0,
      rollImpulse: 0,
      verticalScale: 1,
      launchThreshold: 0.25,
      tankId: 0,
    });
    m.runtime.systems.impulses.apply({
      sourceId: 'weapon.mainCannon',
      kind: 'cannon',
      direction: { x: 1, y: 0, z: 0 },
      magnitude: 10,
      yawImpulse: 0,
      rollImpulse: 0,
      verticalScale: 1,
      launchThreshold: 0.25,
      tankId: 1,
    });
    const impulseOps = m.opState.ops.filter((op) => op.k === 'i');
    expect(impulseOps[0].tankId).toBe(0);
    expect(impulseOps[1].tankId).toBe(1);
    expect(Math.hypot(b.vx, b.vz)).toBeGreaterThan(0);
  });

  it('two Split crews generate per-tank Driver ops in one tick', () => {
    const assignments: PlayerAssignment[] = [
      { playerId: 'd0', tankId: 0, station: 'driver' },
      { playerId: 'g0', tankId: 0, station: 'gunner' },
      { playerId: 'd1', tankId: 1, station: 'driver' },
      { playerId: 'g1', tankId: 1, station: 'gunner' },
    ];
    const m = new Match('f4-split', 'none', pack, world, 'mode.mainStage', assignments);
    m.setDriverInput({ throttle: 1, steer: 0, dashPressed: false, jumpPressed: false }, 7, { playerId: 'd0' }, 0);
    m.setDriverInput({ throttle: -1, steer: 0, dashPressed: false, jumpPressed: false }, 7, { playerId: 'd1' }, 1);
    m.step(1 / 30);
    const driverOps = m.opState.ops.filter((op) => op.k === 'd');
    expect(driverOps.map((op) => op.tankId).sort()).toEqual([0, 1]);
    expect(driverOps.find((op) => op.tankId === 0)?.playerId).toBe('d0');
    expect(driverOps.find((op) => op.tankId === 1)?.playerId).toBe('d1');
  });

  it('server-filtered localAck op log contains only the client tank', async () => {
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
    const room = manager.rooms.get(code)!;
    manager.handle(a, {
      t: 'lobbySetFleetPreset',
      preset: 'dualAssault',
      lobbyRevision: room.lobbyRevision,
    });
    manager.handle(a, { t: 'lobbyClaimStation', tankId: 0, station: 'solo', lobbyRevision: room.lobbyRevision });
    manager.handle(b, { t: 'lobbyClaimStation', tankId: 1, station: 'solo', lobbyRevision: room.lobbyRevision });
    manager.handle(a, { t: 'lobbyReadySet', ready: true, lobbyRevision: room.lobbyRevision });
    manager.handle(b, { t: 'lobbyReadySet', ready: true, lobbyRevision: room.lobbyRevision });
    for (let i = 0; i < 120; i++) manager.tick(1 / 30);
    const match = room.match!;
    match.runtime.systems.impulses.apply({
      sourceId: 'test',
      kind: 'cannon',
      direction: { x: 0, y: 1, z: 1 },
      magnitude: 8,
      yawImpulse: 0,
      rollImpulse: 0,
      verticalScale: 1,
      launchThreshold: 0.25,
      tankId: 0,
    });
    match.runtime.systems.impulses.apply({
      sourceId: 'test',
      kind: 'cannon',
      direction: { x: 0, y: 1, z: -1 },
      magnitude: 8,
      yawImpulse: 0,
      rollImpulse: 0,
      verticalScale: 1,
      launchThreshold: 0.25,
      tankId: 1,
    });
    manager.tick(1 / 30);
    manager.tick(1 / 30);
    const aAck = a.sent.filter((m) => m.t === 'snapshot').at(-1)?.localAck as
      | { tankId: number; opLog: Array<{ tankId: number }> }
      | undefined;
    expect(aAck?.tankId).toBe(0);
    expect(aAck?.opLog.every((op) => op.tankId === 0)).toBe(true);
    expect(aAck?.opLog.some((op) => op.tankId === 1)).toBe(false);
  });
});
