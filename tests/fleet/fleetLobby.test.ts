import { describe, expect, it, vi } from 'vitest';
import {
  emptyFleetLobby,
  fleetLobbyAssignments,
  presetTanks,
  validateFleetLobby,
  type FleetLobbyView,
} from '../../src/shared/fleet/lobby';
import { computeStartEligibility } from '../../src/shared/lobby/lobbyEligibility';
import type { LobbyPlayerInternal } from '../../src/shared/lobby/lobbyTypes';
import type { SocketLike } from '../../src/server/room';

function player(over: Partial<LobbyPlayerInternal>): LobbyPlayerInternal {
  return {
    playerId: 'p1',
    sessionId: 's1',
    displayName: 'TurboToad07',
    connected: true,
    reconnectDeadlineWallMs: null,
    seat: 'driver',
    tankId: 0,
    station: 'driver',
    ready: true,
    joinedSequence: 1,
    ...over,
  };
}

describe('fleet lobby model (M05)', () => {
  it('builds all six preset layouts', () => {
    expect(presetTanks('sharedCrew')).toEqual([{ tankId: 0, controlMode: 'split' }]);
    expect(presetTanks('dualAssault')).toEqual([
      { tankId: 0, controlMode: 'solo' },
      { tankId: 1, controlMode: 'solo' },
    ]);
    expect(presetTanks('mixedCrew')).toEqual([
      { tankId: 0, controlMode: 'split' },
      { tankId: 1, controlMode: 'solo' },
    ]);
    expect(presetTanks('twoCrews')).toHaveLength(2);
    expect(presetTanks('twoCrews').every((t) => t.controlMode === 'split')).toBe(true);
    expect(presetTanks('fullSquadron')).toHaveLength(4);
    expect(presetTanks('fullSquadron').every((t) => t.controlMode === 'solo')).toBe(true);
    expect(presetTanks('custom')).toEqual([]);
  });

  it('validates fleet layout invariants', () => {
    const dual = emptyFleetLobby('dualAssault');
    dual.tanks[0].stations[0].playerId = 'a';
    dual.tanks[1].stations[0].playerId = 'b';
    expect(validateFleetLobby(dual, [
      { playerId: 'a', connected: true },
      { playerId: 'b', connected: true },
    ]).valid).toBe(true);
    const duplicate = structuredClone(dual);
    duplicate.tanks[1].stations[0].playerId = 'a';
    const dupCheck = validateFleetLobby(duplicate, [
      { playerId: 'a', connected: true },
      { playerId: 'b', connected: true },
    ]);
    expect(dupCheck.valid).toBe(false);
    expect(dupCheck.errors.join(' ')).toContain('assigned more than once');
    const unassigned = validateFleetLobby(dual, [
      { playerId: 'a', connected: true },
      { playerId: 'b', connected: true },
      { playerId: 'c', connected: true },
    ]);
    expect(unassigned.valid).toBe(false);
    expect(unassigned.errors.join(' ')).toContain('no station');
    const disconnected = structuredClone(dual);
    const discCheck = validateFleetLobby(disconnected, [
      { playerId: 'a', connected: true },
      { playerId: 'b', connected: false },
    ]);
    expect(discCheck.valid).toBe(false);
    expect(discCheck.errors.join(' ')).toContain('disconnected');
  });

  it('extracts stable assignments from the layout', () => {
    const layout = emptyFleetLobby('mixedCrew');
    layout.tanks[0].stations[0].playerId = 'driver';
    layout.tanks[0].stations[1].playerId = 'gunner';
    layout.tanks[1].stations[0].playerId = 'solo';
    expect(fleetLobbyAssignments(layout)).toEqual([
      { playerId: 'driver', tankId: 0, station: 'driver' },
      { playerId: 'gunner', tankId: 0, station: 'gunner' },
      { playerId: 'solo', tankId: 1, station: 'solo' },
    ]);
  });

  it('computes fleet start eligibility from layout occupancy', () => {
    const fleet = emptyFleetLobby('dualAssault');
    fleet.tanks[0].stations[0].playerId = 'a';
    fleet.tanks[1].stations[0].playerId = 'b';
    const players = [
      player({ playerId: 'a', seat: 'driver', tankId: 0, station: 'solo' }),
      player({ playerId: 'b', seat: 'gunner', tankId: 1, station: 'solo' }),
    ];
    expect(computeStartEligibility({ players, contentAvailable: true, fleet }).reason).toBe('eligible');
    const notReady = players.map((p) => ({ ...p, ready: false }));
    expect(computeStartEligibility({ players: notReady, contentAvailable: true, fleet }).reason).toBe('player_not_ready');
    const onlyOne = [players[0]];
    expect(computeStartEligibility({ players: onlyOne, contentAvailable: true, fleet }).reason).toBe('fleet_not_full');
  });
});

