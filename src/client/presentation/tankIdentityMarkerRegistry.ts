import * as THREE from 'three';
import { identityColorForTank, type TankIdentityColorId } from '../../shared/fleet/tankIdentity';
import {
  createMarkerGeometry,
  createTankMarkerPalettes,
  disposeMarkerPalettes,
  TankIdentityMarker,
  type TankMarkerPalette,
} from './tankIdentityMarker';

export interface TankMarkerSpec {
  tankId: number;
  x: number;
  y: number;
  z: number;
  /** On-screen triangle height in CSS pixels (local 20, remote 26). */
  desiredPx: number;
  /** Disabled/dead tanks render at reduced opacity. */
  reduced?: boolean;
}

/**
 * C5 marker registry: one camera-facing identity triangle per active tank.
 * Shared palette/materials per color; no DOM; clean disposal and reset.
 */
export class TankIdentityMarkerRegistry {
  private readonly palettes: ReadonlyMap<TankIdentityColorId, TankMarkerPalette>;
  private readonly geometry: THREE.ShapeGeometry;
  private readonly markers = new Map<number, TankIdentityMarker>();
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.geometry = createMarkerGeometry();
    this.palettes = createTankMarkerPalettes();
  }

  /**
   * Desired marker plan: one marker per spec. Returns the planned color ids
   * (unit-test seam for marker/palette coverage).
   */
  plan(specs: readonly TankMarkerSpec[]): Array<{ tankId: number; colorId: TankIdentityColorId }> {
    return specs.map((spec) => ({
      tankId: spec.tankId,
      colorId: identityColorForTank(spec.tankId).id,
    }));
  }

  sync(specs: readonly TankMarkerSpec[], camera: THREE.Camera): void {
    const wanted = new Set<number>();
    for (const spec of specs) {
      wanted.add(spec.tankId);
      let marker = this.markers.get(spec.tankId);
      if (!marker) {
        marker = new TankIdentityMarker(
          spec.tankId,
          identityColorForTank(spec.tankId).id,
          this.geometry,
          this.palettes,
        );
        this.scene.add(marker.group);
        this.markers.set(spec.tankId, marker);
      }
      marker.setPose(spec.x, spec.y, spec.z);
      marker.updateScreen(camera, spec.desiredPx, spec.reduced);
    }
    for (const [id, marker] of [...this.markers]) {
      if (wanted.has(id)) continue;
      marker.dispose(this.scene);
      this.markers.delete(id);
    }
  }

  get size(): number {
    return this.markers.size;
  }

  markerIds(): number[] {
    return [...this.markers.keys()];
  }

  /** Current world pose of a live marker (test/diagnostics). */
  markerPosition(tankId: number): { x: number; y: number; z: number } | null {
    const marker = this.markers.get(tankId);
    if (!marker) return null;
    return {
      x: marker.group.position.x,
      y: marker.group.position.y,
      z: marker.group.position.z,
    };
  }

  /** Group of a live marker (test seam). */
  markerGroupForTest(tankId: number): THREE.Group | null {
    return this.markers.get(tankId)?.group ?? null;
  }

  reset(): void {
    for (const marker of this.markers.values()) marker.dispose(this.scene);
    this.markers.clear();
  }

  dispose(): void {
    this.reset();
    this.geometry.dispose();
    disposeMarkerPalettes(this.palettes);
  }
}
