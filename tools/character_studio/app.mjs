import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { inspectCharacter, createCharacterAnimator, CHARACTER_STATES } from "../character_animation.mjs";

const $ = (id) => document.getElementById(id);
const stage = $("viewport");
const fileInput = $("character-file");
const statusEl = $("status");
const emptyState = $("empty-state");
const clipSelect = $("clip-select");
const summaryEl = $("summary");
const animationMapEl = $("animation-map");
const bonesEl = $("bones");
const stateButtons = [...document.querySelectorAll("[data-state]")];

let renderer;
let scene;
let camera;
let controls;
let characterRoot = null;
let characterAnimator = null;
let skeletonHelper = null;
let auditReport = null;
let originalFileName = "";
let lastBounds = null;
let lastRenderedState = "none";
const clock = new THREE.Clock();

function setStatus(message, kind = "info") {
  statusEl.textContent = message;
  statusEl.dataset.kind = kind;
}

function disposeObject(root) {
  if (!root) return;
  root.traverse((object) => {
    object.geometry?.dispose?.();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material) continue;
      for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
      material.dispose?.();
    }
  });
}

function clearCurrentCharacter() {
  if (characterAnimator) characterAnimator.dispose();
  characterAnimator = null;
  if (skeletonHelper) {
    scene.remove(skeletonHelper);
    skeletonHelper.dispose?.();
    skeletonHelper = null;
  }
  if (characterRoot) {
    scene.remove(characterRoot);
    disposeObject(characterRoot);
    characterRoot = null;
  }
  auditReport = null;
  lastBounds = null;
  $("show-skeleton").checked = false;
  $("show-skeleton").disabled = true;
  $("fit-camera").disabled = true;
  $("export-report").disabled = true;
  $("speed").disabled = true;
  clipSelect.replaceChildren(new Option("No clips found", ""));
  clipSelect.disabled = true;
  $("play-clip").disabled = true;
  for (const button of stateButtons) {
    button.disabled = true;
    button.classList.remove("active");
  }
  summaryEl.innerHTML = "<p>Load a character to inspect its rig and animation set.</p>";
  animationMapEl.innerHTML = "<p>Semantic animation mapping will appear here.</p>";
  bonesEl.innerHTML = "<p>Bone hierarchy will appear here.</p>";
}

function init() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x111c2d);
  camera = new THREE.PerspectiveCamera(44, 1, 0.01, 10000);
  camera.position.set(3.6, 2.4, 4.6);
  renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio <= 1.5, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  stage.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xdceaff, 0x263246, 2.0));
  const key = new THREE.DirectionalLight(0xffe5c2, 2.5);
  key.position.set(4, 8, 5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x9fc5ff, 0.8);
  fill.position.set(-5, 3, -4);
  scene.add(fill);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(12, 64),
    new THREE.MeshStandardMaterial({ color: 0x1b2939, roughness: 0.98, metalness: 0 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.012;
  floor.receiveShadow = true;
  scene.add(floor);
  const grid = new THREE.GridHelper(20, 40, 0x52677f, 0x28394d);
  grid.position.y = 0;
  grid.name = "IGS_Character_Grid";
  scene.add(grid);
  $("show-grid").addEventListener("change", () => { grid.visible = $("show-grid").checked; });

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.target.set(0, 1, 0);
  controls.minDistance = 0.05;
  controls.maxDistance = 10000;

  const resize = () => {
    const width = Math.max(1, stage.clientWidth);
    const height = Math.max(1, stage.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  };
  new ResizeObserver(resize).observe(stage);
  resize();

  const draco = new DRACOLoader();
  draco.setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/");
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  loader.setMeshoptDecoder(MeshoptDecoder);

  renderer.setAnimationLoop(() => {
    const delta = Math.min(clock.getDelta(), 0.05);
    characterAnimator?.update(delta);
    if (characterAnimator && characterAnimator.state !== lastRenderedState) {
      lastRenderedState = characterAnimator.state;
      updateStateButtons();
    }
    controls.update();
    renderer.render(scene, camera);
  });

  return loader;
}

function fitCamera(root) {
  const bounds = new THREE.Box3().setFromObject(root);
  lastBounds = bounds;
  if (bounds.isEmpty()) return;
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const radius = Math.max(size.length() * 0.5, 0.08);
  const distance = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov * 0.5)) * 1.2;
  controls.target.copy(center);
  camera.near = Math.max(0.001, radius / 1500);
  camera.far = Math.max(1000, distance * 100);
  camera.position.copy(center).add(new THREE.Vector3(distance * 0.8, distance * 0.5, distance));
  camera.updateProjectionMatrix();
  controls.update();
}

