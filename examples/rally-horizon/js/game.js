import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

const root = document.querySelector("#igs-game");
const statusText = document.querySelector("#igs-status");
const startScreen = document.querySelector("#igs-start-screen");
const pauseScreen = document.querySelector("#igs-pause-screen");
const finishScreen = document.querySelector("#igs-finish-screen");
const startButton = document.querySelector("#igs-start");
const pauseButton = document.querySelector("#igs-pause");
const restartButton = document.querySelector("#igs-restart");
const resumeButton = document.querySelector("#igs-resume");
const finishSummary = document.querySelector("#finish-summary");
const qualityButton = document.querySelector("#igs-quality");

const QUALITY_LEVELS = ["performance", "balanced", "ultra"];
const QUALITY_PRESETS = {
  performance: { label: "PERF", pixelRatio: 1.0, shadows: false, shadowSize: 512, bloom: 0, blur: false },
  balanced: { label: "BAL", pixelRatio: 1.2, shadows: true, shadowSize: 1024, bloom: 0.12, blur: true },
  ultra: { label: "ULTRA", pixelRatio: 1.8, shadows: true, shadowSize: 2048, bloom: 0.28, blur: true }
};
let qualityLevel = window.innerWidth < 760 ? "balanced" : "ultra";
let stageLength = 1500;
const ROAD_WIDTH = 18;
const ROAD_SEGMENTS = 360;
const TRACKS = [
  { id: "highland-run", name: "Highland Run", short: "HIGHLAND RUN", biome: "forest", length: 1500, curveA: 6.2, curveB: 2.0, freqA: 0.0052, freqB: 0.0135, sky: "#b6d0c8", ground: "#6e8b67", shoulder: "#9a8a70", road: "#464a45", foliage: "#244c3b", foliageLight: "#356447", reward: 50 },
  { id: "redstone-canyon", name: "Redstone Canyon", short: "REDSTONE CANYON", biome: "canyon", length: 1650, curveA: 8.1, curveB: 3.1, freqA: 0.0045, freqB: 0.0105, sky: "#d9b49a", ground: "#b47753", shoulder: "#a66b4b", road: "#514541", foliage: "#76513d", foliageLight: "#95694c", reward: 70 },
  { id: "dune-crossing", name: "Dune Crossing", short: "DUNE CROSSING", biome: "desert", length: 1800, curveA: 5.4, curveB: 4.0, freqA: 0.0038, freqB: 0.0088, sky: "#e4c99d", ground: "#c3a06a", shoulder: "#d0b27c", road: "#74614d", foliage: "#98784b", foliageLight: "#b8945a", reward: 90 }
];
const VEHICLES = [
  { id: "trailfox", name: "TRAILFOX", className: "RALLY 4×4", color: "#e76e3c", maxSpeed: 42, cruiseSpeed: 29, steering: 1, scale: 1, price: 0 },
  { id: "dust-runner", name: "DUST RUNNER", className: "DESERT SPEC", color: "#4d9cc1", maxSpeed: 47, cruiseSpeed: 31, steering: 0.92, scale: 1.02, price: 160 },
  { id: "apex-gt", name: "APEX GT", className: "SPORT RALLY", color: "#d84e56", maxSpeed: 53, cruiseSpeed: 33, steering: 1.12, scale: 0.96, price: 360 }
];
const PROFILE_KEY = "igs.rally-horizon.profile.v1";
function readProfile() {
  const fresh = { coins: 180, ownedVehicles: ["trailfox"], unlockedTracks: ["highland-run"], selectedVehicle: "trailfox", selectedTrack: "highland-run", completedTracks: [] };
  try {
    const stored = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
    if (!stored || typeof stored !== "object") return fresh;
    return {
      coins: Number.isFinite(stored.coins) ? Math.max(0, Math.floor(stored.coins)) : fresh.coins,
      ownedVehicles: ["trailfox", ...new Set((Array.isArray(stored.ownedVehicles) ? stored.ownedVehicles : fresh.ownedVehicles).filter(id => VEHICLES.some(car => car.id === id)))],
      unlockedTracks: ["highland-run", ...new Set((Array.isArray(stored.unlockedTracks) ? stored.unlockedTracks : fresh.unlockedTracks).filter(id => TRACKS.some(track => track.id === id)))],
      selectedVehicle: VEHICLES.some(car => car.id === stored.selectedVehicle) ? stored.selectedVehicle : fresh.selectedVehicle,
      selectedTrack: TRACKS.some(track => track.id === stored.selectedTrack) ? stored.selectedTrack : fresh.selectedTrack,
      completedTracks: Array.isArray(stored.completedTracks) ? [...new Set(stored.completedTracks.filter(id => TRACKS.some(track => track.id === id)))] : []
    };
  } catch {
    return fresh;
  }
}
let profile = readProfile();
let activeTrack = TRACKS.find(track => track.id === profile.selectedTrack && profile.unlockedTracks.includes(track.id)) || TRACKS[0];
let worldRoot;
let showroomRoot;
let vehicleBody;
let sunLight;
let hemiLight;
let composer;
let bloomPass;
let motionBlurPass;
const keys = new Set();
const touch = { left: false, right: false, gas: false, brake: false };
const clock = new THREE.Clock();

let state = "ready";
let progress = 0;
let speed = 0;
let laneOffset = 0;
let tokensCollected = 0;
let checkpoint = 0;
let elapsed = 0;
let lastHudUpdate = 0;
let collisionFlash = 0;
let renderer;
let scene;
let camera;
let vehicle;
let wheels = [];
let tokenObjects = [];
let rockObjects = [];
let roadCenterLine;
let ready = false;
let stageReward = 0;

