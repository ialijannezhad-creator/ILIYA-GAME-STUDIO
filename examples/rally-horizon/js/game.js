import * as THREE from "three";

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
  const orange = makeMaterial(car.color, 0.38, 0.18);
  const dark = makeMaterial("#202c31", 0.56, 0.25);
  const glass = new THREE.MeshStandardMaterial({ color: "#a9d6d9", roughness: 0.16, metalness: 0.16 });
  const metal = makeMaterial("#aeb8ad", 0.3, 0.7);
  const tyre = new THREE.MeshStandardMaterial({ color: "#15191a", roughness: 0.96 });
  addBox(group, [2.15, 0.58, 4.05], orange, [0, 0.82, 0]);
  addBox(group, [1.7, 0.73, 1.95], dark, [0, 1.42, 0.42]);
  addBox(group, [1.52, 0.52, 1.52], glass, [0, 1.48, 0.31], false);
  addBox(group, [1.95, 0.13, 0.52], orange, [0, 1.02, -1.74]);
  addBox(group, [2.18, 0.12, 0.17], dark, [0, 0.63, 1.91]);
  addBox(group, [2.35, 0.13, 0.2], dark, [0, 1.17, 1.55]);
  for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.15, 0.08), new THREE.MeshBasicMaterial({ color: "#f7e3a4" }));
    lamp.position.set(side * 0.74, 0.89, -2.04);
    group.add(lamp);
    const rear = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.08), new THREE.MeshBasicMaterial({ color: "#ff5b42" }));
    rear.position.set(side * 0.78, 0.84, 2.04);
    group.add(rear);
  }
  for (const x of [-1.08, 1.08]) {
    for (const z of [-1.28, 1.28]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.34, 16), tyre);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.48, z);
      wheel.castShadow = true;
      group.add(wheel);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.355, 12), metal);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(x, 0.48, z);
      group.add(hub);
      wheels.push(wheel);
    }
  }
  if (car.id !== "trailfox") {
    const stripeMaterial = new THREE.MeshStandardMaterial({ color: car.id === "dust-runner" ? "#d9edf2" : "#f5e2c9", metalness: 0.25, roughness: 0.35 });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 3.6), stripeMaterial);
    stripe.position.set(0, 1.125, -0.08);
    group.add(stripe);
  }
  group.traverse((node) => {
    if (node.isMesh) node.receiveShadow = true;
  });
  group.scale.setScalar(car.scale);
  group.userData.maxSpeed = car.maxSpeed;
  group.userData.cruiseSpeed = car.cruiseSpeed;
  group.userData.steering = car.steering;
  group.position.set(centerX(0), 0, 0);
  vehicle = group;
  scene.add(vehicle);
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
  scene.background = new THREE.Color(activeTrack.sky);
  scene.fog = new THREE.Fog(activeTrack.sky, 95, 420);
  worldRoot = new THREE.Group();
  scene.add(worldRoot);
  camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 650);
  camera.position.set(0, 6.3, 11.8);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1.25 : 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  root.prepend(renderer.domElement);

  const hemi = new THREE.HemisphereLight("#e6f5ed", "#53614e", 1.7);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff1cf", 2.5);
  sun.position.set(-26, 38, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -34;
  sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 45;
  sun.shadow.camera.bottom = -30;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 100;
  sun.shadow.bias = -0.00025;
  scene.add(sun);
  scene.add(sun.target);

  createTrack();
  createPickupsAndHazards();
  createVehicle();
  camera.lookAt(0, 1, -10);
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
  for (const wheel of wheels) wheel.rotation.x -= speed * dt * 1.6;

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
  if (state === "running") updateGame(dt);
  renderer.render(scene, camera);
}

function bindInterface() {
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1.25 : 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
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
    snapshot: () => ({ state, progress, speed, laneOffset, tokensCollected, checkpoint, vehicleX: vehicle.position.x, coins: profile.coins, selectedVehicle: profile.selectedVehicle, ownedVehicles: [...profile.ownedVehicles], selectedTrack: activeTrack.id, unlockedTracks: [...profile.unlockedTracks], completedTracks: [...profile.completedTracks] }),
    finishStage: () => completeStage()
  });
  setState("ready", "READY TO RACE");
  animate();
} catch (error) {
  console.error("Rally Horizon failed to initialize:", error);
  statusText.textContent = "GRAPHICS INITIALIZATION FAILED";
  root.dataset.state = "error";
}
