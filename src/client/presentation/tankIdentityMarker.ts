import * as THREE from 'three';
import {
  identityColorById,
  TANK_IDENTITY_COLORS,
  type TankIdentityColorId,
} from '../../shared/fleet/tankIdentity';

/**
 * C5 overhead identity marker: a downward-pointing, camera-facing triangle
 * above a tank. Geometry-based (no canvas/DOM), so unit tests run headless.
 * Materials are shared per identity color; the dark outline mesh sits behind
 * the fill mesh. `depthTest: false` keeps markers visible through geometry.
 */
const MARKER_HEIGHT_WORLD = 1.15;
const MARKER_WIDTH_WORLD = 1.0;
const OUTLINE_SCALE = 1.18;
const OUTLINE_COLOR = 0x101416;
const FADE_START_DISTANCE = 95;
const FADE_END_DISTANCE = 150;
const REDUCED_OPACITY = 0.45;

export interface TankMarkerPalette {
  fill: THREE.MeshBasicMaterial;
  outline: THREE.MeshBasicMaterial;
}

export function createMarkerGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  // Downward triangle: tip at the bottom (toward the tank).
  shape.moveTo(0, MARKER_HEIGHT_WORLD / 2);
  shape.lineTo(MARKER_WIDTH_WORLD / 2, -MARKER_HEIGHT_WORLD / 2);
  shape.lineTo(-MARKER_WIDTH_WORLD / 2, -MARKER_HEIGHT_WORLD / 2);
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

export function createTankMarkerPalettes(): ReadonlyMap<TankIdentityColorId, TankMarkerPalette> {
  const map = new Map<TankIdentityColorId, TankMarkerPalette>();
  for (const color of TANK_IDENTITY_COLORS) {
    map.set(color.id, {
      fill: new THREE.MeshBasicMaterial({
        color: color.numeric,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      outline: new THREE.MeshBasicMaterial({
        color: OUTLINE_COLOR,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    });
  }
  return map;
}

export function disposeMarkerPalettes(palettes: ReadonlyMap<TankIdentityColorId, TankMarkerPalette>): void {
  for (const palette of palettes.values()) {
    palette.fill.dispose();
    palette.outline.dispose();
  }
}

export class TankIdentityMarker {
  readonly group = new THREE.Group();
  readonly tankId: number;
  private readonly fill: THREE.Mesh;
  private readonly outline: THREE.Mesh;
  private readonly palette: TankMarkerPalette;

  constructor(
    tankId: number,
    colorId: TankIdentityColorId,
    geometry: THREE.ShapeGeometry,
    palettes: ReadonlyMap<TankIdentityColorId, TankMarkerPalette>,
  ) {
    this.tankId = tankId;
    this.palette = palettes.get(colorId) ?? palettes.get('fleet-blue')!;
    this.outline = new THREE.Mesh(geometry, this.palette.outline);
    this.outline.scale.setScalar(OUTLINE_SCALE);
    this.fill = new THREE.Mesh(geometry, this.palette.fill);
    this.fill.scale.setScalar(1);
    this.group.add(this.outline);
    this.group.add(this.fill);
  }

  setPose(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z);
  }

  /**
   * Camera-facing, screen-stable sizing and distance fade.
   * `desiredPx` is the on-screen triangle height in CSS pixels.
   */
  updateScreen(
    camera: THREE.Camera,
    desiredPx: number,
    reduced = false,
    viewportHeightPx = 1080,
  ): void {
    this.group.lookAt(camera.position);
    const distance = Math.max(0.001, this.group.position.distanceTo(camera.position));
    const fov = (camera as THREE.PerspectiveCamera).isPerspectiveCamera
      ? (camera as THREE.PerspectiveCamera).getEffectiveFOV()
      : 60;
    const fovRad = THREE.MathUtils.degToRad(fov);
    // World height that projects to `desiredPx` at `distance`.
    const worldHeight = (2 * distance * Math.tan(fovRad / 2) * desiredPx) / viewportHeightPx;
    this.fill.scale.set(
      MARKER_WIDTH_WORLD / MARKER_HEIGHT_WORLD,
      1,
      MARKER_WIDTH_WORLD / MARKER_HEIGHT_WORLD,
    );
    this.fill.scale.multiplyScalar(worldHeight / MARKER_HEIGHT_WORLD);
    this.outline.scale.copy(this.fill.scale).multiplyScalar(OUTLINE_SCALE);
    const fade = THREE.MathUtils.clamp(
      1 - (distance - FADE_START_DISTANCE) / (FADE_END_DISTANCE - FADE_START_DISTANCE),
      0,
      1,
    );
    const opacity = 0.95 * fade * (reduced ? REDUCED_OPACITY : 1);
    this.palette.fill.opacity = opacity;
    this.palette.outline.opacity = opacity;
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
  }
}