function selectedCar() {
  return VEHICLES.find(car => car.id === profile.selectedVehicle) || VEHICLES[0];
}
function saveProfile() {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch { /* Storage may be unavailable; the game remains playable. */ }
}
function centerX(distance) {
  return Math.sin(distance * activeTrack.freqA) * activeTrack.curveA
    + Math.sin(distance * activeTrack.freqB) * activeTrack.curveB;
}
function pathSlope(distance) {
  return (centerX(distance + 1) - centerX(distance - 1)) * 0.5;
}
function makeMaterial(color, roughness = 0.85, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}
function addBox(parent, size, material, position, cast = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function createRibbon(width, y, material, start = 0, end = stageLength + 70, segments = ROAD_SEGMENTS) {
  const positions = [];
  const indices = [];
  for (let i = 0; i <= segments; i += 1) {
    const distance = start + (end - start) * (i / segments);
    const x = centerX(distance);
    const z = -distance;
    positions.push(x - width / 2, y, z, x + width / 2, y, z);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  worldRoot.add(mesh);
  return mesh;
}

function createTrack() {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(500, stageLength + 500),
    makeMaterial(activeTrack.ground)
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.22, -stageLength / 2);
  ground.receiveShadow = true;
  worldRoot.add(ground);

  createRibbon(ROAD_WIDTH + 3.5, -0.04, makeMaterial(activeTrack.shoulder), 0, stageLength + 70);
  createRibbon(ROAD_WIDTH, 0.015, makeMaterial(activeTrack.road, 0.98), 0, stageLength + 70);

  const edgeMaterial = new THREE.MeshStandardMaterial({ color: activeTrack.biome === "forest" ? "#e9d9a7" : "#d7b88a", roughness: 0.82 });
  for (const side of [-1, 1]) {
    for (let distance = 12; distance < stageLength; distance += 38) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 8), edgeMaterial);
      curb.position.set(centerX(distance) + side * (ROAD_WIDTH / 2 - 0.3), 0.07, -distance);
      curb.receiveShadow = true;
      worldRoot.add(curb);
    }
  }

  const dashMaterial = new THREE.MeshBasicMaterial({ color: "#d9d5b9" });
  for (let distance = 16; distance < stageLength; distance += 30) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 7), dashMaterial);
    dash.position.set(centerX(distance), 0.045, -distance);
    worldRoot.add(dash);
  }

  const scenery = new THREE.Group();
  const trunkGeometry = new THREE.CylinderGeometry(0.16, 0.24, 2.2, 6);
  const crownGeometry = new THREE.ConeGeometry(1.3, 3.8, 7);
  const trunkMaterial = makeMaterial("#604a35");
  const crownMaterial = makeMaterial(activeTrack.foliage);
  const crownLight = makeMaterial(activeTrack.foliageLight);
  const treeCount = activeTrack.biome === "forest" ? Math.ceil((stageLength - 18) / 42) * 2 : 1;
  const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, treeCount);
  const crowns = new THREE.InstancedMesh(crownGeometry, crownMaterial, treeCount);
  const crownsHigh = new THREE.InstancedMesh(crownGeometry, crownLight, treeCount);
  const dummy = new THREE.Object3D();
  let index = 0;
  for (let distance = 18; distance < stageLength; distance += 42) {
    if (activeTrack.biome !== "forest") continue;
    for (const side of [-1, 1]) {
      const jitter = Math.sin(distance * 4.17 + side) * 3.5;
      const x = centerX(distance) + side * (ROAD_WIDTH / 2 + 8 + Math.abs(jitter));
      const z = -distance + Math.cos(distance * 0.12 + side) * 5;
      const scale = 0.8 + (Math.sin(distance * 0.31 + side) + 1) * 0.22;
      dummy.position.set(x, 1.1 * scale, z);
      dummy.scale.set(scale, scale, scale);
      dummy.rotation.set(0, Math.sin(distance + side) * 0.7, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(index, dummy.matrix);
      dummy.position.set(x, 3.0 * scale, z);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      crowns.setMatrixAt(index, dummy.matrix);
      dummy.position.set(x, 4.1 * scale, z);
      dummy.scale.set(scale * 0.72, scale * 0.78, scale * 0.72);
      dummy.updateMatrix();
      crownsHigh.setMatrixAt(index, dummy.matrix);
      index += 1;
    }
  }
  trunks.count = index;
  crowns.count = index;
  crownsHigh.count = index;
  trunks.castShadow = true;
  crowns.castShadow = true;
  crownsHigh.castShadow = true;
  scenery.add(trunks, crowns, crownsHigh);
  worldRoot.add(scenery);

  if (activeTrack.biome !== "forest") {
    const landformMaterial = makeMaterial(activeTrack.foliage, 0.98);
    const highlightMaterial = makeMaterial(activeTrack.foliageLight, 0.96);
    for (let distance = 45; distance < stageLength; distance += 74) {
      for (const side of [-1, 1]) {
        const landform = new THREE.Mesh(
          activeTrack.biome === "canyon"
            ? new THREE.DodecahedronGeometry(1, 1)
            : new THREE.SphereGeometry(1, 8, 6),
          side > 0 ? highlightMaterial : landformMaterial
        );
        const scale = activeTrack.biome === "canyon"
          ? [5 + (distance % 3), 10 + (distance % 5), 5 + (distance % 4)]
          : [12 + (distance % 5), 2.5 + (distance % 2), 9 + (distance % 4)];
        landform.scale.set(...scale);
        landform.position.set(
          centerX(distance) + side * (ROAD_WIDTH / 2 + (activeTrack.biome === "canyon" ? 19 : 23)),
          activeTrack.biome === "canyon" ? scale[1] * 0.72 : -0.5,
          -distance + Math.sin(distance * 0.08) * 5
        );
        landform.rotation.y = distance * 0.03;
        landform.receiveShadow = true;
        worldRoot.add(landform);
      }
    }
  }

  const ridgeMaterial = makeMaterial(activeTrack.foliage, 0.96);
  for (let i = 0; i < 13; i += 1) {
    const ridge = new THREE.Mesh(new THREE.ConeGeometry(18 + (i % 4) * 5, 34 + (i % 3) * 8, 5), ridgeMaterial);
    const side = i % 2 ? 1 : -1;
    ridge.position.set(side * (38 + (i % 3) * 9), 12, -90 - i * 118);
    ridge.rotation.y = i * 0.45;
    worldRoot.add(ridge);
  }

  roadCenterLine = centerX;
}

