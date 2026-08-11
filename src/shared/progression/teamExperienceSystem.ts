import type { LevelCurveDefinition } from '../content/schemas/progression';
import type { MatchState } from '../types';
import { applyXp } from './levelCurve';
import type { ProgressionTelemetry } from './progressionTelemetry';
import type { PlayerId, TankId } from '../fleet/ownership';

/**
 * Authoritative team experience. XP is team-shared; each crossed threshold
 * increments the pending level-up queue.
 */
export class TeamExperienceSystem {
  constructor(
    private readonly state: MatchState,
    private readonly curve: LevelCurveDefinition,
    private readonly xpMultiplier: () => number,
    private readonly telemetry: ProgressionTelemetry,
  ) {}

  addXp(rawAmount: number): { gained: number; levelUps: number } {
    if (this.state.phase !== 'running') return { gained: 0, levelUps: 0 };
    const prog = this.state.teamProgression;
    if (prog.level >= (this.curve.maximumLevel ?? Infinity)) return { gained: 0, levelUps: 0 };
    const gained = Math.max(0, Math.round(rawAmount * this.xpMultiplier()));
    if (gained <= 0) return { gained: 0, levelUps: 0 };
    const before = prog.level;
    const result = applyXp(this.curve, prog.level, prog.currentXp, gained);
    prog.level = result.level;
    prog.currentXp = result.currentXp;
    prog.xpForNextLevel = result.xpForNextLevel;
    prog.pendingLevelUps += result.pendingLevelUps;
    prog.totalXpCollected += gained;
    this.telemetry.xpCollectedPerMinute += gained;
    if (result.level > before) this.telemetry.levelUpTimes.push(this.state.time);
    return { gained, levelUps: result.pendingLevelUps };
  }

  consumeLevelUp(): boolean {
    if (this.state.teamProgression.pendingLevelUps <= 0) return false;
    this.state.teamProgression.pendingLevelUps--;
    return true;
  }

  /**
   * C3: authoritative per-tank XP. Split occupants share the same record;
   * player state mirrors the assigned tank for statistics/HUD only.
   */
  addTankXp(tankId: TankId, rawAmount: number): { gained: number; levelUps: number } {
    if (this.state.phase !== 'running') return { gained: 0, levelUps: 0 };
    const entity = this.state.fleet.tanks.find((t) => t.id === tankId);
    if (!entity) return { gained: 0, levelUps: 0 };
    const prog = entity.progression;
    if (prog.level >= (this.curve.maximumLevel ?? Infinity)) return { gained: 0, levelUps: 0 };
    const gained = Math.max(0, Math.round(rawAmount * this.xpMultiplier()));
    if (gained <= 0) return { gained: 0, levelUps: 0 };
    const before = prog.level;
    const result = applyXp(this.curve, prog.level, prog.currentXp, gained);
    prog.level = result.level;
    prog.currentXp = result.currentXp;
    prog.xpForNextLevel = result.xpForNextLevel;
    prog.pendingLevelUps += result.pendingLevelUps;
    prog.totalXpCollected += gained;
    this.telemetry.xpCollectedPerMinute += gained;
    if (result.level > before) this.telemetry.levelUpTimes.push(this.state.time);
    return { gained, levelUps: result.pendingLevelUps };
  }

  /**
   * Legacy adapter: credits the player's assigned tank. Retained only for
   * old call sites/tests; authoritative XP is tank-owned.
   */
  addPlayerXp(playerId: PlayerId, rawAmount: number): { gained: number; levelUps: number } {
    const assignment = this.state.fleet.players.find((p) => p.playerId === playerId)?.assignment;
    if (!assignment) return { gained: 0, levelUps: 0 };
    return this.addTankXp(assignment.tankId, rawAmount);
  }
}
