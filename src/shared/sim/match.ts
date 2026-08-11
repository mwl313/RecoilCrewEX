import type { GameConfig } from '../config';
import type { ArenaWorld } from './arenaWorld';
import type { ContentPack } from '../content/contentPack';
import type {
  DriverInput,
  EnemyState,
  EnemyType,
  GunnerInput,
  MatchConfig,
  MatchResults,
  MatchState,
  ModifierId,
  Role,
  SimEvent,
} from '../types';
import type { PlayerAssignment, PlayerId, TankId } from '../fleet/ownership';
import { MatchRuntime } from './matchRuntime';

export { MatchRuntime } from './matchRuntime';

/**
 * Legacy Match facade. All current callers (server rooms, Single Player, tests,
 * the Phase 0 golden fixture) keep using this API; the implementation now
 * lives in MatchRuntime with immutable per-match rules and extracted
 * systems. When a content pack is provided, rules resolve from validated
 * JSON; otherwise they resolve from legacy constants with identical values.
 */
export class Match {
  readonly runtime: MatchRuntime;

  constructor(
    matchId: string,
    modifier: ModifierId = 'none',
    pack?: ContentPack,
    world?: ArenaWorld,
    modeId?: string,
    assignments?: PlayerAssignment[],
    archetypeIds?: Map<TankId, string>,
  ) {
    this.runtime = pack
      ? world
        ? MatchRuntime.fromContentPackWithWorld(pack, matchId, world, modifier, modeId, assignments, archetypeIds)
        : MatchRuntime.fromContentPack(pack, matchId, modifier, modeId, assignments, archetypeIds)
      : new MatchRuntime(matchId, modifier, undefined, undefined, world, undefined, assignments, archetypeIds);
  }

  get state(): MatchState {
    return this.runtime.state;
  }

  get cfg(): GameConfig {
    return this.runtime.cfg;
  }

  get mcfg(): MatchConfig {
    return this.runtime.mcfg;
  }

  get rules() {
    return this.runtime.rules;
  }

  get events(): SimEvent[] {
    return this.runtime.events;
  }

  get results(): MatchResults | null {
    return this.runtime.results;
  }

  takeEvents(): SimEvent[] {
    return this.runtime.takeEvents();
  }

  setDriverInput(
    input: DriverInput,
    seq?: number,
    owner?: { playerId?: PlayerId },
    tankId?: TankId,
  ): void {
    this.runtime.setDriverInput(input, seq, owner, tankId);
  }

  setGunnerInput(
    input: GunnerInput,
    seq?: number,
    owner?: { playerId?: PlayerId },
    tankId?: TankId,
  ): void {
    this.runtime.setGunnerInput(input, seq, owner, tankId);
  }

  applyGunnerAction(
    action: Parameters<typeof this.runtime.applyGunnerAction>[0],
    seq?: number,
    aim?: { aimYaw?: number; aimPitch?: number },
    owner?: { playerId?: PlayerId },
    tankId?: TankId,
  ): { accepted: boolean; reason?: string } {
    return this.runtime.applyGunnerAction(action, seq, aim, owner, tankId);
  }

  getTankId(): TankId {
    return this.runtime.getTankId();
  }

  getAssignments(): PlayerAssignment[] {
    return this.runtime.getAssignments();
  }

  assignmentForPlayer(playerId: PlayerId): PlayerAssignment | null {
    return this.runtime.assignmentForPlayer(playerId);
  }

  takeImpulseEvents() {
    return this.runtime.takeImpulseEvents();
  }

  get opState() {
    return this.runtime.opState;
  }

  getDriverInput(): DriverInput {
    return this.runtime.getDriverInput();
  }

  getGunnerInput(): GunnerInput {
    return this.runtime.getGunnerInput();
  }

  clearInputs(): void {
    this.runtime.clearInputs();
  }

  clearDriverInput(tankId?: TankId): void {
    this.runtime.clearDriverInput(tankId);
  }

  clearGunnerInput(tankId?: TankId): void {
    this.runtime.clearGunnerInput(tankId);
  }

  step(dt: number): void {
    this.runtime.step(dt);
  }

  checkProgressionTimeout(nowMs: number): boolean {
    return this.runtime.checkProgressionTimeout(nowMs);
  }

  submitProgressionSelection(
    role: 'driver' | 'gunner' | 'single',
    offerId: string,
    cardIndex: number,
  ): { accepted: boolean; reason?: string } {
    return this.runtime.submitProgressionSelection(role, offerId, cardIndex);
  }

  submitPlayerProgressionSelection(
    playerId: string,
    offerId: string,
    cardIndex: number,
  ): { accepted: boolean; reason?: string } {
    return this.runtime.submitPlayerProgressionSelection(playerId, offerId, cardIndex);
  }

  submitTankProgressionSelection(
    tankId: TankId,
    station: 'solo' | 'driver' | 'gunner',
    offerId: string,
    cardIndex: number,
  ): { accepted: boolean; reason?: string } {
    return this.runtime.submitTankProgressionSelection(tankId, station, offerId, cardIndex);
  }

  openProgressionChest(chestId: number, nowMs: number) {
    return this.runtime.openProgressionChest(chestId, nowMs);
  }

  skipProgressionRelic(acquisitionSequence: number, nowMs: number): { accepted: boolean; reason?: string } {
    return this.runtime.skipProgressionRelic(acquisitionSequence, nowMs);
  }

  acknowledgeProgressionRelic(
    role: 'driver' | 'gunner' | 'single',
    acquisitionSequence: number,
    requiredRoles: Array<'driver' | 'gunner' | 'single'>,
    nowMs: number,
  ) {
    return this.runtime.acknowledgeProgressionRelic(role, acquisitionSequence, requiredRoles, nowMs);
  }

  refreshProgressionRelicGate(requiredRoles: Array<'driver' | 'gunner' | 'single'>, nowMs: number): boolean {
    return this.runtime.refreshProgressionRelicGate(requiredRoles, nowMs);
  }

  damageTank(amount: number, source: string, tankId?: TankId): void {
    this.runtime.damageTank(amount, source, tankId);
  }

  spawnEnemy(type: EnemyType, x?: number, z?: number): EnemyState | null {
    return this.runtime.spawnEnemy(type, x, z);
  }

  damageEnemy(enemy: EnemyState, damage: number, source: string): void {
    this.runtime.damageEnemy(enemy, damage, source);
  }

  addContribution(role: Role, points: number): void {
    this.runtime.addContribution(role, points);
  }
}