function createVehicle() {
  const group = new THREE.Group();
  const car = selectedCar();
  const paint = new THREE.MeshPhysicalMaterial({
    color: car.color, metalness: 0.62, roughness: 0.26, clearcoat: 0.9, clearcoatRoughness: 0.18
  });
  const dark = new THREE.MeshStandardMaterial({ color: "#172128", metalness: 0.42, roughness: 0.48 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: "#183844", metalness: 0.36, roughness: 0.14, clearcoat: 1, transparent: true, opacity: 0.88
  });
  const alloy = new THREE.MeshStandardMaterial({ color: "#b9c6cb", metalness: 0.92, roughness: 0.2 });
  const rubber = new THREE.MeshStandardMaterial({ color: "#101416", roughness: 0.94 });
  const brakeMetal = new THREE.MeshStandardMaterial({ color: "#8a979b", metalness: 0.85, roughness: 0.3 });
  const led = new THREE.MeshStandardMaterial({ color: "#d9f3ff", emissive: "#83dfff", emissiveIntensity: 1.7, metalness: 0.1, roughness: 0.16 });
  const tail = new THREE.MeshStandardMaterial({ color: "#ff554b", emissive: "#ff2419", emissiveIntensity: 1.25 });
  const trim = makeMaterial("#343e43", 0.42, 0.58);
  const width = car.id === "apex-gt" ? 2.02 : 2.12;
  const length = car.id === "dust-runner" ? 4.45 : 4.25;
  vehicleBody = new THREE.Group();
  group.add(vehicleBody);

  // Multi-layer chassis and sculpted rally body panels.
  addBox(vehicleBody, [width * 0.86, 0.3, length * 0.91], dark, [0, 0.68, 0], true);
  addBox(vehicleBody, [width, 0.56, length], paint, [0, 0.91, 0], true);
  addBox(vehicleBody, [width * 0.91, 0.18, 1.22], paint, [0, 1.24, -1.43], true);
  addBox(vehicleBody, [width * 0.88, 0.16, 0.88], paint, [0, 1.22, 1.52], true);
  addBox(vehicleBody, [width * 0.98, 0.17, 0.27], trim, [0, 0.71, -2.12]);
  addBox(vehicleBody, [width * 0.98, 0.17, 0.27], trim, [0, 0.72, 2.12]);
  addBox(vehicleBody, [1.0, 0.11, 0.08], alloy, [0, 0.58, -2.23], true);

  // Cabin glass, sloped windshield, roof and side windows.
  const cabinWidth = car.id === "apex-gt" ? 1.47 : 1.55;
  const roofY = car.id === "trailfox" ? 2.12 : car.id === "dust-runner" ? 1.95 : 1.91;
  addBox(vehicleBody, [cabinWidth, 0.66, 1.82], dark, [0, 1.55, 0.25], true);
  addBox(vehicleBody, [cabinWidth * 0.91, 0.12, 1.43], paint, [0, roofY, 0.23], true);
  addBox(vehicleBody, [cabinWidth * 0.78, 0.42, 0.045], glass, [0, 1.75, -0.70], false);
  addBox(vehicleBody, [cabinWidth * 0.76, 0.39, 0.045], glass, [0, 1.74, 1.19], false);
  for (const side of [-1, 1]) {
    addBox(vehicleBody, [0.045, 0.37, 1.2], glass, [side * (cabinWidth * 0.48), 1.73, 0.23], false);
    addBox(vehicleBody, [0.07, 0.50, 1.47], dark, [side * 0.99, 1.20, 0.23], true);
    addBox(vehicleBody, [0.24, 0.15, 0.20], dark, [side * 1.10, 1.65, -0.62]);
    addBox(vehicleBody, [0.10, 0.06, 0.32], car.id === "apex-gt" ? alloy : paint, [side * 1.04, 1.12, -0.12]);
  }
  // A broad sloped windshield panel creates a more convincing front cabin silhouette.
  const windGeometry = new THREE.BufferGeometry();
  windGeometry.setAttribute("position", new THREE.Float32BufferAttribute([
    -cabinWidth * 0.46, 1.48, -0.77, cabinWidth * 0.46, 1.48, -0.77,
    cabinWidth * 0.43, 1.94, -0.34, -cabinWidth * 0.43, 1.94, -0.34
  ], 3));
  windGeometry.setIndex([0, 1, 2, 0, 2, 3]);
  windGeometry.computeVertexNormals();
  const windshield = new THREE.Mesh(windGeometry, glass);
  windshield.material.side = THREE.DoubleSide;
  windshield.castShadow = false;
  vehicleBody.add(windshield);

  // Fender arches, recovery hardware and separate wheel/suspension rigs.
  const wheelBase = [{ front: true, z: -1.38 }, { front: false, z: 1.38 }];
  const wheelPivots = [];
  const springMaterial = new THREE.MeshStandardMaterial({ color: car.id === "apex-gt" ? "#d8e1e4" : "#e7a74b", metalness: 0.78, roughness: 0.28 });
  for (const axle of wheelBase) {
    for (const side of [-1, 1]) {
      const x = side * 1.02;
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.51, 0.065, 8, 28, Math.PI), trim);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(x, 0.57, axle.z);
      vehicleBody.add(arch);

      const pivot = new THREE.Group();
      pivot.position.set(x, 0.57, axle.z);
      group.add(pivot);
      const spin = new THREE.Group();
      pivot.add(spin);
      const tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.34, 36, 1), rubber);
      tyre.rotation.z = Math.PI / 2;
      tyre.castShadow = true;
      tyre.receiveShadow = true;
      spin.add(tyre);
      for (const face of [-1, 1]) {
        const sidewall = new THREE.Mesh(new THREE.TorusGeometry(0.385, 0.048, 8, 32), rubber);
        sidewall.rotation.y = Math.PI / 2;
        sidewall.position.x = face * 0.16;
        spin.add(sidewall);
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.035, 32), alloy);
        rim.rotation.z = Math.PI / 2;
        rim.position.x = face * 0.184;
        spin.add(rim);
        const center = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.045, 24), dark);
        center.rotation.z = Math.PI / 2;
        center.position.x = face * 0.207;
        spin.add(center);
        for (let spoke = 0; spoke < 8; spoke += 1) {
          const angle = (Math.PI * 2 * spoke) / 8;
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.027, 0.24, 0.052), trim);
          bar.position.set(face * 0.207, Math.sin(angle) * 0.16, Math.cos(angle) * 0.16);
          bar.rotation.x = angle;
          spin.add(bar);
        }
      }
      const brakeDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.045, 32), brakeMetal);
      brakeDisc.rotation.z = Math.PI / 2;
      brakeDisc.position.x = -side * 0.06;
      spin.add(brakeDisc);
      const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.22, 0.15), car.id === "apex-gt" ? tail : paint);
      caliper.position.set(-side * 0.12, 0.22, 0.06);
      pivot.add(caliper);

      // Exposed spring and damper, animated subtly with suspension travel.
      const springPoints = [];
      for (let point = 0; point <= 24; point += 1) {
        const t = point / 24;
        const angle = t * Math.PI * 2 * 5;
        springPoints.push(new THREE.Vector3(
          side * (0.81 + Math.cos(angle) * 0.075),
          0.55 + t * 0.56,
          axle.z + Math.sin(angle) * 0.075
        ));
      }
      const springCurve = new THREE.CatmullRomCurve3(springPoints);
      const spring = new THREE.Mesh(new THREE.TubeGeometry(springCurve, 60, 0.022, 6, false), springMaterial);
      group.add(spring);
      const damper = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.62, 10), alloy);
      damper.position.set(side * 0.81, 0.83, axle.z);
      group.add(damper);
      wheelPivots.push({ pivot, spin, baseY: 0.57, phase: axle.z + side, front: axle.front });
    }
  }

  // Front lighting, rear light bar and grille details.
  for (const side of [-1, 1]) {
    const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.15, 0.065), led);
    headlight.position.set(side * 0.68, 1.13, -2.14);
    vehicleBody.add(headlight);
    const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.06), tail);
    tailLight.position.set(side * 0.70, 1.15, 2.15);
    vehicleBody.add(tailLight);
    addBox(vehicleBody, [0.28, 0.12, 0.06], dark, [side * 0.28, 0.94, -2.19]);
  }
  addBox(vehicleBody, [0.66, 0.18, 0.055], dark, [0, 1.0, -2.17]);
  addBox(vehicleBody, [0.08, 0.13, 0.07], alloy, [0, 0.94, -2.20]);

  if (car.id === "trailfox") {
    // Expedition equipment: roof basket, crossbars, snorkel and rear spare.
    for (const side of [-1, 1]) {
      addBox(vehicleBody, [0.06, 0.08, 1.12], alloy, [side * 0.62, 2.23, 0.16]);
      addBox(vehicleBody, [0.07, 0.28, 0.07], dark, [side * 0.95, 1.16, -0.35]);
    }
    for (const z of [-0.34, 0.58]) addBox(vehicleBody, [1.24, 0.06, 0.07], alloy, [0, 2.23, z]);
    const spare = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.13, 10, 32), rubber);
    spare.position.set(0, 1.42, 2.19);
    spare.rotation.x = Math.PI / 2;
    vehicleBody.add(spare);
    addBox(vehicleBody, [0.06, 0.70, 0.08], dark, [0.88, 1.42, 0.65]);
  } else if (car.id === "dust-runner") {
    // Lightweight desert-spec cage and raised intake.
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.65, 8), alloy);
      rail.position.set(side * 0.67, 2.12, 0.16);
      rail.rotation.x = Math.PI / 2;
      vehicleBody.add(rail);
      const cagePost = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.78, 8), alloy);
      cagePost.position.set(side * 0.68, 1.82, 0.92);
      vehicleBody.add(cagePost);
    }
  } else {
    // Track-focused rear wing and front splitter.
    addBox(vehicleBody, [1.68, 0.10, 0.20], dark, [0, 1.79, 1.92]);
    for (const side of [-1, 1]) addBox(vehicleBody, [0.075, 0.36, 0.08], alloy, [side * 0.57, 1.60, 1.86]);
    addBox(vehicleBody, [2.18, 0.07, 0.36], dark, [0, 0.60, -2.20]);
    for (let vent = 0; vent < 5; vent += 1) addBox(vehicleBody, [0.035, 0.025, 0.56], dark, [-0.22 + vent * 0.11, 1.34, -1.42], false);
  }

  const headGlow = new THREE.PointLight("#c4edff", 0.5, 10, 2);
  headGlow.position.set(0, 1.22, -2.35);
  vehicleBody.add(headGlow);
  group.scale.setScalar(car.scale);
  group.userData.maxSpeed = car.maxSpeed;
  group.userData.cruiseSpeed = car.cruiseSpeed;
  group.userData.steering = car.steering;
  group.userData.wheelRigs = wheelPivots;
  let meshPartCount = 0;
  group.traverse(node => { if (node.isMesh) meshPartCount += 1; });
  group.userData.meshPartCount = meshPartCount;
  group.userData.modelClass = car.id === "trailfox" ? "EXPEDITION 4×4" : car.id === "dust-runner" ? "DESERT RALLY" : "TRACK SPORT";
  group.position.set(0, 0, 0);
  vehicle = group;
  scene.add(vehicle);
}

