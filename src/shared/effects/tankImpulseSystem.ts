import { recordOp, type NetcodeOpState } from '../sim/opLog';
import type { SystemContext } from '../sim/systems/systemContext';
import type { TankId } from '../fleet/ownership';
import { assertTankExists, tankBodyByIdOrNull } from '../fleet/combat';

export type TankImpulseSource = 'recoil' | 'cannon' | 'mg' | 'external';

/**
 * Typed wire payload for an exact tank impulse. Clients apply this once
 * locally and replay it on reconcile using `opSeq`; they never re-derive
 * recoil from the snapshot.
 */
export interface TankImpulseWire {
  impulseSeq: number;
  opSeq: number;
  simulationTick: number;
  source: TankImpulseSource;
  sourceId: string;
  kind: string;
  /** Stable owning tank id (fleet M04). */
  tankId: TankId;
  sourceActionSeq?: number;
  deltaVx: number;
  deltaVy: number;
  deltaVz: number;
  deltaYawVel: number;
  deltaRoll: number;
}

/**
 * Authoritative impulse spec (arcade movement): a 3D direction, magnitude,
 * vertical scale, yaw/roll impulses, optional launch threshold and
 * horizontal speed cap. The system normalizes the direction, computes the
 * exact applied deltas, applies them once, and emits the typed wire event.
 */
export interface TankImpulseSpec {
  sourceId: string;
  kind: string;
  direction: { x: number; y: number; z: number };
  magnitude: number;
  yawImpulse: number;
  rollImpulse: number;
  verticalScale: number;
  horizontalSpeedCap?: number;
  launchThreshold?: number;
  sourceActionSeq?: number;
  /** Stable owning tank id (mandatory C1). */
  tankId: TankId;
}

/**
 * Authoritative tank impulse system. Applies the exact deltas once,
 * increments `impulseSeq`, records the unified op, and emits a typed wire
 * impulse. The impulse queue is drained by the room and broadcast as a
 * dedicated `tankImpulse` message so clients never double-apply recoil.
 */
export class TankImpulseSystem {
  constructor(private readonly ctx: SystemContext) {}

  apply(spec: TankImpulseSpec): TankImpulseWire {
    const opState: NetcodeOpState = this.ctx.opState;
    assertTankExists(this.ctx, spec.tankId);
    const t = tankBodyByIdOrNull(this.ctx, spec.tankId);
    if (!t) throw new Error(`impulse targets missing tank ${String(spec.tankId)}`);
    const len = Math.hypot(spec.direction.x, spec.direction.y, spec.direction.z) || 1;
    const dx = spec.direction.x / len;
    const dy = spec.direction.y / len;
    const dz = spec.direction.z / len;
    const deltaVx = dx * spec.magnitude;
    const deltaVy = dy * spec.magnitude * spec.verticalScale;
    const deltaVz = dz * spec.magnitude;
    const deltaYawVel = spec.yawImpulse;
    const deltaRoll = spec.rollImpulse;
    t.vx += deltaVx;
    t.vy += deltaVy;
    t.vz += deltaVz;
    t.yawVel += deltaYawVel;
    t.roll = Math.max(-1.4, Math.min(1.4, t.roll + deltaRoll));
    // Ground launch: a strong upward impulse lifts the tank; it does not
    // snap back to terrain this tick.
    if (t.grounded && deltaVy >= (spec.launchThreshold ?? Number.POSITIVE_INFINITY)) {
      t.grounded = false;
    }
    // F5: horizontal safety cap resolves from the target tank's own rules
    // (archetype-aware); vertical velocity is never capped by this.
    const tankRules = this.ctx.fleetSystem?.getTank(spec.tankId)?.rules;
    const hardCap =
      spec.horizontalSpeedCap ??
      tankRules?.resolve('tank.hardHorizontalSpeedCap') ??
      this.ctx.rules.config.tank.hardHorizontalSpeedCap;
    if (hardCap > 0) {
      const speed = Math.hypot(t.vx, t.vz);
      if (speed > hardCap) {
        const k = hardCap / speed;
        t.vx *= k;
        t.vz *= k;
      }
    }
    const impulseSeq = ++opState.lastImpulseSeq;
    opState.perTankImpulseSeq.set(spec.tankId, impulseSeq);
    const ownership = this.ctx.ownershipFor(spec.tankId);
    const opSeq = recordOp(opState, 'i', impulseSeq, {
      tankId: spec.tankId,
      playerId:
        ownership.gunnerPlayerId ?? ownership.driverPlayerId ?? null,
    });
    const wire: TankImpulseWire = {
      impulseSeq,
      opSeq,
      simulationTick: this.ctx.simTick,
      source: (spec.kind as TankImpulseSource) || 'external',
      sourceId: spec.sourceId,
      kind: spec.kind,
      tankId: spec.tankId,
      sourceActionSeq: spec.sourceActionSeq,
      deltaVx,
      deltaVy,
      deltaVz,
      deltaYawVel,
      deltaRoll,
    };
    this.ctx.impulseEvents.push(wire);
    return wire;
  }
}