function addMetric(container, label, value) {
  const item = document.createElement("div");
  item.className = "metric";
  const name = document.createElement("span");
  name.textContent = label;
  const number = document.createElement("strong");
  number.textContent = String(value);
  item.append(name, number);
  container.append(item);
}

function renderAudit(report) {
  summaryEl.replaceChildren();
  const readiness = document.createElement("div");
  readiness.className = "readiness " + (report.rigReady ? "ready" : "unready");
  readiness.textContent = report.rigReady ? "RIG READY — skinned mesh and bones detected" : "RIG NOT READY — skeletal skinning is incomplete";
  summaryEl.append(readiness);

  const grid = document.createElement("div");
  grid.className = "summary-grid";
  for (const [label, value] of [
    ["Meshes", report.meshCount],
    ["Skinned meshes", report.skinnedMeshCount],
    ["Bones", report.boneCount],
    ["Vertices", report.vertexCount.toLocaleString()],
    ["Animation clips", report.animations.length],
    ["Materials", report.materialCount]
  ]) addMetric(grid, label, value);
  summaryEl.append(grid);

  const file = document.createElement("p");
  file.className = "hint";
  file.textContent = "File: " + originalFileName;
  summaryEl.append(file);

  const problems = report.issues.filter((issue) => issue.severity !== "info");
  if (problems.length) {
    const note = document.createElement("p");
    note.className = "hint";
    note.textContent = problems.length + " rig/asset warning(s): " + problems.map((item) => item.message).join(" ");
    summaryEl.append(note);
  }
}

function renderAnimationMap(report) {
  animationMapEl.replaceChildren();
  for (const state of CHARACTER_STATES) {
    const row = document.createElement("div");
    row.className = "mapping-row";
    const label = document.createElement("span");
    label.textContent = state.toUpperCase();
    const value = document.createElement("strong");
    const names = report.availableStates[state] || [];
    value.textContent = names.length ? names.join(", ") : "NOT FOUND";
    if (!names.length) value.classList.add("missing");
    row.append(label, value);
    animationMapEl.append(row);
  }
  clipSelect.replaceChildren();
  if (!report.animations.length) clipSelect.add(new Option("No animation clips found", ""));
  report.animations.forEach((clip) => clipSelect.add(new Option(clip.name + " · " + clip.duration.toFixed(2) + "s", String(clip.index))));
  clipSelect.disabled = report.animations.length === 0;
  $("play-clip").disabled = report.animations.length === 0;
}

function renderBones(report) {
  bonesEl.replaceChildren();
  if (!report.boneNames.length) {
    bonesEl.textContent = "No skeleton bones detected.";
    return;
  }
  const list = document.createElement("ol");
  for (const name of report.boneNames.slice(0, 100)) {
    const item = document.createElement("li");
    item.textContent = name;
    list.append(item);
  }
  bonesEl.append(list);
  if (report.boneNames.length > 100) {
    const more = document.createElement("p");
    more.className = "hint";
    more.textContent = "Showing first 100 of " + report.boneNames.length + " bones.";
    bonesEl.append(more);
  }
}

function updateStateButtons() {
  const available = new Set(characterAnimator?.availableStates || []);
  for (const button of stateButtons) {
    const state = button.dataset.state;
    button.disabled = !available.has(state);
    button.classList.toggle("active", characterAnimator?.state === state);
  }
}

function playSemanticState(state) {
  if (!characterAnimator) return;
  const ok = characterAnimator.setState(state);
  updateStateButtons();
  if (ok) setStatus("Playing " + state + " animation.", "success");
  else setStatus("No animation clip was found for " + state + ".", "warning");
}