function createShowroom() {
  showroomRoot = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(6.1, 6.25, 0.28, 64),
    new THREE.MeshStandardMaterial({ color: "#17232b", metalness: 0.46, roughness: 0.3 })
  );
  base.position.y = -0.23;
  base.receiveShadow = true;
  base.castShadow = true;
  showroomRoot.add(base);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(5.78, 0.045, 10, 100),
    new THREE.MeshStandardMaterial({ color: "#d8ff62", emissive: "#8ab72b", emissiveIntensity: 0.8, metalness: 0.65, roughness: 0.2 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.06;
  showroomRoot.add(ring);
  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(4.75, 0.022, 8, 96),
    new THREE.MeshStandardMaterial({ color: "#7b9da2", metalness: 0.75, roughness: 0.25 })
  );
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.y = -0.065;
  showroomRoot.add(innerRing);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), makeMaterial("#101a22", 0.78, 0.12));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.42;
  floor.receiveShadow = true;
  showroomRoot.add(floor);
  const keyLight = new THREE.PointLight("#d7eaff", 46, 18, 2);
  keyLight.position.set(-4, 5.5, 3.5);
  showroomRoot.add(keyLight);
  const rimLight = new THREE.PointLight("#ffb66e", 38, 16, 2);
  rimLight.position.set(4, 4, -4.5);
  showroomRoot.add(rimLight);
  const floorGlow = new THREE.PointLight("#b8ed68", 13, 8, 2);
  floorGlow.position.set(0, 0.4, 0);
  showroomRoot.add(floorGlow);
  scene.add(showroomRoot);
}

