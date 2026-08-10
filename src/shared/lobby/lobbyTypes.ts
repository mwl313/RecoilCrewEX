/** Generic Lobby V2 state (Shared Tank first release only). */

export type CrewSeat = 'driver' | 'gunner';

export type LobbyGameplayType = 'sharedTank' | 'fleet';

export type LobbyPhase = 'lobby' | 'countdown';

export type StartEligibilityReason =
  | 'eligible'
  | 'waiting_for_player'
  | 'invalid_seats'
  | 'role_swap_pending'
  | 'player_not_ready'
  | 'player_disconnected'
  | 'content_unavailable'
  | 'invalid_fleet'
  | 'fleet_not_full';

export interface LobbyPlayerInternal {
  playerId: string;
  sessionId: string;
  displayName: string;
  connected: boolean;
  reconnectDeadlineWallMs: number | null;
  seat: CrewSeat;
  /** Fleet M05: assigned tank id (null while unassigned). */
  tankId: number | null;
  /** Fleet M05: assigned station (null while unassigned). */
  station: 'solo' | 'driver' | 'gunner' | null;
  ready: boolean;
  joinedSequence: number;
}

export interface LobbyPlayerView {
  playerId: string;
  displayName: string;
  connected: boolean;
  reconnecting: boolean;
  seat: CrewSeat;
  /** Fleet M05: assigned tank id (null while unassigned). */
  tankId: number | null;
  /** Fleet M05: assigned station (null while unassigned). */
  station: 'solo' | 'driver' | 'gunner' | null;
  ready: boolean;
}

export interface LobbyRoleSwapView {
  requestId: number;
  requestedByPlayerId: string;
  targetPlayerId: string;
  requestedBySeat: CrewSeat;
  requestedSeat: CrewSeat;
  /** Fleet M05: stations/tanks being exchanged. */
  requestedByTankId: number | null;
  requestedByStation: 'solo' | 'driver' | 'gunner' | null;
  requestedTankId: number | null;
  requestedStation: 'solo' | 'driver' | 'gunner' | null;
}

export interface ClientLobbyState {
  revision: number;
  roomCode: string;
  phase: LobbyPhase;
  hostPlayerId: string;
  players: LobbyPlayerView[];
  settings: {
    gameplayType: LobbyGameplayType;
    modeId: string;
  };
  countdownEndsAtWallMs: number | null;
  startEligibility: {
    eligible: boolean;
    reason: StartEligibilityReason;
  };
  roleSwap: LobbyRoleSwapView | null;
  /** Fleet M05: authoritative fleet layout view. */
  fleet: import('../fleet/lobby').FleetLobbyView;
}

export interface LobbyChatMessage {
  messageId: number;
  playerId: string;
  displayName: string;
  text: string;
  sentAtWallMs: number;
}

export interface SharedTankStartAssignment {
  driver: unknown;
  gunner: unknown;
}

export const LOBBY_MAX_PLAYERS = 4;
export const LOBBY_CHAT_MAX_MESSAGES = 30;
export const LOBBY_CHAT_MAX_CODE_POINTS = 200;
export const LOBBY_CHAT_BURST = 4;
export const LOBBY_CHAT_REFILL_SECONDS = 2;
export const LOBBY_COUNTDOWN_SECONDS = 3.4;
