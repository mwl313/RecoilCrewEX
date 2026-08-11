import { GAME } from '../shared/config';
import type { ArenaMetadata, ArenaSessionResult } from '../shared/mapgen/arenaSession';
import { selectArenaSessionFromPack } from '../shared/mapgen/arenaSession';
import { Match } from '../shared/sim/match';
import type { ArenaWorld } from '../shared/sim/arenaWorld';
import type { ContentPack } from '../shared/content/contentPack';
import type { DriverInput, GunnerInput, MatchResults, ModifierId, Role } from '../shared/types';
import type { PlayerAssignment, PlayerId, TankId, TankStation } from '../shared/fleet/ownership';
import { FLEET_DEFAULT_TANK_ID, roleToStation } from '../shared/fleet/ownership';
import { identityColorForTank } from '../shared/fleet/tankIdentity';
import type { FleetLobbyView } from '../shared/fleet/lobby';
import {
  emptyFleetLobby,
  fleetLobbyAssignments,
  isFleetPreset,
  isFleetStation,
  stationsForMode,
  validateFleetLobby,
  type FleetPresetId,
} from '../shared/fleet/lobby';
import { archetypeById, defaultArchetypeId } from '../shared/fleet/archetypes';
import { SNAPSHOT_INTERVAL, NET_TUNING } from '../shared/net/tuning';
import { HordeReplicationTracker } from '../shared/net/horde/hordeReplication';
import type { HordeWaveState } from '../shared/net/horde/hordeProtocol';
import {
  checkProtocolCompatibility,
  PROTOCOL_VERSION,
  type GunnerActionType,
} from '../shared/net/protocol';
import type { TankImpulseWire } from '../shared/effects/tankImpulseSystem';
import { opLogTail } from '../shared/sim/opLog';
import { ENEMY_DEFINITION_ORDER_HASH } from '../generated/enemyDefinitionIndex.generated';
import type {
  ClientLobbyState,
  CrewSeat,
  LobbyChatMessage,
  LobbyPlayerInternal,
  LobbyRoleSwapView,
} from '../shared/lobby/lobbyTypes';
import type { ProgressionSelectionState } from '../shared/progression/progressionTypes';
import { LOBBY_CHAT_BURST, LOBBY_CHAT_MAX_MESSAGES, LOBBY_CHAT_REFILL_SECONDS, LOBBY_COUNTDOWN_SECONDS, LOBBY_MAX_PLAYERS } from '../shared/lobby/lobbyTypes';
import { computeStartEligibility } from '../shared/lobby/lobbyEligibility';
import { isCrewSeat, seatConflict, validateChatText } from '../shared/lobby/lobbyValidation';
import { validateNickname } from '../shared/lobby/nicknameValidation';
import { generateDefaultNickname } from '../shared/lobby/nicknamePool';
import { stageViewForMatch } from '../shared/monsters/monsterStageView';
import { VERTICAL_AIM_MAX_PITCH, VERTICAL_AIM_MIN_PITCH } from '../shared/vehicle/tankRigTypes';
import { resolveSelectedMonsterRun } from '../shared/monsters/monsterPreload';

export interface SocketLike {
  send(msg: unknown): void;
  /** Pre-serialized broadcast (identical payload for both sockets). */
  sendText?(text: string): void;
  close(code?: number, reason?: string): void;
}

export interface ServerToClient {
  send(socket: SocketLike, msg: Record<string, unknown>): void;
}

export interface Client {
  id: string;
  sessionId: string;
  /** Stable player identity (authoritative; created/joined payloads). */
  playerId: PlayerId;
  /** Stable tank identity assigned to this player (0 while one tank). */
  tankId: TankId;
  /** Station derived from the authoritative assignment (M04+). */
  station: TankStation | null;
  role: Role | null;
  room: Room | null;
  socket: SocketLike | null;
  lastMsgAt: number;
  lastInputAt: number;
  inputSeq: number;
  actionSeq: number;
  disconnectedAt: number | null;
  graceLeft: number;
}

export type RoomPhase = 'lobby' | 'loading' | 'countdown' | 'running' | 'results';

/** Content pack metadata broadcast to clients (Phase 1, additive). */
export interface ContentMetadata {
  packId: string;
  version: string;
  hash: string;
  modeId: string;
}

export interface Room {
  code: string;
  driver: Client | null;
  gunner: Client | null;
  /** Lobby V2 generic crew state (authoritative; driver/gunner mirror seats). */
  players: LobbyPlayerInternal[];
  hostPlayerId: string;
  lobbyRevision: number;
  roleSwap: LobbyRoleSwapView | null;
  roleSwapSequence: number;
  lobbyPhase: 'lobby' | 'countdown';
  /** Production preload gate: elapsed seconds waiting for assetReady. */
  loadingT: number;
  /** Match id reserved before the countdown so run selection is stable. */
  pendingMatchId: string | null;
  /** Fleet M05: per-player asset readiness. */
  assetReady: Map<string, boolean>;
  /** Fleet M05: authoritative fleet lobby layout (host-owned). */
  fleetLobby: FleetLobbyView;
  countdownEndsAtWallMs: number | null;
  chat: LobbyChatMessage[];
  chatSequence: number;
  chatTokens: Map<string, LobbyChatTokens>;
  phase: RoomPhase;
  match: Match | null;
  content: ContentMetadata | null;
  ready: { driver: boolean; gunner: boolean };
  rematch: { driver: ModifierId | null; gunner: ModifierId | null };
  rematchModifier: ModifierId;
  /** F6: connected-player rematch votes (all connected required). */
  rematchVotes: Set<PlayerId>;
  /** Deterministic map seed index: 0 = first round, +1 per rematch. */
  matchIndex: number;
  /** Match-scoped generated arena (Phase 3). */
  arenaSession: ArenaSessionResult | null;
  countdownT: number;
  snapshotT: number;
  snapshotSeq: number;
  simTick: number;
  lastMovementRulesRevision: number;
  lastCountdownShown: number;
  /** Per-tank relay edge normalization (M06). */
  lastDriverRelayEdges: Map<TankId, { dash: boolean; jump: boolean }>;
  hordeReplication: HordeReplicationTracker | null;
  /** Per-client horde trackers (fleet two-solo dev preset, M04). */
  perClientHorde: Map<PlayerId, HordeReplicationTracker> | null;
  createdAt: number;
}

interface LobbyChatTokens {
  tokens: number;
  lastRefillWallMs: number;
}

export interface ManagerEvents {
  onSend?(socket: SocketLike, msg: Record<string, unknown>): void;
}

export interface LoopMetrics {
  tickDurationMs: number;
  droppedTimeMs: number;
  driftMs: number;
  outboundBuffered: number;
}

const CODE_ALPHABET = GAME.roomCodeAlphabet;
/** Production preload gate: proceed after this many seconds regardless. */
const ASSET_READY_TIMEOUT_SECONDS = 15;
/**
 * Test-only server damage hook, enabled exclusively on qualification
 * servers (ALLOW_TEST_DAMAGE=1). Never enabled in production deployments;
 * it exists so the automated two-client e2e can complete a full run.
 */
const TEST_DAMAGE_ENABLED = process.env.ALLOW_TEST_DAMAGE === '1';
/** M04 development preset: two online Solo tanks (no lobby UI yet). */
const FLEET_DEV_PRESET = process.env.FLEET_DEV_PRESET ?? '';

/**
 * F7 qualification presets (test servers only, like `two-solo`): layouts
 * that the public lobby presets do not cover (1 Solo, 3 Solo, Split+Solo,
 * Split+2 Solo). Each mode list is authoritative server-side; clients never
 * influence the layout.
 */
const DEV_FLEET_PRESETS: Record<string, Array<'solo' | 'split'>> = {
  'one-solo': ['solo'],
  'two-solo': ['solo', 'solo'],
  'three-solo': ['solo', 'solo', 'solo'],
  'split-solo': ['split', 'solo'],
  'split-two-solo': ['split', 'solo', 'solo'],
};

function devFleetAssignments(
  preset: string,
  players: ReadonlyArray<{ playerId: PlayerId }>,
): PlayerAssignment[] | null {
  const modes = DEV_FLEET_PRESETS[preset];
  if (!modes) return null;
  const slots: Array<{ tankId: TankId; station: TankStation }> = [];
  modes.forEach((mode, tankId) => {
    for (const station of stationsForMode(mode)) slots.push({ tankId, station });
  });
  if (slots.length !== players.length) return null;
  return players.map((p, index) => ({
    playerId: p.playerId,
    tankId: slots[index].tankId,
    station: slots[index].station,
  }));
}

/** F7: lobby layout for the dev qualification presets (test servers only). */
function devFleetLobby(preset: string): FleetLobbyView | null {
  // Presets with at most two stations keep the classic sharedCrew lobby
  // (join capacity and readiness are compatible); startMatch still applies
  // the authoritative dev assignment. Larger layouts need real station
  // slots so every client can join and ready.
  const needsLobbyLayout =
    preset === 'one-solo' ||
    preset === 'three-solo' ||
    preset === 'split-solo' ||
    preset === 'split-two-solo';
  if (!needsLobbyLayout) return null;
  const modes = DEV_FLEET_PRESETS[preset];
  if (!modes) return null;
  return {
    revision: 0,
    preset: 'custom',
    tanks: modes.map((mode, tankId) => ({
      tankId,
      identityColorId: identityColorForTank(tankId).id,
      controlMode: mode,
      archetypeId: 'tank.default',
      stations: stationsForMode(mode).map((station) => ({ station, playerId: null })),
    })),
  };
}

function randomCode(): string {
  let out = '';
  for (let i = 0; i < GAME.roomCodeLength; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

function randomId(): string {
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
}

function waveStateFor(match: Match): HordeWaveState | null {
  const horde = match.runtime.systems.horde;
  if (!horde || horde.currentWaveId === null) return null;
  const runtime = match.runtime.systems.waves.waves.get(horde.currentWaveId);
  if (!runtime) return null;
  const leader = match.state.enemies.find((e) => e.id === runtime.leaderId);
  return {
    waveId: runtime.waveId,
    state: runtime.state,
    leaderId: runtime.leaderId,
    leaderHp: leader?.hp ?? 0,
    leaderMaxHp: leader?.maxHp ?? 0,
  };
}

function stageViewFor(match: Match) {
  return stageViewForMatch(match.runtime);
}

function connectedProgressionRoles(room: Room): Role[] {
  const roles: Role[] = [];
  if (room.driver?.socket) roles.push('driver');
  if (room.gunner?.socket) roles.push('gunner');
  return roles;
}

function sanitizeDriver(raw: unknown): DriverInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const throttle = typeof r.throttle === 'number' && Number.isFinite(r.throttle) ? Math.max(-1, Math.min(1, r.throttle)) : 0;
  const steer = typeof r.steer === 'number' && Number.isFinite(r.steer) ? Math.max(-1, Math.min(1, r.steer)) : 0;
  return {
    throttle,
    steer,
    // Action edges accept only explicit booleans; anything else is treated
    // as "not pressed" so clients can never manufacture extra edges.
    dashPressed: r.dashPressed === true,
    jumpPressed: r.jumpPressed === true,
  };
}

function sanitizeGunner(raw: unknown): GunnerInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const aimYaw = typeof r.aimYaw === 'number' && Number.isFinite(r.aimYaw) ? r.aimYaw : 0;
  const aimPitch = typeof r.aimPitch === 'number' && Number.isFinite(r.aimPitch)
    ? Math.max(VERTICAL_AIM_MIN_PITCH, Math.min(VERTICAL_AIM_MAX_PITCH, r.aimPitch))
    : 0;
  const gunner: GunnerInput = {
    aimYaw,
    aimPitch,
    primary: !!r.primary,
    secondary: !!r.secondary,
  };
  return gunner;
}