function applyQuality(level) {
  qualityLevel = QUALITY_LEVELS.includes(level) ? level : "balanced";
  const preset = QUALITY_PRESETS[qualityLevel];
  if (renderer) {
    const mobileCap = window.innerWidth < 760 ? 1.25 : 2.0;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatio, mobileCap));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = preset.shadows;
    if (sunLight) {
      sunLight.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
      sunLight.shadow.needsUpdate = true;
    }
    if (composer) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(window.innerWidth, window.innerHeight);
    }
    if (bloomPass) bloomPass.strength = preset.bloom;
  }
  qualityButton.textContent = "GFX · " + preset.label;
  qualityButton.setAttribute("aria-label", "Graphics quality: " + qualityLevel + ". Tap to change.");
  root.dataset.quality = qualityLevel;
  try { localStorage.setItem("igs.rally-horizon.quality", qualityLevel); } catch { /* Optional preference only. */ }
}

function createPostProcessing() {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.24, 0.55, 0.84);
  composer.addPass(bloomPass);
  const motionBlurShader = {
    uniforms: {
      tDiffuse: { value: null },
      uAmount: { value: 0 },
      uDirection: { value: new THREE.Vector2(0, 1) }
    },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform sampler2D tDiffuse; uniform float uAmount; uniform vec2 uDirection; varying vec2 vUv; void main(){ vec4 color = texture2D(tDiffuse, vUv) * 0.28; color += texture2D(tDiffuse, vUv + uDirection * uAmount * 0.50) * 0.22; color += texture2D(tDiffuse, vUv - uDirection * uAmount * 0.50) * 0.22; color += texture2D(tDiffuse, vUv + uDirection * uAmount) * 0.14; color += texture2D(tDiffuse, vUv - uDirection * uAmount) * 0.14; gl_FragColor = color; }"
  };
  motionBlurPass = new ShaderPass(motionBlurShader);
  composer.addPass(motionBlurPass);
  applyQuality(qualityLevel);
}