describe('fleet lobby room integration (M05)', () => {
  it('host presets, station claims, and four-player joins drive start assignments', async () => {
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
    expect(room.players.length).toBe(2);
    expect(room.fleetLobby.tanks).toHaveLength(1);

    // Host switches to FULL SQUADRON before the remaining players join.
    manager.handle(host, {
      t: 'lobbySetFleetPreset',
      preset: 'fullSquadron',
      lobbyRevision: room.lobbyRevision,
    });
    expect(room.fleetLobby.tanks).toHaveLength(4);
    expect(room.fleetLobby.tanks.every((t) => t.controlMode === 'solo')).toBe(true);
    expect(room.players.every((p) => p.tankId === null)).toBe(true);

    // Host and first guest claim the first two solo stations, then the
    // remaining players join into the open slots.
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
    expect(room.players.length).toBe(4);
    expect(room.players.every((p) => p.station === 'solo' && p.tankId !== null)).toBe(true);
    expect(room.fleetLobby.tanks.every((t) => t.stations[0].playerId !== null)).toBe(true);

    // Ready all four; countdown starts and the match builds four tanks.
    for (const socket of sockets) {
      manager.handle(socket, { t: 'lobbyReadySet', ready: true, lobbyRevision: room.lobbyRevision });
    }
    for (let i = 0; i < 150; i++) {
      now += 1000 / 30;
      manager.tick(1 / 30);
    }
    expect(room.match?.state.fleet.tanks).toHaveLength(4);
    expect(room.match?.getAssignments()).toHaveLength(4);
    expect(room.match?.getAssignments().every((a) => a.station === 'solo')).toBe(true);
    expect(room.match?.state.fleet.players).toHaveLength(4);
  });

  it('non-host preset changes are rejected', async () => {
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
    const host = new FakeSocket();
    manager.handle(host, { t: 'create' });
    const code = host.last('created')!.code as string;
    const guest = new FakeSocket();
    manager.handle(guest, { t: 'join', code });
    const room = manager.rooms.get(code)!;
    const revision = room.lobbyRevision;
    manager.handle(guest, { t: 'lobbySetFleetPreset', preset: 'dualAssault', lobbyRevision: revision });
    expect(guest.last('error')?.code).toBe('host_only');
    expect(room.fleetLobby.preset).toBe('sharedCrew');
  });

  it('vacating a station opens it and invalidates readiness', async () => {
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
    const host = new FakeSocket();
    manager.handle(host, { t: 'create' });
    const code = host.last('created')!.code as string;
    const guest = new FakeSocket();
    manager.handle(guest, { t: 'join', code });
    const room = manager.rooms.get(code)!;
    const hostPlayer = room.players.find((p) => p.sessionId === host.last('created')!.sessionId)!;
    expect(hostPlayer.station).toBe('driver');
    manager.handle(host, { t: 'lobbyVacateStation', lobbyRevision: room.lobbyRevision });
    expect(hostPlayer.tankId).toBeNull();
    expect(hostPlayer.station).toBeNull();
    expect(room.fleetLobby.tanks[0].stations[0].playerId).toBeNull();
    expect(hostPlayer.ready).toBe(false);
    expect(room.fleetLobby.tanks[0].stations[1].playerId).not.toBeNull();
  });
});

export type { FleetLobbyView };
