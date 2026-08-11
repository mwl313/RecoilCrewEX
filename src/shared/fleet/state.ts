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
import type {
  PlayerUpgradeSelection,
  TankLevelUpTransaction,
  TankRelicRevealState,
} from '../progression/progressionTypes';
import type { TankIdentityColorId } from './tankIdentity';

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
  /** C4: stable server-assigned semantic identity color. */
  identityColorId: TankIdentityColorId;
  archetypeId: string;
  controlMode: TankControlMode;
  body: TankState;
  turret: TurretState;
  /** C3: authoritative tank-owned progression (never player-owned). */
  progression: TankProgressionState;
  disabled: boolean;
  repairRemaining: number;
  relics: TankRelicState;
  rewardGuard: RewardGuardState;
}

/**
 * C3: authoritative per-tank progression. Split occupants share this state;
 * `sourceTankId` determines XP/build ownership. Player state mirrors the
 * assigned tank for statistics/HUD only.
 */
export interface TankProgressionState {
  tankId: TankId;
  level: number;
  currentXp: number;
  xpForNextLevel: number;
  totalXpCollected: number;
  pendingLevelUps: number;
  levelUpOffersCompleted: number;
  /** C3-B: one active tank level transaction (solo offer or paired split). */
  activeLevelUp: TankLevelUpTransaction | null;
  /** F3: one bounded passive relic reveal (never blocks gameplay). */
  activeRelicReveal: TankRelicRevealState | null;
  upgradeSummary: Array<{ statId: string; additiveTotal: number; multiplierProduct: number; effectCount: number }>;
  upgradeHistory: Array<{ offerId: string; level: number; role: 'driver' | 'gunner' | 'solo'; cardId: string; statId: string; operation: 'add' | 'multiply'; value: number }>;
}

export function createTankProgression(tankId: TankId): TankProgressionState {
  return {
    tankId,
    level: 1,
    currentXp: 0,
    xpForNextLevel: 20,
    totalXpCollected: 0,
    pendingLevelUps: 0,
    levelUpOffersCompleted: 0,
    activeLevelUp: null,
    activeRelicReveal: null,
    upgradeSummary: [],
    upgradeHistory: [],
  };
}

export interface FleetPlayerMatchState {
  playerId: PlayerId;
  connected: boolean;
  assignment: PlayerAssignment;
  /**
   * C3 compatibility projection: mirrors the assigned tank's authoritative
   * progression for legacy HUD/tests. Never written as authoritative state.
   */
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