function seeded(index) {
  const value = Math.sin(index * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}
function createPickupsAndHazards() {
  const tokenGeometry = new THREE.TorusGeometry(0.62, 0.16, 9, 18);
  const tokenMaterial = new THREE.MeshStandardMaterial({
    color: "#f8d15e", metalness: 0.74, roughness: 0.24, emissive: "#5d3c0b", emissiveIntensity: 0.2
  });
  const rockGeometry = new THREE.DodecahedronGeometry(0.95, 0);
  const rockMaterial = makeMaterial("#706e63", 0.97);
  const tokenCount = 17;
  for (let i = 0; i < tokenCount; i += 1) {
    const distance = 95 + i * ((stageLength - 190) / (tokenCount - 1));
    const lane = [-4.8, -1.5, 2.0, 4.8][Math.floor(seeded(i + 4) * 4)];
    const token = new THREE.Mesh(tokenGeometry, tokenMaterial);
    token.position.set(centerX(distance) + lane, 1.35, -distance);
    token.rotation.y = seeded(i + 10) * Math.PI;
    token.castShadow = true;
    worldRoot.add(token);
    tokenObjects.push({ mesh: token, distance, lane, collected: false });
  }
  const obstacleCount = 13;
  for (let i = 0; i < obstacleCount; i += 1) {
    const distance = 150 + i * ((stageLength - 300) / (obstacleCount - 1));
    const lane = seeded(i + 80) > 0.5 ? 4.4 : -4.4;
    const rock = new THREE.Mesh(rockGeometry, rockMaterial);
    rock.position.set(centerX(distance) + lane, 0.68, -distance);
    rock.rotation.set(seeded(i + 91) * 0.7, seeded(i + 102) * 2, seeded(i + 117) * 0.5);
    rock.scale.set(0.85 + seeded(i + 21) * 0.45, 0.7 + seeded(i + 31) * 0.5, 0.9 + seeded(i + 41) * 0.6);
    rock.castShadow = true;
    rock.receiveShadow = true;
    worldRoot.add(rock);
    rockObjects.push({ mesh: rock, distance, lane, hit: false });
  }
}

function renderSelections() {
  document.querySelector("#wallet-count").textContent = String(profile.coins);
  const vehicleList = document.querySelector("#vehicle-options");
  const trackList = document.querySelector("#track-options");
  vehicleList.innerHTML = VEHICLES.map(car => {
    const owned = profile.ownedVehicles.includes(car.id);
    const selected = profile.selectedVehicle === car.id;
    const canBuy = !owned && profile.coins >= car.price;
    const label = owned ? car.className : canBuy ? "UNLOCK · " + car.price + " CR" : "LOCKED · " + car.price + " CR";
    return `<button class="choice-card car-choice ${selected ? "is-selected" : ""}" type="button" data-vehicle="${car.id}" ${!owned && !canBuy ? "disabled" : ""} aria-pressed="${selected}">
      <span class="choice-swatch" style="--swatch:${car.color}"></span><strong>${car.name}</strong><small>${label}</small>
    </button>`;
  }).join("");
  trackList.innerHTML = TRACKS.map((track, index) => {
    const unlocked = profile.unlockedTracks.includes(track.id);
    const selected = profile.selectedTrack === track.id;
    const complete = profile.completedTracks.includes(track.id);
    const detail = complete ? "CLEARED" : unlocked ? (track.length / 1000).toFixed(2) + " KM · " + track.biome.toUpperCase() : "LOCKED · CLEAR PREVIOUS";
    return `<button class="choice-card route-choice ${selected ? "is-selected" : ""} ${complete ? "is-complete" : ""}" type="button" data-track="${track.id}" ${!unlocked ? "disabled" : ""} aria-pressed="${selected}">
      <span class="route-number">0${index + 1}</span><strong>${track.name}</strong><small>${detail}</small>
    </button>`;
  }).join("");
  const selectedIndex = TRACKS.findIndex(track => track.id === activeTrack.id);
  document.querySelector("#stage-short").textContent = "STAGE 0" + (selectedIndex + 1) + " · " + activeTrack.short;
  document.querySelector("#stage-name").textContent = activeTrack.short;
  document.querySelector("#stage-length-label").textContent = (activeTrack.length / 1000).toFixed(2) + " KM";
  document.querySelector("#stage-index-fact").innerHTML = "0" + (selectedIndex + 1) + " <b>STAGE</b>";
}
function rebuildVehicle() {
  if (vehicle) {
    scene.remove(vehicle);
    vehicle.traverse(node => {
      if (node.geometry) node.geometry.dispose();
      if (node.material) {
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        materials.forEach(material => material.dispose());
      }
    });
  }
  wheels = [];
  createVehicle();
  if (state === "ready" || state === "finished") {
    vehicle.position.set(0, 0, 0);
    vehicle.rotation.y = 0.48;
  }
}
function disposeWorld() {
  for (const node of worldRoot.children) {
    node.traverse(child => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach(material => material.dispose());
      }
    });
  }
  worldRoot.clear();
  tokenObjects = [];
  rockObjects = [];
}
function rebuildStageWorld() {
  stageLength = activeTrack.length;
  disposeWorld();
  scene.background = new THREE.Color(activeTrack.sky);
  scene.fog = new THREE.Fog(activeTrack.sky, 95, 420);
  createTrack();
  createPickupsAndHazards();
  resetStage(false);
  renderSelections();
}
function chooseVehicle(vehicleId) {
  const car = VEHICLES.find(item => item.id === vehicleId);
  if (!car || state !== "ready") return;
  if (!profile.ownedVehicles.includes(vehicleId)) {
    if (profile.coins < car.price) return;
    profile.coins -= car.price;
    profile.ownedVehicles.push(vehicleId);
  }
  profile.selectedVehicle = vehicleId;
  saveProfile();
  renderSelections();
  rebuildVehicle();
}
function chooseTrack(trackId) {
  const track = TRACKS.find(item => item.id === trackId);
  if (!track || !profile.unlockedTracks.includes(trackId) || (state !== "ready" && state !== "finished")) return;
  profile.selectedTrack = trackId;
  activeTrack = track;
  saveProfile();
  rebuildStageWorld();
  setState("ready", "READY TO RACE");
}
function completeStage() {
  if (state !== "running") return;
  progress = stageLength;
  speed = 0;
  stageReward = activeTrack.reward + tokensCollected * 15;
  profile.coins += stageReward;
  if (!profile.completedTracks.includes(activeTrack.id)) profile.completedTracks.push(activeTrack.id);
  const currentIndex = TRACKS.findIndex(track => track.id === activeTrack.id);
  const nextTrack = TRACKS[currentIndex + 1];
  if (nextTrack && !profile.unlockedTracks.includes(nextTrack.id)) profile.unlockedTracks.push(nextTrack.id);
  saveProfile();
  finishSummary.textContent = activeTrack.name + " complete. Tokens collected: " + tokensCollected + " / " + tokenObjects.length + ".";
  document.querySelector("#reward-value").textContent = String(stageReward);
  document.querySelector("#finish-wallet").textContent = String(profile.coins);
  const nextButton = document.querySelector("#igs-next-stage");
  nextButton.disabled = false;
  nextButton.innerHTML = nextTrack ? "CONTINUE TO " + nextTrack.short + ' <span>↗</span>' : 'CHAMPIONSHIP COMPLETE · REPLAY <span>↻</span>';
  renderSelections();
  setState("finished", "STAGE COMPLETE");
}
function continueChampionship() {
  const index = TRACKS.findIndex(track => track.id === activeTrack.id);
  const nextTrack = TRACKS[index + 1];
  if (nextTrack && profile.unlockedTracks.includes(nextTrack.id)) {
    chooseTrack(nextTrack.id);
    return;
  }
  resetStage(true);
}
function setState(next, message) {
  state = next;
  root.dataset.state = next;
  const inRaceScene = next === "running" || next === "paused";
  worldRoot.visible = inRaceScene;
  showroomRoot.visible = !inRaceScene;
  if (inRaceScene) {
    scene.background = new THREE.Color(activeTrack.sky);
    scene.fog = new THREE.Fog(activeTrack.sky, 95, 420);
    if (motionBlurPass) motionBlurPass.uniforms.uAmount.value = 0;
  } else {
    scene.background = new THREE.Color("#172a35");
    scene.fog = null;
    vehicle.position.set(0, 0, 0);
    vehicle.rotation.set(0, 0.48, 0);
    camera.position.set(7.4, 4.9, 8.5);
    camera.lookAt(0, 1.0, 0);
    if (motionBlurPass) motionBlurPass.uniforms.uAmount.value = 0;
  }
  statusText.dataset.state = next;
  statusText.textContent = message;
  document.querySelector("#igs-state-running").hidden = next !== "running";
  document.querySelector("#igs-state-paused").hidden = next !== "paused";
  document.querySelector("#igs-state-finished").hidden = next !== "finished";
  startScreen.hidden = next !== "ready";
  pauseScreen.hidden = next !== "paused";
  finishScreen.hidden = next !== "finished";
  pauseButton.disabled = next === "ready" || next === "finished";
  pauseButton.textContent = next === "paused" ? "▶" : "Ⅱ";
  pauseButton.setAttribute("aria-label", next === "paused" ? "Resume game" : "Pause game");
  if (next !== "running") {
    touch.left = false; touch.right = false; touch.gas = false; touch.brake = false;
    document.querySelectorAll(".touch-button").forEach((button) => button.classList.remove("is-pressed"));
  }
}
function resetStage(runImmediately = true) {
  progress = 0;
  speed = runImmediately ? 27 : 0;
  laneOffset = 0;
  tokensCollected = 0;
  checkpoint = 0;
  collisionFlash = 0;
  elapsed = 0;
  for (const item of tokenObjects) {
    item.collected = false;
    item.mesh.visible = true;
  }
  for (const item of rockObjects) {
    item.hit = false;
    item.mesh.visible = true;
  }
  updateHud(true);
  setState(runImmediately ? "running" : "ready", runImmediately ? "RALLY IN MOTION" : "READY TO RACE");
  vehicle.position.set(centerX(0), 0, 0);
  vehicle.rotation.set(0, 0, 0);
  camera.position.set(vehicle.position.x, 6.3, 11.8);
  camera.lookAt(vehicle.position.x, 1.0, -10);
}