/**
 * Resolve the stable tank id a request targets. A legacy client that omits
 * tankId is mapped to the sender's owned tank; an explicit id must be a
 * non-negative integer and is validated by callers against the assignment.
 */
function resolveRequestTankId(rawTankId: unknown, client: Client): TankId | null {
  // F4: tankId is mandatory in the current protocol; identity-less requests
  // are rejected instead of being mapped to a compatibility tank.
  if (rawTankId === undefined) return null;
  if (typeof rawTankId !== 'number' || !Number.isInteger(rawTankId) || rawTankId < 0) {
    return null;
  }
  return rawTankId;
}

/** First empty station in tank/station order (fleet M05). */
function firstOpenStation(room: Room): { tankId: TankId; station: TankStation } | null {
  for (const tank of room.fleetLobby.tanks) {
    for (const slot of tank.stations) {
      if (slot.playerId === null) return { tankId: tank.tankId, station: slot.station };
    }
  }
  return null;
}

const GUNNER_ACTIONS: readonly GunnerActionType[] = [
  'mgStart',
  'mgStop',
  'secondaryPressed',
  'secondaryReleased',
];

export class RoomManager {
  rooms = new Map<string, Room>();
  clients = new Map<string, Client>();
  private events: ManagerEvents = {};
  private now: () => number;
  private contentMeta: ContentMetadata | null;
  private pack: ContentPack | null;
  private loopMetrics: LoopMetrics = { tickDurationMs: 0, droppedTimeMs: 0, driftMs: 0, outboundBuffered: 0 };

  constructor(opts: {
    events?: ManagerEvents;
    now?: () => number;
    content?: ContentMetadata | null;
    pack?: ContentPack | null;
  } = {}) {
    this.events = opts.events ?? {};
    this.now = opts.now ?? (() => Date.now());
    this.contentMeta = opts.content ?? null;
    this.pack = opts.pack ?? null;
  }

  send(client: Client | null, msg: Record<string, unknown>) {
    if (!client?.socket) return;
    try {
      if (this.events.onSend) {
        this.events.onSend(client.socket, msg);
      } else {
        client.socket.send(msg);
      }
    } catch {
      // Socket failure handled by the transport layer.
    }
  }

  /** Broadcast one pre-serialized payload to both sockets. */
  sendSerialized(room: Room, text: string): void {
    for (const client of this.clients.values()) {
      if (client.room !== room || !client.socket) continue;
      if (!room.players.some((p) => p.sessionId === client.sessionId)) continue;
      try {
        if (client.socket.sendText) client.socket.sendText(text);
        else client.socket.send(JSON.parse(text));
      } catch {
        // transport layer
      }
    }
  }

  setLoopMetrics(metrics: LoopMetrics): void {
    this.loopMetrics = metrics;
  }

  create(socket: SocketLike, displayName?: string): Client {
    if (this.rooms.size >= GAME.maxRooms) {
      this.sendWithSocket(socket, { t: 'error', code: 'limit', message: 'Server is full right now. Try again in a moment.' });
      throw new Error('room limit reached');
    }
    let code = randomCode();
    let guard = 0;
    while (this.rooms.has(code) && guard++ < 50) code = randomCode();
    const playerId = randomId();
    const client: Client = {
      id: randomId(),
      sessionId: randomId(),
      playerId,
      tankId: FLEET_DEFAULT_TANK_ID,
      station: 'driver',
      role: 'driver',
      room: null,
      socket,
      lastMsgAt: this.now(),
      lastInputAt: this.now(),
      inputSeq: 0,
      actionSeq: 0,
      disconnectedAt: null,
      graceLeft: 0,
    };
    const normalizedName = this.normalizeOrGenerate(displayName);
    const room: Room = {
      code,
      driver: client,
      gunner: null,
      players: [
        {
          playerId,
          sessionId: client.sessionId,
          displayName: normalizedName,
          connected: true,
          reconnectDeadlineWallMs: null,
          seat: 'driver',
          tankId: FLEET_DEFAULT_TANK_ID,
          station: 'driver',
          ready: false,
          joinedSequence: 1,
        },
      ],
      hostPlayerId: playerId,
      lobbyRevision: 1,
      roleSwap: null,
      roleSwapSequence: 0,
      lobbyPhase: 'lobby',
      loadingT: 0,
      pendingMatchId: null,
      assetReady: new Map(),
      fleetLobby: devFleetLobby(FLEET_DEV_PRESET) ?? emptyFleetLobby('sharedCrew'),
      countdownEndsAtWallMs: null,
      chat: [],
      chatSequence: 0,
      chatTokens: new Map(),
      phase: 'lobby',
      match: null,
      content: this.contentMeta,
      ready: { driver: false, gunner: false },
      rematch: { driver: null, gunner: null },
      rematchModifier: 'none',
      rematchVotes: new Set(),
      matchIndex: 0,
      arenaSession: null,
      countdownT: 0,
      snapshotT: 0,
      snapshotSeq: 0,
      simTick: 0,
      lastMovementRulesRevision: -1,
      lastCountdownShown: 3,
      lastDriverRelayEdges: new Map(),
      hordeReplication: null,
      perClientHorde: null,
      createdAt: this.now(),
    };
    client.room = room;
    this.rooms.set(code, room);
    this.clients.set(client.id, client);
    const hostSlot = firstOpenStation(room);
    if (hostSlot) {
      const slot = room.fleetLobby.tanks
        .find((t) => t.tankId === hostSlot.tankId)
        ?.stations.find((s) => s.station === hostSlot.station);
      if (slot) slot.playerId = playerId;
    }
    room.assetReady.set(playerId, false);
    const lobby = this.buildLobbyState(room);
    this.send(client, {
      t: 'created',
      code,
      role: 'driver',
      sessionId: client.sessionId,
      playerId,
      displayName: normalizedName,
      seat: 'driver',
      tankId: FLEET_DEFAULT_TANK_ID,
      assignment: {
        playerId,
        tankId: FLEET_DEFAULT_TANK_ID,
        station: 'driver',
      },
      hostPlayerId: playerId,
      phase: 'lobby',
      lobby,
      chat: room.chat,
      fleet: room.fleetLobby,
    });
    return client;
  }

