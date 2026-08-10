/**
 * Authoritative fleet state model (Fleet Expansion M02).
 *
 * One authoritative match owns a `FleetMatchState` collection. During M02 the
 * collection contains exactly one compatibility tank, and `MatchState.tank` /
 * `MatchState.turret` remain as documented temporary projections of
 * `fleet.tanks[0].body` / `.turret` (same object identity in local/server
 * runtimes; value-identical after snapshot hydration).
 *
 * Tank ids are stable semantic identities; array position is never identity.
 */
import type { PlayerAssignment, PlayerId, TankControlMode, TankId } from './ownership';
import type { TankState, TurretState } from '../types';

/** Tank-scoped relic inventory (fully owned per tank from M09 onward). */
export interface TankRelicState {
  stacks: Record<string, number>;
  acquisitionOrder: string[];
  acquisitionSequence: number;
}

/** Bounded, server-authoritative reward protection state. */
export interface RewardGuardState {
  active: boolean;
  startedAt: number;
  expiresAt: number;
  rearmAt: number;
  source: 'levelUp' | 'relic' | null;
}

export interface TankEntityState {
  id: TankId;
  archetypeId: string;
  controlMode: TankControlMode;
  body: TankState;
  turret: TurretState;
  disabled: boolean;
  repairRemaining: number;
  relics: TankRelicState;
  rewardGuard: RewardGuardState;
}

export interface FleetPlayerMatchState {
  playerId: PlayerId;
  connected: boolean;
  assignment: PlayerAssignment;
}

export interface FleetMatchState {
  tanks: TankEntityState[];
  players: FleetPlayerMatchState[];
  assignments: PlayerAssignment[];
}

export function createRewardGuardState(): RewardGuardState {
  return { active: false, startedAt: 0, expiresAt: 0, rearmAt: 0, source: null };
}

export function createTankRelicState(
  stacks: Record<string, number> = {},
  acquisitionOrder: string[] = [],
  acquisitionSequence = 0,
): TankRelicState {
  return { stacks, acquisitionOrder, acquisitionSequence };
}
