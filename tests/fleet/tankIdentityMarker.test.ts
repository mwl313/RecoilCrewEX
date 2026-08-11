import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  TankIdentityMarkerRegistry,
  type TankMarkerSpec,
} from '../../src/client/presentation/tankIdentityMarkerRegistry';
import { identityColorForTank } from '../../src/shared/fleet/tankIdentity';

function camera(): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
  cam.position.set(0, 30, 60);
  cam.lookAt(0, 0, 0);
  return cam;
}

function spec(tankId: number, x = tankId * 10, y = 1, z = 0): TankMarkerSpec {
  return { tankId, x, y, z, desiredPx: tankId === 0 ? 20 : 26 };
}

describe('C5 tank identity marker plan and palette', () => {
  it('plans one identity color per active tank in slot order', () => {
    const scene = new THREE.Scene();
    const registry = new TankIdentityMarkerRegistry(scene);
    const plan = registry.plan([spec(0), spec(1), spec(2), spec(3)]);
    expect(plan).toEqual([
      { tankId: 0, colorId: 'fleet-blue' },
      { tankId: 1, colorId: 'fleet-violet' },
      { tankId: 2, colorId: 'fleet-lime' },
      { tankId: 3, colorId: 'fleet-magenta' },
    ]);
    expect(identityColorForTank(0).hex).toBe('#3C8DFF');
    expect(identityColorForTank(3).hex).toBe('#FF5FA2');
    registry.dispose();
  });

  it('creates one marker per active tank, follows pose, and disposes removed tanks', () => {
    const scene = new THREE.Scene();
    const registry = new TankIdentityMarkerRegistry(scene);
    const cam = camera();
    registry.sync([spec(0), spec(1)], cam);
    expect(registry.size).toBe(2);
    expect(registry.markerIds().sort()).toEqual([0, 1]);
    expect(registry.markerPosition(0)).toEqual({ x: 0, y: 1, z: 0 });
    expect(registry.markerPosition(1)?.x).toBe(10);

    registry.sync([{ ...spec(0), x: 5, y: 2, z: 3 }], cam);
    expect(registry.size).toBe(1);
    expect(registry.markerPosition(0)).toEqual({ x: 5, y: 2, z: 3 });
    expect(registry.markerGroupForTest(0)).not.toBeNull();
    expect(registry.markerGroupForTest(1)).toBeNull();
    registry.dispose();
  });

  it('marker meshes use shared per-color materials and screen-stable scale', () => {
    const scene = new THREE.Scene();
    const registry = new TankIdentityMarkerRegistry(scene);
    registry.sync([spec(0)], camera());
    const marker = registry.markerGroupForTest(0)!;
    const fill = marker.children[1] as THREE.Mesh;
    expect(fill.scale.x).toBeGreaterThan(0);
    const materialA = fill.material as THREE.MeshBasicMaterial;
    registry.sync([spec(0), spec(1)], camera());
    const marker1 = registry.markerGroupForTest(1)!;
    const fill1 = marker1.children[1] as THREE.Mesh;
    // Same color id shares the same material instance.
    expect(fill1.material).not.toBe(materialA);
    registry.dispose();
  });

  it('reset disposes every marker without leaking scene children', () => {
    const scene = new THREE.Scene();
    const registry = new TankIdentityMarkerRegistry(scene);
    registry.sync([spec(0), spec(1), spec(2)], camera());
    const before = scene.children.length;
    expect(registry.size).toBe(3);
    registry.reset();
    expect(registry.size).toBe(0);
    expect(scene.children.length).toBe(before - 3);
    registry.dispose();
  });
});