function bindHold(id, key) {
  const button = document.querySelector("#" + id);
  const press = (event) => {
    event.preventDefault();
    if (state !== "running") return;
    touch[key] = true;
    button.classList.add("is-pressed");
    try { button.setPointerCapture(event.pointerId); } catch {}
  };
  const release = () => {
    touch[key] = false;
    button.classList.remove("is-pressed");
  };
  button.addEventListener("pointerdown", press);
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  button.addEventListener("lostpointercapture", release);
  window.addEventListener("pointerup", release);
}

function createScene() {
  stageLength = activeTrack.length;
  scene = new THREE.Scene();
  scene.background = new THREE.Color("#172a35");
  worldRoot = new THREE.Group();
  scene.add(worldRoot);
  camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 650);
  camera.position.set(7.4, 4.9, 8.5);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1.2 : 1.8));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = true;
  root.prepend(renderer.domElement);

  hemiLight = new THREE.HemisphereLight("#e6f5ed", "#53614e", 1.55);
  scene.add(hemiLight);
  sunLight = new THREE.DirectionalLight("#fff1cf", 2.7);
  sunLight.position.set(-26, 38, 18);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.left = -34;
  sunLight.shadow.camera.right = 34;
  sunLight.shadow.camera.top = 45;
  sunLight.shadow.camera.bottom = -30;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 100;
  sunLight.shadow.bias = -0.00025;
  sunLight.shadow.normalBias = 0.025;
  sunLight.target.position.set(0, 0, -2);
  scene.add(sunLight);
  scene.add(sunLight.target);

  createTrack();
  createPickupsAndHazards();
  createVehicle();
  createShowroom();
  createPostProcessing();
  worldRoot.visible = false;
  showroomRoot.visible = true;
  camera.lookAt(0, 1, 0);
}

function updateHud(force = false) {
  const now = elapsed;
  if (!force && now - lastHudUpdate < 0.12) return;
  lastHudUpdate = now;
  document.querySelector("#speed-value").textContent = String(Math.round(speed * 3.6)).padStart(3, "0");
  document.querySelector("#distance-value").textContent = (progress / 1000).toFixed(2);
  document.querySelector("#token-value").textContent = String(tokensCollected).padStart(2, "0");
  document.querySelector("#progress-fill").style.width = Math.min(100, progress / stageLength * 100).toFixed(1) + "%";
  const nextCheckpoint = Math.min(3, Math.floor(progress / (stageLength / 3)));
  document.querySelector("#checkpoint-label").textContent = nextCheckpoint > checkpoint
    ? "CHECKPOINT " + nextCheckpoint
    : (checkpoint === 0 ? "START LINE" : "CHECKPOINT " + checkpoint);
}

function handleProgression() {
  const nextCheckpoint = Math.min(3, Math.floor(progress / (stageLength / 3)));
  if (nextCheckpoint > checkpoint) {
    checkpoint = nextCheckpoint;
    statusText.textContent = checkpoint < 3 ? "CHECKPOINT " + checkpoint + " CLEARED" : "FINAL SECTOR";
  }
  if (progress >= stageLength) completeStage();
}

function updateGame(dt) {
  elapsed += dt;
  const steering = (keys.has("ArrowLeft") || keys.has("a") || keys.has("A") || touch.left ? -1 : 0)
    + (keys.has("ArrowRight") || keys.has("d") || keys.has("D") || touch.right ? 1 : 0);
  const gas = keys.has("ArrowUp") || keys.has("w") || keys.has("W") || touch.gas;
  const brake = keys.has("ArrowDown") || keys.has("s") || keys.has("S") || touch.brake;
  const car = selectedCar();
  const targetSpeed = brake ? 8 : gas ? vehicle.userData.maxSpeed : vehicle.userData.cruiseSpeed;
  speed += (targetSpeed - speed) * Math.min(1, dt * (brake ? 3.5 : 1.35));
  laneOffset += steering * dt * (5.6 + speed * 0.09) * car.steering;
  laneOffset *= Math.pow(0.985, dt * 60);
  laneOffset = THREE.MathUtils.clamp(laneOffset, -8.1, 8.1);

  if (Math.abs(laneOffset) > ROAD_WIDTH / 2 - 1.4) {
    speed = Math.max(8, speed - dt * 22);
    collisionFlash = Math.max(collisionFlash, 0.18);
  }
  progress += speed * dt;
  const x = centerX(progress) + laneOffset;
  const slope = pathSlope(progress);
  vehicle.position.set(x, 0.035 + Math.sin(elapsed * 13) * 0.025, -progress);
  vehicle.rotation.y = -Math.atan(slope) - steering * 0.055;
  const rigs = vehicle.userData.wheelRigs || [];
  for (const rig of rigs) {
    rig.spin.rotation.x -= speed * dt * 1.85;
    rig.pivot.position.y = rig.baseY + Math.sin(elapsed * 15 + rig.phase) * (0.012 + speed * 0.00065);
    rig.pivot.rotation.y = rig.front ? -steering * 0.24 : 0;
  }
  if (vehicleBody) {
    vehicleBody.position.y = 0.018 + Math.sin(elapsed * 15) * (0.012 + speed * 0.00055);
    vehicleBody.rotation.z = THREE.MathUtils.damp(vehicleBody.rotation.z, -steering * 0.035, 5, dt);
    vehicleBody.rotation.x = THREE.MathUtils.damp(vehicleBody.rotation.x, brake ? 0.025 : -0.006, 4, dt);
  }

  // Keep dynamic cast shadows centered around the moving rally car.
  if (sunLight) {
    sunLight.position.set(x - 22, 34, -progress + 21);
    sunLight.target.position.set(x, 0, -progress - 3);
    sunLight.target.updateMatrixWorld();
    sunLight.intensity = 2.55 + Math.sin(elapsed * 0.035) * 0.22;
    hemiLight.intensity = 1.48 + Math.sin(elapsed * 0.035) * 0.08;
  }
  if (motionBlurPass && QUALITY_PRESETS[qualityLevel].blur) {
    motionBlurPass.uniforms.uAmount.value = THREE.MathUtils.clamp((speed - 18) / 48, 0, 1) * (qualityLevel === "ultra" ? 0.026 : 0.014);
    motionBlurPass.uniforms.uDirection.value.set(steering * 0.12, 1.0).normalize();
  }
  if (bloomPass) bloomPass.strength = QUALITY_PRESETS[qualityLevel].bloom + Math.max(0, speed - 30) * 0.002;

  for (const item of tokenObjects) {
    if (item.collected) continue;
    item.mesh.rotation.y += dt * 1.5;
    item.mesh.position.y = 1.35 + Math.sin(elapsed * 3 + item.distance) * 0.12;
    if (Math.abs(progress - item.distance) < 2.7 && Math.abs(laneOffset - item.lane) < 2.4) {
      item.collected = true;
      item.mesh.visible = false;
      tokensCollected += 1;
    }
  }
  for (const item of rockObjects) {
    if (item.hit) continue;
    if (Math.abs(progress - item.distance) < 2.2 && Math.abs(laneOffset - item.lane) < 2.35) {
      item.hit = true;
      item.mesh.visible = false;
      speed = Math.max(10, speed * 0.48);
      collisionFlash = 0.8;
      statusText.textContent = "ROCK STRIKE · SPEED REDUCED";
    }
  }

  const desiredCamera = new THREE.Vector3(x + slope * 2.2, 6.5, -progress + 12.3);
  camera.position.lerp(desiredCamera, Math.min(1, dt * 3.8));
  camera.lookAt(x + slope * 8, 1.0, -progress - 12);
  if (collisionFlash > 0) {
    collisionFlash = Math.max(0, collisionFlash - dt);
    renderer.domElement.style.filter = collisionFlash > 0.35 ? "brightness(1.12)" : "";
  } else {
    renderer.domElement.style.filter = "";
  }
  handleProgression();
  updateHud();
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (state === "running") {
    updateGame(dt);
  } else if (vehicle && (state === "ready" || state === "finished")) {
    vehicle.rotation.y += dt * 0.16;
    if (vehicleBody) vehicleBody.position.y = 0.018 + Math.sin(elapsed * 1.7) * 0.018;
    for (const rig of vehicle.userData.wheelRigs || []) rig.spin.rotation.x += dt * 0.08;
  }
  if (composer && qualityLevel !== "performance") composer.render();
  else renderer.render(scene, camera);
}