async function loadCharacter(file, loader) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".glb")) {
    setStatus("Choose a .glb file. For multi-file .gltf assets, use the general asset preview.", "warning");
    return;
  }
  if (file.size > 150 * 1024 * 1024) {
    setStatus("This Character Studio build limits GLB files to 150 MB.", "warning");
    return;
  }
  setStatus("Reading " + file.name + " locally…");
  clearCurrentCharacter();
  try {
    const data = await file.arrayBuffer();
    const gltf = await new Promise((resolve, reject) => loader.parse(data, "", resolve, reject));
    if (!gltf.scene) throw new Error("The GLB file has no default scene.");
    characterRoot = gltf.scene;
    originalFileName = file.name;
    scene.add(characterRoot);
    characterRoot.updateMatrixWorld(true);
    auditReport = inspectCharacter(characterRoot, gltf.animations || []);
    characterAnimator = createCharacterAnimator(THREE, characterRoot, gltf.animations || [], { autoPlay: false });
    fitCamera(characterRoot);
    renderAudit(auditReport);
    renderAnimationMap(auditReport);
    renderBones(auditReport);
    $("fit-camera").disabled = false;
    $("show-skeleton").disabled = auditReport.skinnedMeshCount === 0;
    $("export-report").disabled = false;
    $("speed").disabled = gltf.animations.length === 0;
    updateStateButtons();
    emptyState.hidden = true;
    setStatus("Loaded " + file.name + ". The model remains local to this browser session.", "success");
  } catch (error) {
    clearCurrentCharacter();
    emptyState.hidden = false;
    setStatus("Could not load character: " + (error?.message || error), "error");
  }
}

function setSkeletonVisible(enabled) {
  if (skeletonHelper) {
    scene.remove(skeletonHelper);
    skeletonHelper.dispose?.();
    skeletonHelper = null;
  }
  if (!enabled || !characterRoot || !auditReport?.skinnedMeshCount) return;
  skeletonHelper = new THREE.SkeletonHelper(characterRoot);
  skeletonHelper.material.depthTest = false;
  skeletonHelper.renderOrder = 20;
  scene.add(skeletonHelper);
}

function exportReport() {
  if (!auditReport) return;
  const payload = {
    ...auditReport,
    file: originalFileName,
    exportedAt: new Date().toISOString(),
    playback: {
      supportedStates: characterAnimator?.availableStates || [],
      note: "Animation clip mapping and rig structure only; this report does not validate artistic quality or game physics."
    },
    limitations: [
      "No automatic rig generation or skin-weight painting is performed.",
      "Animation playback requires suitable clips already embedded in the GLB.",
      "The animator controls animation clips; game movement, collision, ground detection and root motion are handled by the host game.",
      "Previewing in a desktop browser does not benchmark a specific mobile device."
    ]
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "igs-character-audit.json";
  anchor.click();
  URL.revokeObjectURL(url);
}

let loader;
try {
  loader = init();
} catch (error) {
  setStatus("WebGL initialization failed: " + (error?.message || error), "error");
}

fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  await loadCharacter(file, loader);
  fileInput.value = "";
});

stateButtons.forEach((button) => button.addEventListener("click", () => playSemanticState(button.dataset.state)));
$("fit-camera").addEventListener("click", () => { if (characterRoot) fitCamera(characterRoot); });
$("show-skeleton").addEventListener("change", () => setSkeletonVisible($("show-skeleton").checked));
$("export-report").addEventListener("click", exportReport);
$("play-clip").addEventListener("click", () => {
  if (!characterAnimator || !clipSelect.value) return;
  const result = characterAnimator.playClip(Number(clipSelect.value), { loop: true });
  updateStateButtons();
  setStatus(result ? "Playing selected clip in a loop." : "Could not play the selected clip.", result ? "success" : "warning");
});
$("speed").addEventListener("input", () => {
  const rate = Number($("speed").value);
  $("speed-value").textContent = rate.toFixed(2) + "×";
  characterAnimator?.setPlaybackRate(rate);
});

window.addEventListener("beforeunload", () => {
  characterAnimator?.dispose();
  if (characterRoot) disposeObject(characterRoot);
  renderer?.setAnimationLoop(null);
  renderer?.dispose();
});
