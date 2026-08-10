import type { LobbyPlayerInternal, StartEligibilityReason } from './lobbyTypes';
import type { FleetLobbyView } from '../fleet/lobby';
import { validateFleetLobby } from '../fleet/lobby';

export interface LobbyEligibilityInput {
  players: readonly LobbyPlayerInternal[];
  contentAvailable: boolean;
  roleSwapPending?: boolean;
  fleet?: FleetLobbyView | null;
}

export function computeStartEligibility(
  input: LobbyEligibilityInput,
): { eligible: boolean; reason: StartEligibilityReason } {
  const connected = input.players.filter((p) => p.connected);
  if (input.players.length < 1) return { eligible: false, reason: 'waiting_for_player' };
  if (!input.fleet && input.players.length < 2) return { eligible: false, reason: 'waiting_for_player' };
  if (input.players.some((p) => !p.connected)) return { eligible: false, reason: 'player_disconnected' };
  if (input.roleSwapPending) return { eligible: false, reason: 'role_swap_pending' };
  if (input.fleet) {
    const fleetValidation = validateFleetLobby(
      input.fleet,
      connected.map((p) => ({ playerId: p.playerId, connected: true })),
    );
    if (!fleetValidation.valid) return { eligible: false, reason: 'invalid_fleet' };
    const assigned = connected.filter((p) => p.tankId !== null && p.station !== null);
    if (assigned.length < connected.length) return { eligible: false, reason: 'fleet_not_full' };
    const requiredStations = input.fleet.tanks.reduce(
      (sum, tank) => sum + tank.stations.length,
      0,
    );
    if (assigned.length !== requiredStations) return { eligible: false, reason: 'fleet_not_full' };
  } else {
    const drivers = connected.filter((p) => p.seat === 'driver');
    const gunners = connected.filter((p) => p.seat === 'gunner');
    if (drivers.length !== 1 || gunners.length !== 1) return { eligible: false, reason: 'invalid_seats' };
  }
  if (connected.some((p) => !p.ready)) return { eligible: false, reason: 'player_not_ready' };
  if (!input.contentAvailable) return { eligible: false, reason: 'content_unavailable' };
  return { eligible: true, reason: 'eligible' };
}
