import * as THREE from "three";

export class ThreeCleanup {
  static disposeGeometry(geometry: THREE.BufferGeometry | null) {
    if (geometry) {
      geometry.dispose();
    }
  }

  static disposeMaterial(material: THREE.Material | THREE.Material[] | null) {
    if (Array.isArray(material)) {
      material.forEach((m) => m.dispose());
    } else if (material) {
      material.dispose();
    }
  }

  static disposeObject(obj: THREE.Object3D) {
    if (!obj) return;

    // Handle children
    while (obj.children.length > 0) {
      ThreeCleanup.disposeObject(obj.children[0]);
      obj.remove(obj.children[0]);
    }

    // Dispose geometry and material(s), where the object has them (meshes, lines, points)
    const { geometry, material } = obj as Partial<Pick<THREE.Mesh, "geometry" | "material">>;
    if (geometry) {
      ThreeCleanup.disposeGeometry(geometry);
    }
    if (material) {
      ThreeCleanup.disposeMaterial(material);
    }
  }

  static disposeScene(scene: THREE.Scene) {
    scene.traverse((object) => {
      ThreeCleanup.disposeObject(object);
    });
  }

  /**
   * Releases the renderer and its WebGL context right away instead of waiting for garbage collection,
   * then removes its canvas. Browsers cap live contexts (about 16) and drop the oldest past that.
   */
  static disposeRenderer(renderer: THREE.WebGLRenderer | null) {
    if (!renderer) return;
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  }
}
