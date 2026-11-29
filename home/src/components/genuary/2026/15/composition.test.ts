import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { createModel } from "./composition";

describe("Day 15's invisible object", () => {
  test("kj, centred where the logo was and three units on its longest side, as January sized its model", () => {
    const model = createModel();
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    expect(Math.max(size.x, size.y, size.z)).toBeCloseTo(3, 9);
    expect(center.length()).toBeCloseTo(0, 9);
  });

  test("every part casts a shadow but draws nothing itself", () => {
    const meshes: THREE.Mesh[] = [];
    createModel().traverse((child) => {
      if ((child as THREE.Mesh).isMesh) meshes.push(child as THREE.Mesh);
    });
    expect(meshes.length).toBeGreaterThanOrEqual(5);
    for (const mesh of meshes) {
      expect(mesh.castShadow).toBe(true);
      expect((mesh.material as THREE.Material).colorWrite).toBe(false);
    }
  });
});
