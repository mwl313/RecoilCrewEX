import { describe, expect, it } from 'vitest';
import type { SocketLike } from '../../src/server/room';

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

function stepSeconds(manager: { tick(dt: number): void }, seconds: number): void {
  for (let i = 0; i < Math.round(seconds * 30); i++) manager.tick(1 / 30);
}

describe('F6 connected-player rematch voting', () => {
  it('requires every connected player vote; one client cannot reset the room', async () => {
    const { RoomManager } = await import('../../src/server/room');
    const manager = new RoomManager();
    const sockets: FakeSocket[] = [];
    const join = (): FakeSocket => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    };
    const a = join();
    manager.handle(a, { t: 'create' });
    const code = a.last('created')!.code as string;
    const b = join();
    manager.handle(b, { t: 'join', code });
    const room = manager.rooms.get(code)!;
    manager.handle(a, { t: 'lobbySetFleetPreset', preset: 'dualAssault', lobbyRevision: room.lobbyRevision });
    manager.handle(a, { t: 'lobbyClaimStation', tankId: 0, station: 'solo', lobbyRevision: room.lobbyRevision });
    manager.handle(b, { t: 'lobbyClaimStation', tankId: 1, station: 'solo', lobbyRevision: room.lobbyRevision });
    for (const socket of sockets) {
      manager.handle(socket, { t: 'lobbyReadySet', ready: true, lobbyRevision: room.lobbyRevision });
    }
    stepSeconds(manager, 3.5);
    expect(room.phase).toBe('running');
    // Force results.
    room.match!.state.phase = 'results';
    room.phase = 'results';
    manager.handle(a, { t: 'rematch', modifier: 'none' });
    expect(room.phase).toBe('results');
    manager.handle(b, { t: 'rematch', modifier: 'none' });
    expect(room.phase).toBe('lobby');
  });

  it('recalculates the required set when a voter disconnects', async () => {
    const { RoomManager } = await import('../../src/server/room');
    const manager = new RoomManager();
    const sockets: FakeSocket[] = [];
    const join = (): FakeSocket => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    };
    const a = join();
    manager.handle(a, { t: 'create' });
    const code = a.last('created')!.code as string;
    const b = join();
    manager.handle(b, { t: 'join', code });
    const room = manager.rooms.get(code)!;
    manager.handle(a, { t: 'lobbySetFleetPreset', preset: 'dualAssault', lobbyRevision: room.lobbyRevision });
    manager.handle(a, { t: 'lobbyClaimStation', tankId: 0, station: 'solo', lobbyRevision: room.lobbyRevision });
    manager.handle(b, { t: 'lobbyClaimStation', tankId: 1, station: 'solo', lobbyRevision: room.lobbyRevision });
    for (const socket of sockets) {
      manager.handle(socket, { t: 'lobbyReadySet', ready: true, lobbyRevision: room.lobbyRevision });
    }
    stepSeconds(manager, 3.5);
    room.match!.state.phase = 'results';
    room.phase = 'results';
    // B votes then disconnects; A's single vote completes the reduced set.
    manager.handle(b, { t: 'rematch', modifier: 'none' });
    manager.disconnect(manager.getClient(b)!);
    manager.handle(a, { t: 'rematch', modifier: 'none' });
    expect(room.phase).toBe('lobby');
  });
});