function bindInterface() {
  qualityButton.addEventListener("click", () => {
    const index = QUALITY_LEVELS.indexOf(qualityLevel);
    applyQuality(QUALITY_LEVELS[(index + 1) % QUALITY_LEVELS.length]);
  });
  startButton.addEventListener("click", () => {
    if (state === "ready" || state === "finished") resetStage(true);
  });
  pauseButton.addEventListener("click", () => {
    if (state === "running") setState("paused", "RACE PAUSED");
    else if (state === "paused") setState("running", "RALLY IN MOTION");
  });
  resumeButton.addEventListener("click", () => {
    if (state === "paused") setState("running", "RALLY IN MOTION");
  });
  restartButton.addEventListener("click", () => resetStage(true));
  document.querySelector("#igs-pause-restart").addEventListener("click", () => resetStage(true));
  document.querySelector("#igs-drive-again").addEventListener("click", () => resetStage(true));
  document.querySelector("#igs-next-stage").addEventListener("click", continueChampionship);
  document.querySelector("#vehicle-options").addEventListener("click", event => {
    const button = event.target.closest("[data-vehicle]");
    if (button && !button.disabled && state === "ready") chooseVehicle(button.dataset.vehicle);
  });
  document.querySelector("#track-options").addEventListener("click", event => {
    const button = event.target.closest("[data-track]");
    if (button && !button.disabled && state === "ready") chooseTrack(button.dataset.track);
  });

  bindHold("touch-left", "left");
  bindHold("touch-right", "right");
  bindHold("touch-gas", "gas");
  bindHold("touch-brake", "brake");

  window.addEventListener("keydown", (event) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(event.key)) event.preventDefault();
    keys.add(event.key);
    if (event.key === "Escape" || event.key.toLowerCase() === "p") {
      if (state === "running") setState("paused", "RACE PAUSED");
      else if (state === "paused") setState("running", "RALLY IN MOTION");
    }
  });
  window.addEventListener("keyup", (event) => keys.delete(event.key));
  window.addEventListener("blur", () => {
    keys.clear();
    if (state === "running") setState("paused", "RACE PAUSED");
  });
  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    applyQuality(qualityLevel);
  });
}

try {
  createScene();
  bindInterface();
  renderSelections();
  updateHud(true);
  ready = true;
  window.__IGS_RALLY_TEST__ = Object.freeze({
    get ready() { return ready; },
    snapshot: () => ({
      state, progress, speed, laneOffset, tokensCollected, checkpoint, vehicleX: vehicle.position.x,
      coins: profile.coins, selectedVehicle: profile.selectedVehicle, ownedVehicles: [...profile.ownedVehicles],
      selectedTrack: activeTrack.id, unlockedTracks: [...profile.unlockedTracks], completedTracks: [...profile.completedTracks],
      quality: qualityLevel, postProcessing: Boolean(composer), dynamicShadows: Boolean(sunLight?.castShadow),
      touchInput: { ...touch },
      animatedWheels: vehicle.userData.wheelRigs?.length === 4, vehicleModel: selectedCar().id,
      modelClass: vehicle.userData.modelClass, modelParts: vehicle.userData.meshPartCount,
      shadowMapSize: sunLight?.shadow.mapSize.x || 0
    }),
    finishStage: () => completeStage(),
    stepFrame: (delta = 1 / 60) => {
      if (state === "running") updateGame(Math.min(Math.max(delta, 0), 0.05));
    }
  });
  setState("ready", "READY TO RACE");
  animate();
} catch (error) {
  console.error("Rally Horizon failed to initialize:", error);
  statusText.textContent = "GRAPHICS INITIALIZATION FAILED";
  root.dataset.state = "error";
}
