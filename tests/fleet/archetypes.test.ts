import { describe, expect, it, vi } from 'vitest';
import { loadContentPackFromFilesystem } from '../../src/shared/content/contentLoader';
import { Match } from '../../src/shared/sim/match';
import { createStaticArenaWorld } from '../../src/shared/sim/arenaWorld';
import {
  archetypeById,
  validateArchetypeRegistry,
  VEHICLE_ARCHETYPES,
} from '../../src/shared/fleet/archetypes';
import type { PlayerAssignment } from '../../src/shared/fleet/ownership';
import type { SocketLike } from '../../src/server/room';

const pack = loadContentPackFromFilesystem('content');
const world = createStaticArenaWorld();

describe('tank archetypes (M10)', () => {
  it('C9: tank rules expose the archetype-bound tank/loadout definition ids', () => {
    const assignments: PlayerAssignment[] = [
      { playerId: 'p1', tankId: 0, station: 'solo' },
    ];
    const m = new Match(
      'c9-archetype-bind',
      'none',
      pack,
      world,
      'mode.mainStage',
      assignments,
      new Map([[0, 'archetype.vanguard']]),
    );
    const rules = m.runtime.fleetSystem.getTank(0)!.rules;
    expect(rules.tankDefinitionId).toBe('tank.default');
    expect(rules.loadoutDefinitionId).toBe('loadout.default');
    expect(rules.archetypeId).toBe('archetype.vanguard');
  });

  it('registry is valid against resolved content and offers sidegrades', () => {
    const errors = validateArchetypeRegistry(
      (id) => {
        try {
          pack.getTank(id);
          return true;
        } catch {
          return false;
        }
      },
      (id) => {
        try {
          pack.getLoadout(id);
          return true;
        } catch {
          return false;
        }
      },
    );
    expect(errors).toEqual([]);
    expect(VEHICLE_ARCHETYPES).toHaveLength(4);
    const byId = new Map(VEHICLE_ARCHETYPES.map((a) => [a.id, a]));
    const striker = byId.get('archetype.striker')!;
    const scout = byId.get('archetype.scout')!;
    const vanguard = byId.get('archetype.vanguard')!;
    const siege = byId.get('archetype.siege')!;
    expect(scout.comparisonStats.mobility).toBeGreaterThan(striker.comparisonStats.mobility);
    expect(vanguard.comparisonStats.integrity).toBeGreaterThan(scout.comparisonStats.integrity);
    expect(siege.comparisonStats.firepower).toBeGreaterThan(striker.comparisonStats.firepower);
    // Sidegrade, not a power ladder: equal power ratings.
    expect(new Set(VEHICLE_ARCHETYPES.map((a) => a.powerRating)).size).toBe(1);
    expect(archetypeById('archetype.missing')).toBeNull();
  });

  it('applies per-tank archetype modifiers at construction', () => {
    const assignments: PlayerAssignment[] = [
      { playerId: 'scout', tankId: 0, station: 'solo' },
      { playerId: 'vanguard', tankId: 1, station: 'solo' },
    ];
    const archetypeIds = new Map<number, string>([
      [0, 'archetype.scout'],
      [1, 'archetype.vanguard'],
    ]);
    const m = new Match('m10-archetypes', 'none', pack, world, 'mode.mainStage', assignments, archetypeIds);
    expect(m.state.fleet.tanks[0].archetypeId).toBe('archetype.scout');
    expect(m.state.fleet.tanks[1].archetypeId).toBe('archetype.vanguard');
    const scout = m.runtime.fleetSystem.getTank(0)!;
    const vanguard = m.runtime.fleetSystem.getTank(1)!;
    const scoutSpeed = scout.rules.resolve('tank.forwardSpeed');
    const vanguardSpeed = vanguard.rules.resolve('tank.forwardSpeed');
    expect(scoutSpeed).toBeGreaterThan(vanguardSpeed);
    const scoutIntegrity = scout.rules.resolve('tank.maxIntegrity');
    const vanguardIntegrity = vanguard.rules.resolve('tank.maxIntegrity');
    expect(vanguardIntegrity).toBeGreaterThan(scoutIntegrity);
    // The shared resolver is untouched: per-tank factors are a resolution
    // layer, never global modifiers (no cross-tank contamination).
    expect(m.rules.resolver.modifierSources().some((s) => s.includes('archetype:'))).toBe(false);
  });

  it('room validates archetype selection ownership and builds the match from it', async () => {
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
    // Host (Driver) selects SCOUT for the shared split tank.
    manager.handle(host, {
      t: 'lobbySetArchetype',
      tankId: 0,
      archetypeId: 'archetype.scout',
      lobbyRevision: room.lobbyRevision,
    });
    expect(room.fleetLobby.tanks[0].archetypeId).toBe('archetype.scout');
    expect(room.players.every((p) => p.ready === false)).toBe(true);
    // Gunner cannot override.
    manager.handle(guest, {
      t: 'lobbySetArchetype',
      tankId: 0,
      archetypeId: 'archetype.siege',
      lobbyRevision: room.lobbyRevision,
    });
    expect(guest.last('error')?.code).toBe('archetype_forbidden');
    expect(room.fleetLobby.tanks[0].archetypeId).toBe('archetype.scout');
    // Invalid archetype rejected.
    manager.handle(host, {
      t: 'lobbySetArchetype',
      tankId: 0,
      archetypeId: 'archetype.nope',
      lobbyRevision: room.lobbyRevision,
    });
    expect(host.last('error')?.code).toBe('invalid_archetype');
    // Ready and start: the match uses the selected archetype.
    manager.handle(host, { t: 'lobbyReadySet', ready: true, lobbyRevision: room.lobbyRevision });
    manager.handle(guest, { t: 'lobbyReadySet', ready: true, lobbyRevision: room.lobbyRevision });
    let now = 1000000;
    for (let i = 0; i < 150; i++) {
      now += 1000 / 30;
      manager.tick(1 / 30);
    }
    expect(room.match?.state.fleet.tanks[0].archetypeId).toBe('archetype.scout');
  });
});
