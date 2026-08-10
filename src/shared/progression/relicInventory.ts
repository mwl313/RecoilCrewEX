import type { RelicDefinition } from '../content/schemas/progression';
import type { MatchState } from '../types';
import type { TankRelicState } from '../fleet/state';
import type { RelicAcquireResult } from './progressionTypes';

/**
 * Relic inventory with stacks and unique acquisition guards. Capabilities
 * are granted once through the source-safe CapabilitySystem.
 */
export class RelicInventory {
  constructor(
    private readonly state: MatchState,
    private readonly grantCapability: (capabilityId: string, sourceId: string) => void,
    private readonly tank?: { relics: TankRelicState },
  ) {}

  has(relicId: string): boolean {
    return this.getStack(relicId) > 0;
  }

  getStack(relicId: string): number {
    if (this.tank) return this.tank.relics.stacks[relicId] ?? 0;
    return this.state.teamProgression.relicStacks[relicId] ?? 0;
  }

  canAcquire(relic: RelicDefinition): boolean {
    const maximumStacks = relic.stackPolicy === 'unique'
      ? 1
      : (relic.maximumStacks ?? Number.POSITIVE_INFINITY);
    return this.getStack(relic.id) < maximumStacks;
  }

  add(relic: RelicDefinition): RelicAcquireResult {
    const stacks = this.tank
      ? this.tank.relics.stacks
      : this.state.teamProgression.relicStacks;
    const current = stacks[relic.id] ?? 0;
    if (!this.canAcquire(relic)) {
      return {
        relicId: relic.id,
        stackCount: current,
        duplicateConverted: false,
        replacementXp: 0,
        capabilityGranted: false,
      };
    }
    stacks[relic.id] = current + 1;
    const acquisitionOrder = this.tank
      ? (this.tank.relics.acquisitionOrder ??= [])
      : (this.state.teamProgression.relicAcquisitionOrder ??= []);
    if (current === 0 && !acquisitionOrder.includes(relic.id)) {
      acquisitionOrder.push(relic.id);
    }
    let capabilityGranted = false;
    if (relic.capabilityId && current === 0) {
      this.grantCapability(relic.capabilityId, `relic:${relic.id}`);
      capabilityGranted = true;
    }
    return {
      relicId: relic.id,
      stackCount: stacks[relic.id],
      duplicateConverted: false,
      replacementXp: 0,
      capabilityGranted,
    };
  }
}
