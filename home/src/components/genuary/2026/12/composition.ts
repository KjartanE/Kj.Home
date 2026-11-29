import * as THREE from "three";
import type { PortProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

/*
 * Genuary 2026, day 12, "Boxes only": 51 by 51 by 51 wireframe boxes in a cube, every one but the pink one at its
 * centre merged into a single geometry, turning slowly while the camera closes in on the centre. Ported from the
 * January sketch as written, drawn as three.js 0.147 drew it then (colours used as written). January's orbit controls
 * are left out: its camera was set afresh every frame, so they never moved it.
 */

export const JANUARY = {
  boxesPerLine: 51,
  spacing: 0.1,
  boxSize: 0.008,
  lineColor: 0xffffff,
  centerColor: 0xff3366,
  backgroundColor: 0x0a0a12,
  rotationSpeed: 0.1,
  zoomSpeed: 0.2,
  zoomStart: 2.0,
  zoomEnd: 0.0
};

export const SETTINGS: PortSettings = { dimensions: [2048, 2048], animate: true };

const CORNERS = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1]
];
const EDGES = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
  [4, 5],
  [5, 6],
  [6, 7],
  [7, 4],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7]
];

/** Every box's twelve edges as line segments in one geometry, all but the centre box's. */
export function createMergedEdgeGeometry(boxesPerLine: number, spacing: number, boxSize: number): THREE.BufferGeometry {
  const offset = ((boxesPerLine - 1) * spacing) / 2;
  const centerIndex = Math.floor(boxesPerLine / 2);
  const positions = new Float32Array((boxesPerLine ** 3 - 1) * 24 * 3);
  const h = boxSize / 2;
  let i = 0;
  for (let x = 0; x < boxesPerLine; x++)
    for (let y = 0; y < boxesPerLine; y++)
      for (let z = 0; z < boxesPerLine; z++) {
        if (x === centerIndex && y === centerIndex && z === centerIndex) continue;
        const cx = x * spacing - offset;
        const cy = y * spacing - offset;
        const cz = z * spacing - offset;
        for (const [a, b] of EDGES)
          for (const corner of [CORNERS[a], CORNERS[b]]) {
            positions[i++] = corner[0] * h + cx;
            positions[i++] = corner[1] * h + cy;
            positions[i++] = corner[2] * h + cz;
          }
      }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return geometry;
}

/** How far the camera is from the centre `time` seconds in: closing in from twice the grid's size, ever more slowly. */
export function cameraDistance(time: number): number {
  const gridSize = JANUARY.boxesPerLine * JANUARY.spacing;
  const start = gridSize * JANUARY.zoomStart;
  const end = gridSize * JANUARY.zoomEnd;
  return start + (end - start) * (1 - Math.exp(-time * JANUARY.zoomSpeed));
}

/** January's sketch. */
export function sketch(): PortSketch<PortProps> {
  return ({ canvas }) => {
    THREE.ColorManagement.enabled = false;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setClearColor(JANUARY.backgroundColor, 1);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.001, 100);
    const direction = new THREE.Vector3(1.2, 0.9, 1.5).normalize();
    const origin = new THREE.Vector3();
    const scene = new THREE.Scene();
    const edgeGeometry = createMergedEdgeGeometry(JANUARY.boxesPerLine, JANUARY.spacing, JANUARY.boxSize);
    const lineMaterial = new THREE.LineBasicMaterial({ color: JANUARY.lineColor });
    const cubeGrid = new THREE.LineSegments(edgeGeometry, lineMaterial);
    scene.add(cubeGrid);
    const centerBox = new THREE.BoxGeometry(JANUARY.boxSize, JANUARY.boxSize, JANUARY.boxSize);
    const centerEdges = new THREE.EdgesGeometry(centerBox);
    centerBox.dispose();
    const centerMaterial = new THREE.LineBasicMaterial({ color: JANUARY.centerColor });
    cubeGrid.add(new THREE.LineSegments(centerEdges, centerMaterial));
    THREE.ColorManagement.enabled = true;
    return {
      resize({ pixelRatio, viewportWidth, viewportHeight }) {
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(viewportWidth, viewportHeight, false);
        camera.aspect = viewportWidth / viewportHeight;
        camera.updateProjectionMatrix();
      },
      render({ time }) {
        cubeGrid.rotation.y = time * JANUARY.rotationSpeed;
        cubeGrid.rotation.x = Math.sin(time * 0.3) * 0.2;
        camera.position.copy(direction).multiplyScalar(cameraDistance(time));
        camera.lookAt(origin);
        renderer.render(scene, camera);
      },
      unload() {
        edgeGeometry.dispose();
        lineMaterial.dispose();
        centerEdges.dispose();
        centerMaterial.dispose();
        renderer.dispose();
      }
    };
  };
}
