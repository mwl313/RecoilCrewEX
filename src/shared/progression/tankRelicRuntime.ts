/**
 * F2: tank-local relic runtime state.
 *
 * The handler registry is shared and stateless; mutable state (capabilities
 * and once tokens) belongs to the owning tank. Enemy debuffs live in the
 * registry keyed by (enemy, sourceTankId, effect) so two tanks never
 * overwrite one another.
 */
import type { TankId } from '../fleet/ownership';

/** Per-tank vehicle capability state (match defaults + relic grants). */
export class TankCapabilityState {
  private readonly granted = new Map<string, string>();

  constructor(defaults: readonly string[] = []) {
    for (const id of defaults) this.granted.set(id, 'mode');
  }

  has(id: string): boolean {
    return this.granted.has(id);
  }

  grant(id: string, source: string): void {
    this.granted.set(id, source);
  }

  revokeSource(source: string): void {
    for (const [id, owner] of [...this.granted]) {
      if (owner === source) this.granted.delete(id);
    }
  }

  debugSources(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const [id, owner] of this.granted) {
      out[id] = [owner];
    }
    return out;
  }
}

/** F2: one tank-owned relic runtime (inventory lives on TankEntityState). */
export interface TankRelicRuntime {
  tankId: TankId;
  capabilities: TankCapabilityState;
  onceTokens: Set<string>;
}

export function createTankRelicRuntime(
  tankId: TankId,
  defaultCapabilities: readonly string[] = [],
): TankRelicRuntime {
  return {
    tankId,
    capabilities: new TankCapabilityState(defaultCapabilities),
    onceTokens: new Set(),
  };
}
