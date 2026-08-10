import { describe, expect, it, vi } from 'vitest';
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

describe('two online solo tanks vertical slice (M04)', () => {
  it('creates two authoritative solo tank entities with distinct spawns', () => {
    const m = new Match('m04-two', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const fleet = m.state.fleet;
    expect(fleet.tanks).toHaveLength(2);
    expect(fleet.tanks.map((t) => t.controlMode)).toEqual(['solo', 'solo']);
    expect(fleet.tanks[0].id).toBe(0);
    expect(fleet.tanks[1].id).toBe(1);
    expect(m.runtime.fleetSystem.tanks.size).toBe(2);
    expect(fleet.tanks[0].body.tankId).toBe(0);
    expect(fleet.tanks[1].body.tankId).toBe(1);
    const d = Math.hypot(
      fleet.tanks[0].body.x - fleet.tanks[1].body.x,
      fleet.tanks[0].body.z - fleet.tanks[1].body.z,
    );
    expect(d).toBeGreaterThan(1);
    expect(fleet.players).toHaveLength(2);
    expect(fleet.players[0].assignment.station).toBe('solo');
  });

  it('routes solo driver+gunner input by tank id', () => {
    const m = new Match('m04-input', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    m.setDriverInput(
      { throttle: 1, steer: 0, dashPressed: false, jumpPressed: false },
      1,
      { playerId: 'p1' },
      0,
    );
    m.setGunnerInput(
      { aimYaw: 0.2, aimPitch: 0.1, primary: true, secondary: false },
      2,
      { playerId: 'p1' },
      0,
    );
    m.setDriverInput(
      { throttle: -1, steer: 0.5, dashPressed: false, jumpPressed: false },
      1,
      { playerId: 'p2' },
      1,
    );
    m.setGunnerInput(
      { aimYaw: -1.2, aimPitch: 0.2, primary: false, secondary: false },
      2,
      { playerId: 'p2' },
      1,
    );
    const tank0 = m.runtime.fleetSystem.getTank(0)!;
    const tank1 = m.runtime.fleetSystem.getTank(1)!;
    expect(tank0.getDriverInput().throttle).toBe(1);
    expect(tank0.getGunnerInput().primary).toBe(true);
    expect(tank1.getDriverInput().throttle).toBe(-1);
    expect(tank1.getDriverInput().steer).toBe(0.5);
    expect(tank1.getGunnerInput().aimYaw).toBe(-1.2);
    expect(m.runtime.ownershipFor(0).driverPlayerId).toBe('p1');
    expect(m.runtime.ownershipFor(1).driverPlayerId).toBe('p2');
  });

  it('assigns enemies to their nearest target tank with hysteresis', () => {
    const m = new Match('m04-target', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const t1 = m.state.fleet.tanks[1].body;
    const def = m.runtime.rules.enemies.get('enemy.scrapBugHorde')!;
    m.runtime.systems.enemies.spawnEnemyDef(def, t1.x + 2, t1.z + 2);
    const enemy = m.state.enemies[m.state.enemies.length - 1];
    expect(enemy.targetTankId).toBe(1);
    m.step(1 / 30);
    expect(m.state.enemies[0].targetTankId).toBe(1);
  });

  it('separates allied tanks without damage', () => {
    const m = new Match('m04-collide', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const a = m.state.fleet.tanks[0].body;
    const b = m.state.fleet.tanks[1].body;
    a.x = 0;
    a.z = 0;
    b.x = 0.5;
    b.z = 0;
    const aIntegrity = a.integrity;
    const bIntegrity = b.integrity;
    m.step(1 / 30);
    expect(a.integrity).toBe(aIntegrity);
    expect(b.integrity).toBe(bIntegrity);
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    expect(d).toBeGreaterThan(0.8);
  });

  it('ends the match only when every tank is destroyed', () => {
    const m = new Match('m04-defeat', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const a = m.state.fleet.tanks[0].body;
    const b = m.state.fleet.tanks[1].body;
    a.integrity = 0;
    a.deadT = 0.2;
    b.integrity = 0;
    b.deadT = 0.2;
    for (let i = 0; i < 10; i++) m.step(1 / 30);
    expect(m.state.phase).toBe('results');
    expect(m.state.matchFlow).toBe('gameOver');
  });

  it('does not end the match while an allied tank survives', () => {
    const m = new Match('m04-survivor', 'none', pack, world, 'mode.mainStage', TWO_SOLO);
    const a = m.state.fleet.tanks[0].body;
    a.integrity = 0;
    a.deadT = 0.2;
    for (let i = 0; i < 10; i++) m.step(1 / 30);
    expect(m.state.phase).toBe('running');
  });

  it('room dev preset assigns two solo tanks and routes per-tank input', async () => {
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
    let now = 1000000;
    const manager = new RoomManager({ now: () => now });
    const a = new FakeSocket();
    const b = new FakeSocket();
    manager.handle(a, { t: 'create' });
    const code = a.last('created')!.code as string;
    manager.handle(b, { t: 'join', code });
    manager.handle(a, { t: 'ready', ready: true });
    manager.handle(b, { t: 'ready', ready: true });
    for (let i = 0; i < 150; i++) {
      now += 1000 / 30;
      manager.tick(1 / 30);
    }
    const room = manager.rooms.get(code)!;
    const match = room.match!;
    expect(match.state.fleet.tanks).toHaveLength(2);
    const clientA = manager.getClient(a);
    const clientB = manager.getClient(b);
    expect(clientA?.tankId).toBe(0);
    expect(clientB?.tankId).toBe(1);
    expect(clientA?.station).toBe('solo');
    expect(clientB?.station).toBe('solo');
    manager.handle(a, {
      t: 'input',
      seq: 1,
      tankId: 0,
      driver: { throttle: 1, steer: 0, dashPressed: false, jumpPressed: false },
      gunner: { aimYaw: 0.1, aimPitch: 0.05, primary: false, secondary: false },
    });
    manager.handle(b, {
      t: 'input',
      seq: 1,
      tankId: 1,
      driver: { throttle: -1, steer: 0, dashPressed: false, jumpPressed: false },
      gunner: { aimYaw: -0.1, aimPitch: 0.05, primary: false, secondary: false },
    });
    expect(match.runtime.fleetSystem.getTank(0)!.getDriverInput().throttle).toBe(1);
    expect(match.runtime.fleetSystem.getTank(1)!.getDriverInput().throttle).toBe(-1);
    manager.handle(a, {
      t: 'input',
      seq: 2,
      tankId: 1,
      driver: { throttle: 1, steer: 0, dashPressed: false, jumpPressed: false },
    });
    expect(a.last('error')?.code).toBe('wrong_tank');
    delete process.env.FLEET_DEV_PRESET;
  });
});
