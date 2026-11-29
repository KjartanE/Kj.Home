import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { PortProps, PortSettings, PortSketch } from "@/components/genuary/port/PortCanvas";

/*
 * Genuary 2026, day 15, "Create an invisible object where only the shadows can be seen": a white room lit by a red,
 * a green and a blue light, and turning in it an object that draws nothing, seen only by its three coloured shadows.
 * Ported from the January sketch, drawn as three.js 0.147 drew it then (colours used as written, lights at their old
 * strength). January's object was Nintendo's 64 logo; here it is Kjartan's initials, kj, built from blocks, so nothing
 * of Nintendo's is served.
 */

export const SETTINGS: PortSettings = { dimensions: [2048, 2048], animate: true };

const PARAMS = {
  lightIntensity: 1.5,
  ambientIntensity: 0.05,
  red: 0xcc0000,
  green: 0x00cc00,
  blue: 0x0000cc,
  shadowMapSize: 2048,
  shadowBias: -0.0001,
  backgroundColor: 0x000000,
  surfaceColor: 0xffffff,
  rotationSpeed: 0.25
};

/** The blocks of the letters k and j: each a box's width, height and centre, and its turn, in letter units. */
const STROKES: [number, number, number, number, number][] = [
  // k: its stem, its arm up to the right, its leg down to the right.
  [0.3, 1.6, 0, 0.8, 0],
  [0.3, 0.9, 0.42, 1.04, -Math.PI / 4],
  [0.3, 0.9, 0.42, 0.37, Math.PI / 4],
  // j: its dot, its stem below the line, and its hook to the left.
  [0.3, 0.3, 1.3, 1.45, 0],
  [0.3, 1.35, 1.3, 0.38, 0],
  [0.6, 0.3, 1.0, -0.15, 0]
];

/** kj in blocks a third of a unit deep, centred and sized as January sized its model: three units on its longest side. */
export function createModel(): THREE.Group {
  const letters = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ colorWrite: false, side: THREE.DoubleSide });
  for (const [width, height, x, y, turn] of STROKES) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.3), material);
    mesh.position.set(x, y, 0);
    mesh.rotation.z = turn;
    mesh.castShadow = true;
    letters.add(mesh);
  }
  letters.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(letters);
  const size = box.getSize(new THREE.Vector3());
  const scale = 3 / Math.max(size.x, size.y, size.z);
  letters.scale.setScalar(scale);
  letters.position.sub(box.getCenter(new THREE.Vector3()).multiplyScalar(scale));
  const model = new THREE.Group();
  model.add(letters);
  model.updateMatrixWorld(true);
  return model;
}

/** January's sketch: the room, its three lights, and the turning object, to orbit by hand. */
export function sketch(): PortSketch<PortProps> {
  return ({ canvas }) => {
    THREE.ColorManagement.enabled = false;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setClearColor(PARAMS.backgroundColor, 1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(8, 5, 8);
    camera.lookAt(new THREE.Vector3(-1, 1, -1));
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.target.set(-1, 1, -1);
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, PARAMS.ambientIntensity * Math.PI));
    // Red from above onto the floor, green from the front onto the back wall, blue from the right onto the left wall.
    for (const [color, position] of [
      [PARAMS.red, new THREE.Vector3(0, 10, 0)],
      [PARAMS.green, new THREE.Vector3(0, 2, 10)],
      [PARAMS.blue, new THREE.Vector3(10, 2, 0)]
    ] as const) {
      const light = new THREE.DirectionalLight(color, PARAMS.lightIntensity * Math.PI);
      light.position.copy(position);
      light.castShadow = true;
      light.shadow.mapSize.set(PARAMS.shadowMapSize, PARAMS.shadowMapSize);
      Object.assign(light.shadow.camera, { near: 0.1, far: 50, left: -15, right: 15, top: 15, bottom: -15 });
      light.shadow.camera.updateProjectionMatrix();
      light.shadow.bias = PARAMS.shadowBias;
      scene.add(light);
    }
    const planeGeometry = new THREE.PlaneGeometry(20, 20);
    const surfaceMaterial = new THREE.MeshStandardMaterial({
      color: PARAMS.surfaceColor,
      roughness: 0.9,
      metalness: 0
    });
    for (const [position, rotation] of [
      [new THREE.Vector3(0, -1, 0), new THREE.Euler(-Math.PI / 2, 0, 0)],
      [new THREE.Vector3(0, 9, -5), new THREE.Euler(0, 0, 0)],
      [new THREE.Vector3(-5, 9, 0), new THREE.Euler(0, Math.PI / 2, 0)]
    ] as const) {
      const plane = new THREE.Mesh(planeGeometry, surfaceMaterial);
      plane.position.copy(position);
      plane.rotation.copy(rotation);
      plane.receiveShadow = true;
      scene.add(plane);
    }
    const modelGroup = new THREE.Group();
    modelGroup.position.y = 4;
    modelGroup.rotation.x = Math.PI / 2;
    const model = createModel();
    modelGroup.add(model);
    scene.add(modelGroup);
    THREE.ColorManagement.enabled = true;
    // Orbiting while paused draws at once.
    const draw = () => renderer.render(scene, camera);
    controls.addEventListener("change", draw);
    return {
      resize({ pixelRatio, viewportWidth, viewportHeight }) {
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(viewportWidth, viewportHeight, false);
        camera.aspect = viewportWidth / viewportHeight;
        camera.updateProjectionMatrix();
      },
      render({ time }) {
        modelGroup.rotation.z = time * PARAMS.rotationSpeed;
        modelGroup.rotation.y = time * PARAMS.rotationSpeed;
        controls.update();
        draw();
      },
      unload() {
        controls.removeEventListener("change", draw);
        controls.dispose();
        model.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) (child as THREE.Mesh).geometry.dispose();
        });
        planeGeometry.dispose();
        surfaceMaterial.dispose();
        renderer.dispose();
      }
    };
  };
}
