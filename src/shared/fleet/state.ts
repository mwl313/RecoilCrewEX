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
import type { PlayerUpgradeSelection } from '../progression/progressionTypes';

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
  /** M07: personal XP/level progression (never shared across the fleet). */
  progression: PlayerProgressionState;
}

/** Personal progression (design 18.1). Upgrade fields land with M08. */
export interface PlayerProgressionState {
  playerId: PlayerId;
  level: number;
  currentXp: number;
  xpForNextLevel: number;
  totalXpCollected: number;
  pendingLevelUps: number;
  levelUpOffersCompleted: number;
  /** M08: live personal upgrade offer (never pauses the match). */
  activeUpgradeSelection?: PlayerUpgradeSelection;
  upgradeSummary: Array<{ statId: string; additiveTotal: number; multiplierProduct: number; effectCount: number }>;
}

export function createPlayerProgression(playerId: PlayerId): PlayerProgressionState {
  return {
    playerId,
    level: 1,
    currentXp: 0,
    xpForNextLevel: 20,
    totalXpCollected: 0,
    pendingLevelUps: 0,
    levelUpOffersCompleted: 0,
    upgradeSummary: [],
  };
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