  join(codeRaw: string, socket: SocketLike, displayName?: string): Client {
    const code = codeRaw.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      this.sendWithSocket(socket, { t: 'error', code: 'not_found', message: `No crew found with code ${code}. Check the code and try again.` });
      throw new Error('room not found');
    }
    if (room.phase !== 'lobby') {
      // Allow joining only while waiting; an in-progress crew cannot be joined.
      this.sendWithSocket(socket, { t: 'error', code: 'started', message: 'That crew is already in a round.' });
      throw new Error('room started');
    }
    const playerId = randomId();
    const openSlot = firstOpenStation(room);
    if (!openSlot) {
      this.sendWithSocket(socket, { t: 'error', code: 'full', message: 'No open fleet station remains.' });
      throw new Error('room full');
    }
    const client: Client = {
      id: randomId(),
      sessionId: randomId(),
      playerId,
      tankId: openSlot.tankId,
      station: openSlot.station,
      role: 'gunner',
      room,
      socket,
      lastMsgAt: this.now(),
      lastInputAt: this.now(),
      inputSeq: 0,
      actionSeq: 0,
      disconnectedAt: null,
      graceLeft: 0,
    };
    if (room.players.length >= LOBBY_MAX_PLAYERS) {
      this.sendWithSocket(socket, { t: 'error', code: 'full', message: 'That crew already has four players.' });
      throw new Error('room full');
    }
    room.gunner = client;
    const normalizedName = this.normalizeOrGenerate(displayName);
    room.players.push({
      playerId,
      sessionId: client.sessionId,
      displayName: normalizedName,
      connected: true,
      reconnectDeadlineWallMs: null,
      seat: 'gunner',
      tankId: openSlot.tankId,
      station: openSlot.station,
      ready: false,
      joinedSequence: room.players.reduce((max, p) => Math.max(max, p.joinedSequence), 0) + 1,
    });
    room.lobbyRevision++;
    room.fleetLobby.revision = room.lobbyRevision;
    const slot = room.fleetLobby.tanks
      .find((t) => t.tankId === openSlot.tankId)
      ?.stations.find((s) => s.station === openSlot.station);
    if (slot) slot.playerId = playerId;
    room.assetReady.set(playerId, false);
    this.clients.set(client.id, client);
    const lobby = this.buildLobbyState(room);
    this.send(client, {
      t: 'joined',
      code,
      role: 'gunner',
      sessionId: client.sessionId,
      playerId,
      displayName: normalizedName,
      seat: 'gunner',
      tankId: openSlot.tankId,
      assignment: {
        playerId,
        tankId: openSlot.tankId,
        station: openSlot.station,
      },
      hostPlayerId: room.hostPlayerId,
      phase: room.phase,
      sequenceBaseline: { inputSeq: client.inputSeq, actionSeq: client.actionSeq },
      lobby,
      chat: room.chat,
      fleet: room.fleetLobby,
    });
    this.broadcastLobby(room);
    this.broadcastPeers(room);
    return client;
  }

  rejoin(codeRaw: string, sessionId: string, socket: SocketLike): Client | null {
    const code = codeRaw.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      this.sendWithSocket(socket, { t: 'error', code: 'not_found', message: 'That crew is gone. Create a new one or play Single Player.' });
      return null;
    }
    const player = room.players.find((p) => p.sessionId === sessionId);
    // C1: candidates are resolved through the authoritative client registry,
    // never only through legacy driver/gunner seat slots (players 3-4).
    const candidate = player
      ? [...this.clients.values()].find(
          (candidateClient) =>
            candidateClient.room === room &&
            candidateClient.sessionId === sessionId,
        ) ?? null
      : null;
    if (player && candidate) {
      candidate.socket = socket;
      candidate.disconnectedAt = null;
      candidate.graceLeft = 0;
      candidate.lastMsgAt = this.now();
      candidate.lastInputAt = this.now();
      this.clients.set(candidate.id, candidate);
      player.connected = true;
      player.reconnectDeadlineWallMs = null;
      // Mid-round reconnects (running/results) keep the crew ready so a
      // rematch can proceed; lobby reconnects must re-ready explicitly.
      player.ready = room.phase === 'running' || room.phase === 'results';
      // Restore seat → match slot references (unchanged client role).
      if (player.seat === 'driver') room.driver = candidate;
      else if (player.seat === 'gunner') room.gunner = candidate;
      candidate.tankId = player.tankId ?? FLEET_DEFAULT_TANK_ID;
      candidate.station = player.station ?? roleToStation(player.seat);
      this.cancelCountdown(room, 'reconnect');
      room.lobbyRevision++;
      const lobby = this.buildLobbyState(room);
      this.send(candidate, {
        t: 'joined',
        code,
        role: candidate.role,
        sessionId: candidate.sessionId,
        playerId: player.playerId,
        displayName: player.displayName,
        seat: player.seat,
        tankId: candidate.tankId,
        assignment: {
          playerId: player.playerId,
          tankId: candidate.tankId,
          station: candidate.station,
        },
        hostPlayerId: room.hostPlayerId,
        phase: room.phase,
        sequenceBaseline: { inputSeq: candidate.inputSeq, actionSeq: candidate.actionSeq },
        arena: room.arenaSession?.metadata ?? null,
        ...((room.phase === 'running' || room.phase === 'results') && room.content
          ? {
              content: room.content,
              definitionOrderHash: ENEMY_DEFINITION_ORDER_HASH,
              matchId: room.match?.state.matchId,
              modeId: this.contentMeta?.modeId ?? 'mode.mainStage',
              run: room.match?.runtime.systems.monsterRun ?? null,
            }
          : {}),
        lobby,
        chat: room.chat,
        fleet: room.fleetLobby,
      });
      this.broadcastLobby(room);
      this.broadcastPeers(room);
      return candidate;
    }
    this.sendWithSocket(socket, { t: 'error', code: 'session', message: 'That session is no longer valid. Create or join a new crew.' });
    return null;
  }

  disconnect(client: Client) {
    if (!client.room) return;
    const room = client.room;
    const player = room.players.find((p) => p.sessionId === client.sessionId);
    if (player) {
      player.connected = false;
      player.reconnectDeadlineWallMs = this.now() + GAME.reconnectGrace * 1000;
      player.ready = false;
    }
    client.socket = null;
    client.disconnectedAt = this.now();
    client.graceLeft = GAME.reconnectGrace;
    this.clearDisconnectedRoleInput(room, client);
    room.match?.refreshProgressionRelicGate(connectedProgressionRoles(room), this.now());
    room.roleSwap = null;
    this.cancelCountdown(room, 'disconnect');
    room.lobbyRevision++;
    this.broadcastLobby(room);
    this.broadcastPeers(room);
  }

  handle(socket: SocketLike, raw: Record<string, unknown>) {
    const client = this.getClient(socket);
    const t = raw.t;
    if (t === 'create') {
      if (client?.room) return;
      this.create(socket, typeof raw.displayName === 'string' ? raw.displayName : undefined);
      return;
    }
    if (t === 'join') {
      if (typeof raw.code !== 'string') return;
      if (client?.room) return;
      this.join(raw.code, socket, typeof raw.displayName === 'string' ? raw.displayName : undefined);
      return;
    }
    if (t === 'rejoin') {
      if (typeof raw.code !== 'string' || typeof raw.sessionId !== 'string') return;
      this.rejoin(raw.code, raw.sessionId, socket);
      return;
    }
    if (t === 'ping') {
      this.send(client, { t: 'pong', ts: raw.ts ?? Date.now() });
      return;
    }
    if (!client?.room) {
      this.sendWithSocket(socket, { t: 'error', code: 'no_room', message: 'Create or join a crew first.' });
      return;
    }
    const room = client.room;
    if (t === 'ready') {
      // Legacy compatibility: map the old ready message onto Lobby V2.
      this.handleLobbyReady(client, raw.ready === true, room.lobbyRevision);
      return;
    }
    if (t === 'lobbySelectSeat') {
      if (room.phase !== 'lobby' && room.phase !== 'countdown') return;
      const seat = isCrewSeat(raw.seat) ? raw.seat : undefined;
      if (!seat) {
        this.send(client, { t: 'error', code: 'invalid_seat', message: 'Unknown crew role.' });
        return;
      }
      const revision = typeof raw.lobbyRevision === 'number' ? raw.lobbyRevision : room.lobbyRevision;
      const result = this.handleLobbySeat(client, seat, revision);
      if (!result.accepted && result.reason) {
        this.send(client, { t: 'error', code: result.reason, message: result.message });
      }
      return;
    }
    if (t === 'lobbySetFleetPreset') {
      if (room.phase !== 'lobby' && room.phase !== 'countdown') return;
      const revision = typeof raw.lobbyRevision === 'number' ? raw.lobbyRevision : room.lobbyRevision;
      const preset = isFleetPreset(raw.preset) ? raw.preset : undefined;
      if (!preset) return;
      if (client.playerId !== room.hostPlayerId) {
        this.send(client, { t: 'error', code: 'host_only', message: 'Only the host can change the fleet layout.' });
        return;
      }
      const result = this.handleFleetPreset(room, preset, revision);
      if (!result.accepted && result.reason) {
        this.send(client, { t: 'error', code: result.reason, message: result.message });
      }
      return;
    }
    if (t === 'lobbyClaimStation') {
      if (room.phase !== 'lobby' && room.phase !== 'countdown') return;
      const revision = typeof raw.lobbyRevision === 'number' ? raw.lobbyRevision : room.lobbyRevision;
      const tankId = typeof raw.tankId === 'number' ? raw.tankId : -1;
      const station = isFleetStation(raw.station) ? raw.station : undefined;
      if (station === undefined) return;
      const result = this.handleClaimStation(client, tankId, station, revision);
      if (!result.accepted && result.reason) {
        this.send(client, { t: 'error', code: result.reason, message: result.message });
      }
      return;
    }
    if (t === 'lobbyVacateStation') {
      if (room.phase !== 'lobby' && room.phase !== 'countdown') return;
      const revision = typeof raw.lobbyRevision === 'number' ? raw.lobbyRevision : room.lobbyRevision;
      const result = this.handleVacateStation(client, revision);
      if (!result.accepted && result.reason) {
        this.send(client, { t: 'error', code: result.reason, message: result.message });
      }
      return;
    }
    if (t === 'lobbySetArchetype') {
      if (room.phase !== 'lobby' && room.phase !== 'countdown') return;
      const revision = typeof raw.lobbyRevision === 'number' ? raw.lobbyRevision : room.lobbyRevision;
      const tankId = typeof raw.tankId === 'number' ? raw.tankId : -1;
      const archetypeId = typeof raw.archetypeId === 'string' ? raw.archetypeId : '';
      const result = this.handleArchetypeSelect(client, tankId, archetypeId, revision);
      if (!result.accepted && result.reason) {
        this.send(client, { t: 'error', code: result.reason, message: result.message });
      }
      return;
    }
    if (t === 'lobbyRequestStationSwap') {
      if (room.phase !== 'lobby' && room.phase !== 'countdown') return;
      const revision = typeof raw.lobbyRevision === 'number' ? raw.lobbyRevision : room.lobbyRevision;
      const tankId = typeof raw.tankId === 'number' ? raw.tankId : -1;
      const station = isFleetStation(raw.station) ? raw.station : undefined;
      if (station === undefined) return;
      const result = this.handleRequestStationSwap(client, tankId, station, revision);
      if (!result.accepted && result.reason) {
        this.send(client, { t: 'error', code: result.reason, message: result.message });
      }
      return;
    }
    if (t === 'lobbyResolveStationSwap') {
      if (room.phase !== 'lobby' && room.phase !== 'countdown') return;
      const revision = typeof raw.lobbyRevision === 'number' ? raw.lobbyRevision : room.lobbyRevision;
      const requestId = typeof raw.requestId === 'number' ? raw.requestId : -1;
      const result = this.handleResolveStationSwap(client, requestId, raw.accept === true, revision);
      if (!result.accepted && result.reason) {
        this.send(client, { t: 'error', code: result.reason, message: result.message });
      }
      return;
    }
    if (t === 'lobbyRequestRoleSwap') {
      const revision = typeof raw.lobbyRevision === 'number' ? raw.lobbyRevision : room.lobbyRevision;
      const result = this.handleLobbyRoleSwapRequest(client, revision);
      if (!result.accepted && result.reason) {
        this.send(client, { t: 'error', code: result.reason, message: result.message });
      }
      return;
    }
    if (t === 'lobbyResolveRoleSwap') {
      const revision = typeof raw.lobbyRevision === 'number' ? raw.lobbyRevision : room.lobbyRevision;
      const requestId = typeof raw.requestId === 'number' ? raw.requestId : -1;
      const result = this.handleLobbyRoleSwapResolution(client, requestId, raw.accept === true, revision);
      if (!result.accepted && result.reason) {
        this.send(client, { t: 'error', code: result.reason, message: result.message });
      }
      return;
    }
    if (t === 'lobbyReadySet') {
      if (room.phase !== 'lobby' && room.phase !== 'countdown') return;
      const ready = raw.ready === true;
      const revision = typeof raw.lobbyRevision === 'number' ? raw.lobbyRevision : room.lobbyRevision;
      const result = this.handleLobbyReady(client, ready, revision);
      if (!result.accepted && result.reason) {
        this.send(client, { t: 'error', code: result.reason, message: result.message });
      }
      return;
    }
    if (t === 'lobbyChatSend') {
      if (room.phase !== 'lobby' && room.phase !== 'countdown') return;
      this.handleLobbyChat(client, typeof raw.text === 'string' ? raw.text : '');
      return;
    }
    if (t === 'input') {
      this.applyInput(client, raw);
      return;
    }
    if (t === 'action') {
      this.applyGunnerAction(client, raw);
      return;
    }
    if (t === 'selectUpgrade') {
      if (room.phase !== 'running' || !room.match || !client.role) return;
      const offerId = typeof raw.offerId === 'string' ? raw.offerId : '';
      const cardIndex = typeof raw.cardIndex === 'number' ? raw.cardIndex : -1;
      // C3: the client supplies only offer/card; the server derives the
      // authenticated player's assigned tank/station. A client-supplied
      // playerId is never trusted as the progression owner.
      const station = client.station === 'solo' ? 'solo' : client.station === 'gunner' ? 'gunner' : 'driver';
      const result = room.match.submitTankProgressionSelection(
        client.tankId,
        station,
        offerId,
        cardIndex,
      );
      if (!result.accepted) {
        // Legacy role-based fallback for old clients/tests.
        room.match.submitProgressionSelection(client.role, offerId, cardIndex);
      }
      return;
    }
    if (t === 'acknowledgeRelic' || t === 'skipRelicPresentation') {
      if (room.phase !== 'running' || !room.match || !client.role) return;
      const acquisitionSequence = typeof raw.acquisitionSequence === 'number' ? raw.acquisitionSequence : -1;
      room.match.acknowledgeProgressionRelic(
        client.role,
        acquisitionSequence,
        connectedProgressionRoles(room),
        this.now(),
      );
      return;
    }
    if (t === 'rematch') {
      if (room.phase !== 'results' || !client.role || !room.match) return;
      // F6: rematch requires every connected non-spectator player to vote.
      room.rematchVotes.add(client.playerId);
      const required = room.players
        .filter((p) => p.connected)
        .map((p) => p.playerId);
      if (required.every((playerId) => room.rematchVotes.has(playerId))) {
        this.returnResultsToLobby(room);
      }
      return;
    }
    if (t === 'assetReady') {
      if (room.phase !== 'loading' || !client.role) return;
      if (raw.matchId !== room.pendingMatchId) return;
      if (this.contentMeta) {
        const compat = checkProtocolCompatibility({
          // The WebSocket transport enforces the protocol version before
          // dispatch; the room-level gate validates the content hashes.
          clientProtocol: PROTOCOL_VERSION,
          clientContentHash:
            typeof raw.contentHash === 'string' ? raw.contentHash : undefined,
          clientDefinitionOrderHash:
            typeof raw.definitionOrderHash === 'string' ? raw.definitionOrderHash : undefined,
          serverProtocol: PROTOCOL_VERSION,
          serverContentHash: this.contentMeta.hash,
          serverDefinitionOrderHash: ENEMY_DEFINITION_ORDER_HASH,
        });
        if (!compat.ok) {
          const reason = compat.reason ?? 'incompatible client';
          this.sendWithSocket(socket, {
            t: 'error',
            code: 'compatibility',
            message: reason,
          });
          socket.close(1008, reason);
          this.cancelCountdown(room, 'compatibility');
          return;
        }
      }
      const player = room.players.find((p) => p.sessionId === client.sessionId);
      if (!player) return;
      room.assetReady.set(player.playerId, true);
      const allConnectedReady = room.players
        .filter((p) => p.connected)
        .every((p) => room.assetReady.get(p.playerId) === true);
      if (allConnectedReady) this.beginCountdown(room);
      return;
    }
    if (t === 'testDamageEnemyByDef') {
      if (!TEST_DAMAGE_ENABLED || room.phase !== 'running' || !room.match) return;
      const defId = typeof raw.defId === 'string' ? raw.defId : '';
      const amount = typeof raw.amount === 'number' && Number.isFinite(raw.amount) ? raw.amount : 0;
      const enemy = room.match.state.enemies.find((e) => e.defId === defId && e.alive);
      if (enemy && amount > 0) room.match.runtime.damageEnemy(enemy, amount, 'test');
      return;
    }
    if (t === 'testHealTank') {
      if (!TEST_DAMAGE_ENABLED || room.phase !== 'running' || !room.match) return;
      const maxIntegrity = room.match.runtime.cfg.tank.maxIntegrity;
      room.match.state.tank.integrity = maxIntegrity;
      room.match.state.tank.deadT = 0;
      // Qualification clients intentionally idle through the full horde
      // timeline. The test-only heal also grants a run-length shield so the
      // soak measures density instead of terminating on AFK combat damage.
      room.match.state.tank.shieldedT = Math.max(room.match.state.tank.shieldedT, 600);
      // F7: also heal the requesting client's own tank so fleet
      // qualification scenarios stay alive regardless of primary mirror.
      const myTank = room.match.state.fleet.tanks.find((e) => e.id === client.tankId);
      if (myTank) {
        myTank.body.integrity = maxIntegrity;
        myTank.body.deadT = 0;
        myTank.body.shieldedT = Math.max(myTank.body.shieldedT, 600);
      }
      return;
    }
    if (t === 'testImpulseEnemyByDef') {
      if (!TEST_DAMAGE_ENABLED || room.phase !== 'running' || !room.match) return;
      const defId = typeof raw.defId === 'string' ? raw.defId : '';
      const horizontal = typeof raw.horizontal === 'number' ? raw.horizontal : 0;
      const vertical = typeof raw.vertical === 'number' ? raw.vertical : 0;
      const enemy = room.match.state.enemies.find((e) => e.defId === defId && e.alive);
      const def = room.match.runtime.systems.enemies.defById(defId);
      if (!enemy || !def) return;
      const t = room.match.state.tank;
      const dx = t.x - enemy.x;
      const dz = t.z - enemy.z;
      const d = Math.hypot(dx, dz) || 1;
      room.match.runtime.systems.enemyImpulses.apply(
        enemy,
        def,
        dx / d,
        dz / d,
        horizontal,
        vertical,
        'cannon',
      );
      return;
    }
    if (t === 'testDropTank') {
      if (!TEST_DAMAGE_ENABLED || room.phase !== 'running' || !room.match) return;
      const height = typeof raw.height === 'number' && Number.isFinite(raw.height)
        ? Math.max(0, Math.min(30, raw.height))
        : 0;
      const stacks = typeof raw.stacks === 'number' && Number.isFinite(raw.stacks)
        ? Math.max(0, Math.min(10, Math.floor(raw.stacks)))
        : 0;
      const runtime = room.match.runtime;
      const tank = runtime.state.tank;
      if (stacks > 0) runtime.state.teamProgression.relicStacks['relic.ground_pound'] = stacks;
      else delete runtime.state.teamProgression.relicStacks['relic.ground_pound'];
      tank.vx = 0;
      tank.vy = 0;
      tank.vz = 0;
      tank.y = runtime.world.groundHeightAt(tank.x, tank.z) + height;
      tank.grounded = false;
      runtime.resetFallTrackingFromAuthority();
      return;
    }
    // F7 qualification hooks (test servers only). Every hook derives the
    // target tank from the authenticated client assignment; clients never
    // supply ownership.
    if (t === 'testGrantTankXp') {
      if (!TEST_DAMAGE_ENABLED || room.phase !== 'running' || !room.match) return;
      const value = typeof raw.value === 'number' && Number.isFinite(raw.value)
        ? Math.max(0, Math.floor(raw.value))
        : 0;
      if (value > 0) room.match.runtime.systems.progression.addTankXp(client.tankId, value);
      return;
    }
    if (t === 'testSpawnXpShard') {
      if (!TEST_DAMAGE_ENABLED || room.phase !== 'running' || !room.match) return;
      const tank = room.match.state.fleet.tanks.find((e) => e.id === client.tankId);
      if (!tank) return;
      const value = typeof raw.value === 'number' && Number.isFinite(raw.value)
        ? Math.max(1, Math.floor(raw.value))
        : 1;
      const fallback = { x: tank.body.x, z: tank.body.z };
      const x = typeof raw.x === 'number' && Number.isFinite(raw.x) ? raw.x : fallback.x;
      const z = typeof raw.z === 'number' && Number.isFinite(raw.z) ? raw.z : fallback.z;
      room.match.runtime.systems.xpShards.spawn(value, x, z, client.playerId, client.tankId);
      return;
    }
    if (t === 'testTeleportTank') {
      if (!TEST_DAMAGE_ENABLED || room.phase !== 'running' || !room.match) return;
      const tank = room.match.state.fleet.tanks.find((e) => e.id === client.tankId);
      if (!tank) return;
      const x = typeof raw.x === 'number' && Number.isFinite(raw.x) ? raw.x : tank.body.x;
      const z = typeof raw.z === 'number' && Number.isFinite(raw.z) ? raw.z : tank.body.z;
      tank.body.x = x;
      tank.body.z = z;
      tank.body.y = room.match.runtime.world.groundHeightAt(x, z);
      tank.body.vx = 0;
      tank.body.vy = 0;
      tank.body.vz = 0;
      tank.body.grounded = true;
      return;
    }
    if (t === 'testRepairTank') {
      if (!TEST_DAMAGE_ENABLED || room.phase !== 'running' || !room.match) return;
      const tank = room.match.state.fleet.tanks.find((e) => e.id === client.tankId);
      if (tank) {
        tank.body.integrity = room.match.runtime.cfg.tank.maxIntegrity;
        tank.body.deadT = 0;
      }
      return;
    }
    if (t === 'testClearEnemies') {
      if (!TEST_DAMAGE_ENABLED || room.phase !== 'running' || !room.match) return;
      room.match.state.enemies.length = 0;
      return;
    }
    if (t === 'testForceResults') {
      if (!TEST_DAMAGE_ENABLED || room.phase !== 'running' || !room.match) return;
      const runtime = room.match.runtime;
      const s = runtime.state;
      if (s.phase !== 'results') {
        s.phase = 'results';
        s.matchFlow = 'clear';
        runtime.results = runtime.results ?? runtime.mode.computeResults();
      }
      return;
    }
    if (t === 'leave') {
      this.removeClient(client);
      return;
    }
  }

  applyInput(client: Client, raw: Record<string, unknown>) {
    const room = client.room;
    if (!room || room.phase !== 'running' || !room.match || !client.role) return;
    const tankId = resolveRequestTankId(raw.tankId, client);
    if (tankId === null || tankId !== client.tankId) {
      this.send(client, { t: 'error', code: 'wrong_tank', message: 'Input targets a tank this player does not own.' });
      return;
    }
    const seq = typeof raw.seq === 'number' ? raw.seq : 0;
    if (seq <= client.inputSeq) return; // sequence protection
    client.inputSeq = seq;
    client.lastInputAt = this.now();
    const station = client.station ?? roleToStation(client.role);
    const driver = sanitizeDriver(raw.driver);
    const gunner = sanitizeGunner(raw.gunner);
    if (station === 'solo') {
      if (driver) room.match.setDriverInput(driver, seq, { playerId: client.playerId }, client.tankId);
      if (gunner) room.match.setGunnerInput(gunner, seq, { playerId: client.playerId }, client.tankId);
      return;
    }
    if (station === 'driver') {
      if (driver) {
        room.match.setDriverInput(driver, seq, { playerId: client.playerId }, client.tankId);
        // Relay only sanitized, accepted Driver input to the Gunner so the
        // Gunner can predict the shared tank without trusting the Driver.
        const edges = room.lastDriverRelayEdges.get(client.tankId) ?? { dash: false, jump: false };
        const relay: DriverInput = {
          ...driver,
          dashPressed: driver.dashPressed && !edges.dash,
          jumpPressed: driver.jumpPressed && !edges.jump,
        };
        room.lastDriverRelayEdges.set(client.tankId, {
          dash: driver.dashPressed,
          jump: driver.jumpPressed,
        });
        const gunner = [...this.clients.values()].find(
          (candidate) =>
            candidate.room === room &&
            candidate.playerId !== client.playerId &&
            candidate.station === 'gunner' &&
            candidate.tankId === client.tankId,
        );
        this.send(gunner ?? null, { t: 'driverInputRelay', seq, tankId: client.tankId, driver: relay });
      }
    } else if (station === 'gunner' && gunner) {
      room.match.setGunnerInput(gunner, seq, { playerId: client.playerId }, client.tankId);
    }
  }

  applyGunnerAction(client: Client, raw: Record<string, unknown>) {
    const room = client.room;
    if (!room || room.phase !== 'running' || !room.match) return;
    const tankId = resolveRequestTankId(raw.tankId, client);
    if (tankId === null || tankId !== client.tankId) {
      this.send(client, { t: 'error', code: 'wrong_tank', message: 'Action targets a tank this player does not own.' });
      return;
    }
    const actionSeq = typeof raw.actionSeq === 'number' ? raw.actionSeq : 0;
    if (actionSeq <= client.actionSeq) return; // sequence protection
    const action = raw.action as GunnerActionType;
    if (!GUNNER_ACTIONS.includes(action)) {
      this.send(client, { t: 'actionResult', actionSeq, accepted: false, reason: 'unknown_action' });
      return;
    }
    client.actionSeq = actionSeq;
    const station = client.station ?? roleToStation(client.role ?? 'gunner');
    if (station !== 'gunner' && station !== 'solo') {
      this.send(client, { t: 'actionResult', actionSeq, accepted: false, reason: 'wrong_station' });
      return;
    }
    const result = room.match.applyGunnerAction(
      action,
      actionSeq,
      {
        aimYaw: raw.aimYaw as number | undefined,
        aimPitch: raw.aimPitch as number | undefined,
      },
      { playerId: client.playerId },
      client.tankId,
    );
    this.send(client, { t: 'actionResult', actionSeq, accepted: result.accepted, reason: result.reason });
  }

  /** Advance all rooms. dt in seconds. */
  tick(dt: number) {
    const now = this.now();
    for (const room of this.rooms.values()) {
      // Disconnect grace preserves every player's authoritative role.
      for (const player of [...room.players]) {
        const client = [...this.clients.values()].find(
          (candidateClient) =>
            candidateClient.room === room &&
            candidateClient.sessionId === player.sessionId,
        ) ?? null;
        if (client && !client.socket) {
          client.graceLeft -= dt;
          if (client.graceLeft <= 0) {
            this.removeClient(client);
          }
        }
      }
      if (room.players.length === 0) {
        this.rooms.delete(room.code);
        continue;
      }
      // Host migration after grace expiry.
      this.migrateHostIfNeeded(room, now);
      if (room.phase === 'countdown') {
        room.countdownT -= dt;
        const shown = Math.ceil(room.countdownT);
        if (shown !== room.lastCountdownShown && shown >= 0 && shown <= 3) {
          room.lastCountdownShown = shown;
          this.broadcast(room, { t: 'countdown', n: shown });
        }
        if (
          room.countdownT <= 0 ||
          (room.countdownEndsAtWallMs !== null && now >= room.countdownEndsAtWallMs)
        ) {
          const eligibility = computeStartEligibility({
            players: room.players,
            contentAvailable: this.contentAvailable(),
            fleet: room.fleetLobby,
          });
          if (eligibility.eligible) {
            this.broadcast(room, { t: 'countdown', n: 0 });
            room.lobbyPhase = 'lobby';
            room.countdownEndsAtWallMs = null;
            try {
              this.startMatch(room);
            } catch (error) {
              // A mode/content resolution failure must never take down the
              // whole server; return the crew to the lobby instead.
              console.error(`[room ${room.code}] match start failed; returning to lobby`, error);
              room.phase = 'lobby';
              room.pendingMatchId = null;
              room.countdownT = 0;
              this.broadcastLobby(room);
            }
          } else {
            this.cancelCountdown(room, 'eligibility');
          }
        }
      } else if (room.phase === 'loading') {
        // Production preload gate: proceed after explicit client readiness
        // or the documented timeout so a stuck client cannot stall a crew.
        room.loadingT += dt;
        if (room.loadingT >= ASSET_READY_TIMEOUT_SECONDS) {
          this.beginCountdown(room);
        }
      } else if (room.phase === 'running' && room.match) {
        for (const client of this.clients.values()) {
          if (client.room !== room || !client.socket) continue;
          if (!room.players.some((p) => p.sessionId === client.sessionId)) continue;
          if (client && client.socket && now - client.lastInputAt > GAME.inputTimeout * 1000) {
            const station = client.station ?? roleToStation(client.role ?? 'driver');
            if (station === 'driver' || station === 'solo') {
              room.match.clearDriverInput(client.tankId);
            }
            if (station === 'gunner' || station === 'solo') {
              room.match.clearGunnerInput(client.tankId);
            }
          }
        }
        room.match.refreshProgressionRelicGate(connectedProgressionRoles(room), now);
        room.match.checkProgressionTimeout(now);
        room.simTick++;
        room.match.step(dt);
        const events = room.match.takeEvents();
        for (const ev of events) {
          this.broadcast(room, { t: 'event', event: ev });
        }
        for (const impulse of room.match.takeImpulseEvents()) {
          this.broadcastImpulse(room, impulse);
        }
        room.snapshotT += dt;
        if (room.snapshotT >= SNAPSHOT_INTERVAL) {
          // Interval subtraction (not reset-to-zero): keeps true 20 Hz.
          room.snapshotT -= SNAPSHOT_INTERVAL;
          this.broadcastSnapshot(room);
        }
        if (room.match.state.phase === 'results') {
          room.phase = 'results';
          this.broadcastSnapshot(room);
          this.broadcastResults(room);
        }
      }
    }
  }

  private startMatch(room: Room) {
    const matchIndex = room.matchIndex;
    room.matchIndex = matchIndex + 1;
    const matchId = room.pendingMatchId ?? room.code + '-' + this.now();
    room.pendingMatchId = null;
    // The selected gameplay mode owns the default map. GAME_MODE can change
    // this per server without rewriting the content pack's fixture mode.
    const modeId = this.contentMeta?.modeId ?? (this.pack ? 'mode.mainStage' : undefined);
    let world: ArenaWorld | undefined;
    if (this.pack) {
      const session = selectArenaSessionFromPack(this.pack, {
        roomCode: room.code,
        matchIndex,
        modeId,
      });
      room.arenaSession = session;
      world = session.world;
    } else {
      room.arenaSession = null;
    }
    // Production multiplayer runs the main-stage horde loop. The room's
    // content metadata is authoritative when present (tests and fixture
    // servers keep the Demo mode); the live server pins mode.mainStage.
    const archetypeIds = new Map<TankId, string>(
      room.fleetLobby.tanks.map((t) => [t.tankId, t.archetypeId || defaultArchetypeId()]),
    );
    // F7: test-server fleet layouts (one-solo, three-solo, split-solo,
    // split-two-solo, and the existing two-solo) assign authoritative
    // tanks/stations from the dev preset; production rooms always use the
    // validated lobby layout.
    const assignments: PlayerAssignment[] =
      devFleetAssignments(FLEET_DEV_PRESET, room.players) ??
      fleetLobbyAssignments(room.fleetLobby);
    for (const player of room.players) {
      const assignment = assignments.find((a) => a.playerId === player.playerId);
      const client = [...this.clients.values()].find(
        (candidate) => candidate.room === room && candidate.sessionId === player.sessionId,
      );
      if (!client || !assignment) continue;
      client.tankId = assignment.tankId;
      client.station = assignment.station;
    }
    room.match = this.pack
      ? new Match(matchId, room.rematchModifier, this.pack, world, modeId, assignments, archetypeIds)
      : new Match(matchId, room.rematchModifier, undefined, world, undefined, assignments, archetypeIds);
    const hordeDef = room.match.rules.hordeDirector;
    room.hordeReplication =
      hordeDef && hordeDef.enforceStage === true && room.match.runtime.systems.horde
        ? new HordeReplicationTracker(room.match.runtime.systems.horde.resolved.policies.replication)
        : null;
    // C9: per-client horde relevance for EVERY fleet layout (not only the
    // two-solo development preset). Each client tiers/receives enemies from
    // its own assigned tank's position.
    room.perClientHorde =
      room.hordeReplication && room.match.runtime.systems.horde
        ? new Map(
            room.players.map((p) => [
              p.playerId,
              new HordeReplicationTracker(
                room.match!.runtime.systems.horde!.resolved.policies.replication,
              ),
            ]),
          )
        : null;
    room.phase = 'running';
    room.snapshotT = 0;
    room.ready = { driver: false, gunner: false };
    const startMsg: Record<string, unknown> = {
      t: 'start',
      matchId: room.match.state.matchId,
      modifier: room.rematchModifier,
      protocolVersion: PROTOCOL_VERSION,
      definitionOrderHash: ENEMY_DEFINITION_ORDER_HASH,
    };
    if (room.content) startMsg.content = room.content;
    if (room.arenaSession) startMsg.arena = room.arenaSession.metadata;
    this.broadcast(room, startMsg);
    // Tell each client its authoritative tank/station (M04/M05).
    for (const player of room.players) {
      const assignment = assignments.find((a) => a.playerId === player.playerId);
      const client = [...this.clients.values()].find(
        (candidate) => candidate.room === room && candidate.sessionId === player.sessionId,
      );
      if (client?.socket && assignment) {
        this.send(client, {
          t: 'assignment',
          playerId: player.playerId,
          tankId: assignment.tankId,
          station: assignment.station,
        });
      }
    }
    this.broadcastSnapshot(room);
  }

  private broadcastResults(room: Room) {
    if (!room.match?.results) return;
    const results: MatchResults = room.match.results;
    this.broadcast(room, {
      t: 'results',
      results,
      rematch: {
        driver: !!room.rematch.driver,
        gunner: !!room.rematch.gunner,
        modifier: room.rematchModifier,
      },
    });
  }

  private broadcastSnapshot(room: Room) {
    if (!room.match) return;
    room.snapshotSeq++;
    const rules = room.match.rules;
    const arena: ArenaMetadata | null = room.arenaSession?.metadata ?? null;
    const opState = room.match.opState;
    const base: Record<string, unknown> = {
      t: 'snapshot',
      seq: room.snapshotSeq,
      serverTime: room.match.state.time,
      serverTick: room.simTick,
      lastProcessedDriverInputSeq: opState.lastDriverInputSeq,
      lastProcessedGunnerInputSeq: opState.lastGunnerInputSeq,
      lastImpulseSeq: opState.lastImpulseSeq,
      opLog: opLogTail(opState),
      rulesRevision: rules.rulesRevision,
      movementRulesRevision: rules.movementRulesRevision,
      tickDurationMs: this.loopMetrics.tickDurationMs,
      droppedTimeMs: this.loopMetrics.droppedTimeMs,
      driftMs: this.loopMetrics.driftMs,
      outboundBuffered: this.loopMetrics.outboundBuffered,
      arena,
    };
    if (rules.movementRulesRevision !== room.lastMovementRulesRevision) {
      room.lastMovementRulesRevision = rules.movementRulesRevision;
      base.movement = rules.movementBlock();
    }
    if (room.perClientHorde && room.match.runtime.systems.horde) {
      // Fleet M04: per-client horde relevance. Each client's block is
      // tiered from that client's own tank position.
      const stage = stageViewFor(room.match);
      const sectors = [...room.match.runtime.systems.hordeSectors.sectors.values()];
      for (const client of this.clients.values()) {
        if (client.room !== room || !client.socket) continue;
        const tracker = room.perClientHorde.get(client.playerId);
        if (!tracker) continue;
        const entity = room.match.state.fleet.tanks.find((t) => t.id === client.tankId);
        const playerState = room.match.state.fleet.players.find(
          (p) => p.playerId === client.playerId,
        );
        const clientTankRules = room.match.runtime.fleetSystem.getTank(client.tankId)?.rules;
        const tankAck = room.match.runtime.fleetSystem.getTank(client.tankId)?.ackState();
        const localAck = tankAck
          ? {
              playerId: client.playerId,
              ...tankAck,
              impulseSeq:
                room.match.opState.perTankImpulseSeq.get(client.tankId) ?? 0,
              // F4: server-filtered local op log (this tank only).
              opLog: room.match.opState.ops.filter(
                (op) => op.tankId === client.tankId,
              ),
            }
          : undefined;
        const hordeBlock = tracker.track(
          room.match.state.enemies,
          room.match.state.time,
          waveStateFor(room.match),
          (e) =>
            entity
              ? room.match!.runtime.systems.enemies.tierForView(e, entity.body.x, entity.body.z)
              : room.match!.runtime.systems.enemies.tierFor(e),
          sectors,
        );
        this.send(client, {
          ...base,
          localOffer: playerState?.progression.activeUpgradeSelection ?? null,
          localRelicReveal: this.localRelicRevealFor(room, client),
          movement: clientTankRules?.movementBlock(),
          localAck,
          state: {
            ...room.match.state,
            enemies: [],
            // Per-client compat projection: this client's own tank is the
            // authoritative `state.tank`/`state.turret` so the existing
            // single-tank prediction/HUD stack works unchanged (M04).
            ...(entity
              ? { tank: entity.body, turret: entity.turret }
              : {}),
          },
          horde: hordeBlock,
          stage,
        });
      }
      return;
    }
    const hordeBlock = room.hordeReplication && room.match
      ? room.hordeReplication.track(
          room.match.state.enemies,
          room.match.state.time,
          waveStateFor(room.match),
          (e) => room.match!.runtime.systems.enemies.tierFor(e),
          [...room.match.runtime.systems.hordeSectors.sectors.values()],
        )
      : null;
    const state = hordeBlock
      ? { ...room.match.state, enemies: [] }
      : room.match.state;
    const msg: Record<string, unknown> = {
      ...base,
      state,
      ...(hordeBlock ? { horde: hordeBlock } : {}),
      ...(hordeBlock ? { stage: stageViewFor(room.match) } : {}),
    };
    for (const client of this.clients.values()) {
      if (client.room !== room || !client.socket) continue;
      if (!room.players.some((p) => p.sessionId === client.sessionId)) continue;
      const tankAck = room.match.runtime.fleetSystem.getTank(client.tankId)?.ackState();
      const localAck = tankAck
        ? {
            playerId: client.playerId,
            ...tankAck,
            impulseSeq:
              room.match.opState.perTankImpulseSeq.get(client.tankId) ?? 0,
            // F4: server-filtered local op log (this tank only).
            opLog: room.match.opState.ops.filter(
              (op) => op.tankId === client.tankId,
            ),
          }
        : undefined;
      this.send(client, {
        ...msg,
        localRelicReveal: this.localRelicRevealFor(room, client),
        localAck,
      });
    }
  }

  /** F3: per-client passive relic reveal derived from the assigned tank. */
  private localRelicRevealFor(
    room: Room,
    client: Client,
  ): ProgressionSelectionState | null {
    const entity = room.match?.state.fleet.tanks.find((t) => t.id === client.tankId);
    const reveal = entity?.progression.activeRelicReveal;
    if (!reveal || reveal.dismissed) return null;
    return {
      offerId: `reveal-${reveal.result.acquisitionSequence}`,
      kind: 'relic',
      level: entity.progression.level,
      revealStartedAtWallMs: reveal.startedAtWallMs,
      continueAllowedAtWallMs: reveal.minimumDismissAtWallMs,
      singlePlayerRelicAcknowledged: false,
      driverRelicAcknowledged: false,
      gunnerRelicAcknowledged: false,
      chestId: reveal.chestId,
      relicResult: reveal.result,
      resolved: false,
      applied: true,
    };
  }

  private broadcastImpulse(room: Room, impulse: TankImpulseWire): void {
    this.broadcastSerialized(room, { t: 'tankImpulse', ...impulse } as Record<string, unknown>);
  }

  private broadcastSerialized(room: Room, msg: Record<string, unknown>): void {
    this.sendSerialized(room, JSON.stringify(msg));
  }

  private broadcastLobby(room: Room) {
    const lobby = this.buildLobbyState(room);
    const msg = { t: 'lobbyState', lobby, chat: room.chat };
    for (const client of this.clients.values()) {
      if (client.room !== room || !client.socket) continue;
      if (room.players.some((p) => p.sessionId === client.sessionId)) {
        this.send(client, msg);
      }
    }
  }

  private normalizeOrGenerate(raw: unknown): string {
    if (typeof raw === 'string') {
      const result = validateNickname(raw);
      if (result.valid) return result.normalized;
    }
    return generateDefaultNickname();
  }

  private buildLobbyState(room: Room): ClientLobbyState {
    const eligibility = computeStartEligibility({
      players: room.players,
      contentAvailable: this.contentAvailable(),
      roleSwapPending: room.roleSwap !== null,
      fleet: room.fleetLobby,
    });
    return {
      revision: room.lobbyRevision,
      roomCode: room.code,
      phase: room.lobbyPhase,
      hostPlayerId: room.hostPlayerId,
      players: room.players.map((p) => ({
        playerId: p.playerId,
        displayName: p.displayName,
        connected: p.connected,
        reconnecting: !p.connected,
        seat: p.seat,
        tankId: p.tankId,
        station: p.station,
        ready: p.ready,
      })),
      settings: { gameplayType: 'fleet', modeId: this.contentMeta?.modeId ?? 'mode.demoScoreAttack' },
      countdownEndsAtWallMs: room.countdownEndsAtWallMs,
      startEligibility: eligibility,
      roleSwap: room.roleSwap,
      fleet: room.fleetLobby,
    };
  }

  private cancelCountdown(room: Room, reason: string): void {
    if (
      room.lobbyPhase !== 'countdown' &&
      room.phase !== 'countdown' &&
      room.phase !== 'loading'
    ) {
      return;
    }
    room.lobbyPhase = 'lobby';
    room.phase = 'lobby';
    room.countdownEndsAtWallMs = null;
    room.countdownT = 0;
    room.loadingT = 0;
    room.pendingMatchId = null;
    room.assetReady = new Map(room.players.map((p) => [p.playerId, false]));
    void reason;
    this.broadcastLobby(room);
  }

  /** True when the live mode uses a gameplay roster (production loop). */
  private isProductionRoom(): boolean {
    if (!this.pack) return false;
    const modeId = this.contentMeta?.modeId ?? 'mode.mainStage';
    try {
      return resolveSelectedMonsterRun(this.pack, 'probe', modeId) !== null;
    } catch {
      return false;
    }
  }

  /**
   * Production preload gate: reserve the match id, broadcast the
   * authoritative selected run, and wait for client assetReady before the
   * countdown. Demo rooms never enter this phase.
   */
  private beginProductionLoading(room: Room): void {
    if (!this.pack) {
      this.beginCountdown(room);
      return;
    }
    const modeId = this.contentMeta?.modeId ?? 'mode.mainStage';
    const matchId = room.code + '-' + this.now();
    const run = resolveSelectedMonsterRun(this.pack, matchId, modeId);
    room.phase = 'loading';
    room.lobbyPhase = 'lobby';
    room.loadingT = 0;
    room.pendingMatchId = matchId;
    room.assetReady = new Map(room.players.map((p) => [p.playerId, false]));
    room.lastCountdownShown = 3;
    this.broadcast(room, {
      t: 'runConfig',
      matchId,
      modeId,
      run,
      ...(this.contentMeta
        ? {
            contentHash: this.contentMeta.hash,
            definitionOrderHash: ENEMY_DEFINITION_ORDER_HASH,
          }
        : {}),
    });
    room.lobbyRevision++;
    this.broadcastLobby(room);
  }

  private beginCountdown(room: Room, modifier?: ModifierId): void {
    room.lobbyPhase = 'countdown';
    room.phase = 'countdown';
    room.countdownEndsAtWallMs = this.now() + LOBBY_COUNTDOWN_SECONDS * 1000;
    room.countdownT = LOBBY_COUNTDOWN_SECONDS;
    room.lastCountdownShown = 3;
    room.loadingT = 0;
    room.assetReady = new Map(room.players.map((p) => [p.playerId, false]));
    const msg: Record<string, unknown> = { t: 'countdown', n: 3 };
    if (modifier !== undefined) msg.modifier = modifier;
    this.broadcast(room, msg);
    room.lobbyRevision++;
    this.broadcastLobby(room);
  }

  private contentAvailable(): boolean {
    // The server either runs with a validated pack or the documented legacy
    // fallback; both are playable. Kept as a policy seam for future modes.
    return true;
  }

  private handleLobbySeat(
    client: Client,
    seat: CrewSeat,
    revision: number,
  ): { accepted: boolean; reason?: string; message?: string } {
    const room = client.room;
    const player = room?.players.find((p) => p.sessionId === client.sessionId);
    if (!room || !player) return { accepted: false, reason: 'no_room' };
    if (room.phase !== 'lobby' && room.phase !== 'countdown') {
      return { accepted: false, reason: 'not_lobby', message: 'Seats can only change before the match starts.' };
    }
    if (typeof revision !== 'number' || revision < room.lobbyRevision) {
      return { accepted: false, reason: 'stale', message: 'Lobby state changed; refresh and try again.' };
    }
    if (seat === player.seat) return { accepted: true };
    if (seatConflict(room.players, seat, player.playerId)) {
      return { accepted: false, reason: 'seat_occupied', message: 'That role is occupied. Request a role swap instead.' };
    }
    player.seat = seat;
    room.roleSwap = null;
    this.syncRoomSeatOwners(room);
    for (const p of room.players) p.ready = false;
    room.lobbyRevision++;
    this.cancelCountdown(room, 'seat_change');
    this.broadcastLobby(room);
    return { accepted: true };
  }

  private handleLobbyRoleSwapRequest(
    client: Client,
    revision: number,
  ): { accepted: boolean; reason?: string; message?: string } {
    const room = client.room;
    const player = room?.players.find((p) => p.sessionId === client.sessionId);
    if (!room || !player) return { accepted: false, reason: 'no_room' };
    if (room.phase !== 'lobby' && room.phase !== 'countdown') {
      return { accepted: false, reason: 'not_lobby', message: 'Roles can only change before the match starts.' };
    }
    if (typeof revision !== 'number' || revision < room.lobbyRevision) {
      return { accepted: false, reason: 'stale', message: 'Lobby state changed; refresh and try again.' };
    }
    if (room.roleSwap) {
      return { accepted: false, reason: 'swap_pending', message: 'A role swap is already awaiting a response.' };
    }
    const target = room.players.find((candidate) => candidate.playerId !== player.playerId && candidate.connected);
    if (!target) {
      return { accepted: false, reason: 'no_swap_target', message: 'Another connected crew member is required to swap roles.' };
    }
    if (target.seat === player.seat) {
      return { accepted: false, reason: 'invalid_seats', message: 'Crew roles are not in a swappable state.' };
    }
    room.roleSwap = {
      requestId: ++room.roleSwapSequence,
      requestedByPlayerId: player.playerId,
      targetPlayerId: target.playerId,
      requestedBySeat: player.seat,
      requestedSeat: target.seat,
      requestedByTankId: player.tankId,
      requestedByStation: player.station,
      requestedTankId: target.tankId,
      requestedStation: target.station,
    };
    for (const p of room.players) p.ready = false;
    this.cancelCountdown(room, 'role_swap_request');
    room.lobbyRevision++;
    this.broadcastLobby(room);
    return { accepted: true };
  }

  private handleLobbyRoleSwapResolution(
    client: Client,
    requestId: number,
    accept: boolean,
    revision: number,
  ): { accepted: boolean; reason?: string; message?: string } {
    const room = client.room;
    const player = room?.players.find((p) => p.sessionId === client.sessionId);
    if (!room || !player) return { accepted: false, reason: 'no_room' };
    if (typeof revision !== 'number' || revision < room.lobbyRevision) {
      return { accepted: false, reason: 'stale', message: 'Lobby state changed; refresh and try again.' };
    }
    const pending = room.roleSwap;
    if (!pending || pending.requestId !== requestId) {
      return { accepted: false, reason: 'swap_missing', message: 'That role swap is no longer pending.' };
    }
    if (pending.targetPlayerId !== player.playerId) {
      return { accepted: false, reason: 'swap_forbidden', message: 'Only the requested crew member can answer this swap.' };
    }
    if (!accept) {
      room.roleSwap = null;
      room.lobbyRevision++;
      this.broadcastLobby(room);
      return { accepted: true };
    }
    const requester = room.players.find((candidate) => candidate.playerId === pending.requestedByPlayerId);
    if (!requester || !requester.connected || !player.connected
      || requester.seat !== pending.requestedBySeat || player.seat !== pending.requestedSeat) {
      room.roleSwap = null;
      room.lobbyRevision++;
      this.broadcastLobby(room);
      return { accepted: false, reason: 'swap_invalid', message: 'Crew roles changed before the swap could complete.' };
    }
    this.swapPlayerAssignments(room, requester, player);
    room.roleSwap = null;
    for (const p of room.players) p.ready = false;
    this.syncRoomSeatOwners(room);
    this.cancelCountdown(room, 'role_swap_accept');
    room.lobbyRevision++;
    this.broadcastLobby(room);
    return { accepted: true };
  }

  /** A player requests the station currently owned by another player. */
  private handleRequestStationSwap(
    client: Client,
    tankId: TankId,
    station: TankStation,
    revision: number,
  ): { accepted: boolean; reason?: string; message?: string } {
    const room = client.room;
    const player = room?.players.find((p) => p.sessionId === client.sessionId);
    if (!room || !player) return { accepted: false, reason: 'no_room' };
    if (room.phase !== 'lobby' && room.phase !== 'countdown') {
      return { accepted: false, reason: 'not_lobby', message: 'Stations can only change before the match starts.' };
    }
    if (typeof revision !== 'number' || revision < room.lobbyRevision) {
      return { accepted: false, reason: 'stale', message: 'Lobby state changed; refresh and try again.' };
    }
    if (room.roleSwap) {
      return { accepted: false, reason: 'swap_pending', message: 'A station swap is already awaiting a response.' };
    }
    const target = room.players.find(
      (candidate) =>
        candidate.playerId !== player.playerId &&
        candidate.connected &&
        candidate.tankId === tankId &&
        candidate.station === station,
    );
    if (!target) {
      return { accepted: false, reason: 'no_swap_target', message: 'That station is not occupied by a connected crew member.' };
    }
    if (player.tankId === null || player.station === null) {
      return { accepted: false, reason: 'no_station', message: 'Claim a station before requesting a swap.' };
    }
    room.roleSwap = {
      requestId: ++room.roleSwapSequence,
      requestedByPlayerId: player.playerId,
      targetPlayerId: target.playerId,
      requestedBySeat: player.seat,
      requestedSeat: target.seat,
      requestedByTankId: player.tankId,
      requestedByStation: player.station,
      requestedTankId: tankId,
      requestedStation: station,
    };
    for (const p of room.players) p.ready = false;
    this.cancelCountdown(room, 'station_swap_request');
    room.lobbyRevision++;
    this.broadcastLobby(room);
    return { accepted: true };
  }

  private handleResolveStationSwap(
    client: Client,
    requestId: number,
    accept: boolean,
    revision: number,
  ): { accepted: boolean; reason?: string; message?: string } {
    const room = client.room;
    const player = room?.players.find((p) => p.sessionId === client.sessionId);
    if (!room || !player) return { accepted: false, reason: 'no_room' };
    if (typeof revision !== 'number' || revision < room.lobbyRevision) {
      return { accepted: false, reason: 'stale', message: 'Lobby state changed; refresh and try again.' };
    }
    const pending = room.roleSwap;
    if (!pending || pending.requestId !== requestId) {
      return { accepted: false, reason: 'swap_missing', message: 'That station swap is no longer pending.' };
    }
    if (pending.targetPlayerId !== player.playerId) {
      return { accepted: false, reason: 'swap_forbidden', message: 'Only the requested crew member can answer this swap.' };
    }
    if (!accept) {
      room.roleSwap = null;
      room.lobbyRevision++;
      this.broadcastLobby(room);
      return { accepted: true };
    }
    const requester = room.players.find((candidate) => candidate.playerId === pending.requestedByPlayerId);
    if (!requester || !requester.connected || !player.connected
      || requester.tankId !== pending.requestedByTankId
      || requester.station !== pending.requestedByStation
      || player.tankId !== pending.requestedTankId
      || player.station !== pending.requestedStation) {
      room.roleSwap = null;
      room.lobbyRevision++;
      this.broadcastLobby(room);
      return { accepted: false, reason: 'swap_invalid', message: 'Stations changed before the swap could complete.' };
    }
    this.swapPlayerAssignments(room, requester, player);
    room.roleSwap = null;
    for (const p of room.players) p.ready = false;
    this.cancelCountdown(room, 'station_swap_accept');
    room.lobbyRevision++;
    this.broadcastLobby(room);
    return { accepted: true };
  }

  /** Atomically exchange two players' seats, tanks, and fleet stations. */
  private swapPlayerAssignments(
    room: Room,
    requester: LobbyPlayerInternal,
    target: LobbyPlayerInternal,
  ): void {
    const requesterSeat = requester.seat;
    const requesterTankId = requester.tankId;
    const requesterStation = requester.station;
    requester.seat = target.seat;
    requester.tankId = target.tankId;
    requester.station = target.station;
    target.seat = requesterSeat;
    target.tankId = requesterTankId;
    target.station = requesterStation;
    for (const tank of room.fleetLobby.tanks) {
      for (const slot of tank.stations) {
        if (slot.playerId === requester.playerId) slot.playerId = target.playerId;
        else if (slot.playerId === target.playerId) slot.playerId = requester.playerId;
      }
    }
    this.syncRoomSeatOwners(room);
  }

  /** Host applies a fleet preset; compatible assignments are preserved. */
  private handleFleetPreset(
    room: Room,
    preset: FleetPresetId,
    revision: number,
  ): { accepted: boolean; reason?: string; message?: string } {
    if (typeof revision !== 'number' || revision < room.lobbyRevision) {
      return { accepted: false, reason: 'stale', message: 'Lobby state changed; refresh and try again.' };
    }
    const layout = emptyFleetLobby(preset);
    for (const player of room.players) {
      if (player.tankId === null || player.station === null) continue;
      const tank = layout.tanks.find((t) => t.tankId === player.tankId);
      const slot = tank?.stations.find((s) => s.station === player.station);
      if (slot && slot.playerId === null) {
        slot.playerId = player.playerId;
      } else {
        player.tankId = null;
        player.station = null;
      }
    }
    room.fleetLobby = layout;
    room.roleSwap = null;
    for (const p of room.players) p.ready = false;
    room.lobbyRevision++;
    room.fleetLobby.revision = room.lobbyRevision;
    this.cancelCountdown(room, 'fleet_change');
    this.syncRoomSeatOwners(room);
    this.broadcastLobby(room);
    return { accepted: true };
  }

  /** A player claims one empty station (or keeps their own). */
  private handleClaimStation(
    client: Client,
    tankId: TankId,
    station: TankStation,
    revision: number,
  ): { accepted: boolean; reason?: string; message?: string } {
    const room = client.room;
    const player = room?.players.find((p) => p.sessionId === client.sessionId);
    if (!room || !player) return { accepted: false, reason: 'no_room' };
    if (room.phase !== 'lobby' && room.phase !== 'countdown') {
      return { accepted: false, reason: 'not_lobby', message: 'Stations can only change before the match starts.' };
    }
    if (typeof revision !== 'number' || revision < room.lobbyRevision) {
      return { accepted: false, reason: 'stale', message: 'Lobby state changed; refresh and try again.' };
    }
    const tank = room.fleetLobby.tanks.find((t) => t.tankId === tankId);
    const slot = tank?.stations.find((s) => s.station === station);
    if (!tank || !slot) {
      return { accepted: false, reason: 'invalid_fleet', message: 'That station does not exist in the fleet layout.' };
    }
    if (slot.playerId !== null && slot.playerId !== player.playerId) {
      return { accepted: false, reason: 'seat_occupied', message: 'That station is occupied. Request a swap instead.' };
    }
    this.clearPlayerStation(room, player.playerId);
    slot.playerId = player.playerId;
    player.tankId = tankId;
    player.station = station;
    player.seat = station === 'solo' ? 'driver' : station;
    client.tankId = tankId;
    client.station = station;
    client.role = player.seat;
    room.roleSwap = null;
    for (const p of room.players) p.ready = false;
    room.lobbyRevision++;
    room.fleetLobby.revision = room.lobbyRevision;
    this.cancelCountdown(room, 'station_change');
    this.broadcastLobby(room);
    return { accepted: true };
  }

  /** A player vacates their station (leaves it open). */
  private handleVacateStation(
    client: Client,
    revision: number,
  ): { accepted: boolean; reason?: string; message?: string } {
    const room = client.room;
    const player = room?.players.find((p) => p.sessionId === client.sessionId);
    if (!room || !player) return { accepted: false, reason: 'no_room' };
    if (room.phase !== 'lobby' && room.phase !== 'countdown') {
      return { accepted: false, reason: 'not_lobby', message: 'Stations can only change before the match starts.' };
    }
    if (typeof revision !== 'number' || revision < room.lobbyRevision) {
      return { accepted: false, reason: 'stale', message: 'Lobby state changed; refresh and try again.' };
    }
    this.clearPlayerStation(room, player.playerId);
    for (const p of room.players) p.ready = false;
    room.lobbyRevision++;
    room.fleetLobby.revision = room.lobbyRevision;
    this.cancelCountdown(room, 'station_vacated');
    this.broadcastLobby(room);
    return { accepted: true };
  }

  /**
   * M10: archetype selection ownership. A solo player selects their solo
   * tank; the Driver selects a split tank; the server validates every
   * selection against the authoritative archetype registry.
   */
  private handleArchetypeSelect(
    client: Client,
    tankId: TankId,
    archetypeId: string,
    revision: number,
  ): { accepted: boolean; reason?: string; message?: string } {
    const room = client.room;
    const player = room?.players.find((p) => p.sessionId === client.sessionId);
    if (!room || !player) return { accepted: false, reason: 'no_room' };
    if (room.phase !== 'lobby' && room.phase !== 'countdown') {
      return { accepted: false, reason: 'not_lobby', message: 'Vehicle selection happens before the match starts.' };
    }
    if (typeof revision !== 'number' || revision < room.lobbyRevision) {
      return { accepted: false, reason: 'stale', message: 'Lobby state changed; refresh and try again.' };
    }
    const tank = room.fleetLobby.tanks.find((t) => t.tankId === tankId);
    if (!tank) return { accepted: false, reason: 'invalid_fleet', message: 'That tank does not exist in the fleet layout.' };
    const archetype = archetypeById(archetypeId);
    if (!archetype) {
      return { accepted: false, reason: 'invalid_archetype', message: 'Unknown vehicle archetype.' };
    }
    if (!archetype.allowedControlModes.includes(tank.controlMode)) {
      return { accepted: false, reason: 'archetype_mode', message: 'This archetype is not allowed for that control mode.' };
    }
    const ownsSelection =
      player.tankId === tankId &&
      (player.station === 'solo' || player.station === 'driver');
    if (!ownsSelection) {
      return { accepted: false, reason: 'archetype_forbidden', message: 'Only the solo player or the Driver may select this tank.' };
    }
    tank.archetypeId = archetypeId;
    for (const p of room.players) p.ready = false;
    room.lobbyRevision++;
    room.fleetLobby.revision = room.lobbyRevision;
    this.cancelCountdown(room, 'archetype_change');
    this.broadcastLobby(room);
    return { accepted: true };
  }

  private clearPlayerStation(room: Room, playerId: string): void {
    const player = room.players.find((p) => p.playerId === playerId);
    if (player) {
      player.tankId = null;
      player.station = null;
    }
    for (const tank of room.fleetLobby.tanks) {
      for (const slot of tank.stations) {
        if (slot.playerId === playerId) slot.playerId = null;
      }
    }
    const client = [...this.clients.values()].find(
      (candidate) => candidate.room === room && candidate.playerId === playerId,
    );
    if (client) {
      client.tankId = FLEET_DEFAULT_TANK_ID;
      client.station = null;
    }
  }

  private syncRoomSeatOwners(room: Room): void {
    room.driver = null;
    room.gunner = null;
    for (const player of room.players) {
      const client = [...this.clients.values()].find(
        (candidate) => candidate.room === room && candidate.sessionId === player.sessionId,
      );
      if (!client) continue;
      client.role = player.seat;
      client.station = player.station ?? roleToStation(player.seat);
      if (player.tankId !== null) client.tankId = player.tankId;
      if (player.seat === 'driver') room.driver = client;
      else room.gunner = client;
    }
  }

  private handleLobbyReady(
    client: Client,
    ready: boolean,
    revision: number,
  ): { accepted: boolean; reason?: string; message?: string } {
    const room = client.room;
    const player = room?.players.find((p) => p.sessionId === client.sessionId);
    if (!room || !player) return { accepted: false, reason: 'no_room' };
    if (typeof revision !== 'number' || revision < room.lobbyRevision) {
      return { accepted: false, reason: 'stale', message: 'Lobby state changed; refresh and try again.' };
    }
    if (ready && room.lobbyPhase === 'countdown') {
      return { accepted: false, reason: 'countdown_active', message: 'Countdown already started.' };
    }
    if (ready && room.roleSwap) {
      return { accepted: false, reason: 'swap_pending', message: 'Resolve the role swap before Ready.' };
    }
    player.ready = ready;
    if (!ready) {
      this.cancelCountdown(room, 'unready');
      room.lobbyRevision++;
      this.broadcastLobby(room);
      return { accepted: true };
    }
    room.lobbyRevision++;
    this.broadcastLobby(room);
    const eligibility = computeStartEligibility({
      players: room.players,
      contentAvailable: this.contentAvailable(),
      fleet: room.fleetLobby,
    });
    if (eligibility.eligible) {
      if (this.isProductionRoom()) {
        this.beginProductionLoading(room);
      } else {
        this.beginCountdown(room);
      }
    }
    return { accepted: true };
  }

  private handleLobbyChat(client: Client, rawText: string): void {
    const room = client.room;
    const player = room?.players.find((p) => p.sessionId === client.sessionId);
    if (!room || !player || !player.connected) return;
    const validation = validateChatText(rawText);
    if (!validation.valid) return;
    const now = this.now();
    let bucket = room.chatTokens.get(client.sessionId) ?? { tokens: LOBBY_CHAT_BURST, lastRefillWallMs: now };
    const elapsedSeconds = Math.max(0, (now - bucket.lastRefillWallMs) / 1000);
    bucket.tokens = Math.min(LOBBY_CHAT_BURST, bucket.tokens + elapsedSeconds / LOBBY_CHAT_REFILL_SECONDS);
    bucket.lastRefillWallMs = now;
    if (bucket.tokens < 1) {
      this.send(client, { t: 'error', code: 'rate_limited', message: 'Chat is rate limited — slow down.' });
      return;
    }
    bucket.tokens -= 1;
    room.chatTokens.set(client.sessionId, bucket);
    room.chat.push({
      messageId: ++room.chatSequence,
      playerId: player.playerId,
      displayName: player.displayName,
      text: validation.normalized,
      sentAtWallMs: now,
    });
    if (room.chat.length > LOBBY_CHAT_MAX_MESSAGES) room.chat.splice(0, room.chat.length - LOBBY_CHAT_MAX_MESSAGES);
    this.broadcastLobby(room);
  }

  private migrateHostIfNeeded(room: Room, now: number): void {
    if (room.players.length === 0) return;
    const hostConnected = room.players.some((p) => p.playerId === room.hostPlayerId && p.connected);
    if (hostConnected) return;
    const host = room.players.find((p) => p.playerId === room.hostPlayerId);
    if (host && host.reconnectDeadlineWallMs !== null && now < host.reconnectDeadlineWallMs) return;
    const nextHost = [...room.players]
      .filter((p) => p.connected)
      .sort((a, b) => a.joinedSequence - b.joinedSequence)[0];
    if (nextHost) {
      room.hostPlayerId = nextHost.playerId;
      room.lobbyRevision++;
      this.broadcastLobby(room);
    }
  }

  private broadcastPeers(room: Room) {
    this.broadcast(room, {
      t: 'peer',
      driverConnected: !!room.driver?.socket,
      gunnerConnected: !!room.gunner?.socket,
    });
  }

  /** Return a completed room to its lobby without dropping either session. */
  private returnResultsToLobby(room: Room): void {
    room.match?.clearDriverInput();
    room.match?.clearGunnerInput();
    room.phase = 'lobby';
    room.lobbyPhase = 'lobby';
    room.match = null;
    room.arenaSession = null;
    room.hordeReplication = null;
    room.perClientHorde = null;
    room.pendingMatchId = null;
    room.loadingT = 0;
    room.countdownT = 0;
    room.countdownEndsAtWallMs = null;
    room.assetReady = new Map(room.players.map((p) => [p.playerId, false]));
    room.ready = { driver: false, gunner: false };
    room.rematch = { driver: null, gunner: null };
    room.rematchModifier = 'none';
    room.rematchVotes.clear();
    room.roleSwap = null;
    for (const player of room.players) player.ready = false;
    room.lobbyRevision++;
    this.broadcastLobby(room);
    this.broadcastPeers(room);
  }

  private clearDisconnectedRoleInput(room: Room, client: Client): void {
    if (!room.match) return;
    if (client.role === 'driver') {
      room.match.clearDriverInput(client.tankId);
      room.lastDriverRelayEdges.delete(client.tankId);
      const gunner = [...this.clients.values()].find(
        (candidate) =>
          candidate.room === room &&
          candidate.station === 'gunner' &&
          candidate.tankId === client.tankId,
      );
      this.send(gunner ?? null, {
        t: 'driverInputRelay',
        seq: client.inputSeq,
        tankId: client.tankId,
        driver: { throttle: 0, steer: 0, dashPressed: false, jumpPressed: false },
      });
    } else if (client.role === 'gunner') {
      room.match.clearGunnerInput(client.tankId);
    }
  }

  private broadcast(room: Room, msg: Record<string, unknown>) {
    for (const client of this.clients.values()) {
      if (client.room !== room || !client.socket) continue;
      if (!room.players.some((p) => p.sessionId === client.sessionId)) continue;
      this.send(client, msg);
    }
  }

  private removeClient(client: Client) {
    const room = client.room;
    if (!room) return;
    this.clearDisconnectedRoleInput(room, client);
    room.roleSwap = null;
    if (room.driver === client) room.driver = null;
    if (room.gunner === client) room.gunner = null;
    const playerIndex = room.players.findIndex((p) => p.sessionId === client.sessionId);
    if (playerIndex >= 0) {
      const removedPlayerId = room.players[playerIndex].playerId;
      room.players.splice(playerIndex, 1);
      this.clearPlayerStation(room, removedPlayerId);
      room.perClientHorde?.delete(removedPlayerId);
      if (room.hostPlayerId === removedPlayerId) {
        const nextHost = [...room.players]
          .filter((p) => p.connected)
          .sort((a, b) => a.joinedSequence - b.joinedSequence)[0];
        if (nextHost) room.hostPlayerId = nextHost.playerId;
      }
    }
    this.clients.delete(client.id);
    client.room = null;
    room.rematchVotes.delete(client.playerId);
    client.socket?.close(1000, 'left');
    this.cancelCountdown(room, 'leave');
    room.lobbyRevision++;
    this.broadcastLobby(room);
    this.broadcastPeers(room);
    if (room.players.length === 0) {
      this.rooms.delete(room.code);
    }
  }

  getClient(socket: SocketLike): Client | null {
    for (const client of this.clients.values()) {
      if (client.socket === socket) return client;
    }
    return null;
  }

  private sendWithSocket(socket: SocketLike, msg: Record<string, unknown>) {
    try {
      if (this.events.onSend) this.events.onSend(socket, msg);
      else socket.send(msg);
    } catch {
      // ignore
    }
  }
}
