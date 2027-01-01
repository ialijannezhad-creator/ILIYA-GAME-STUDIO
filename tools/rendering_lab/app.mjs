import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  getRenderingProfile, createRenderer, applyRenderingProfile, createLightingRig,
  createPBRMaterial, applyPBRToScene
} from "./rendering_runtime.mjs";
import { createPostProcessing } from "./postprocessing.mjs";
import { profileGraphics } from "../graphics_profiler.mjs";

const $ = (id) => document.getElementById(id);
const viewport = $("viewport");
const statusEl = $("status");
const loadingEl = $("loading");
const profileSelect = $("profile");
let renderer;
let scene;
let camera;
let controls;
let lighting;
let post;
let modelRoot = null;
let demoRoot = null;
let environmentTarget = null;
let currentAtmosphere = null;
let selectedProfile = "balanced";
let shadowsEnabled = true;
let fogEnabled = true;
let bloomEnabled = false;
let ready = false;
let lastReport = null;
let lastFrame = 0;

const clock = new THREE.Clock();

function setStatus(message, kind = "info") {
  statusEl.textContent = message;
  statusEl.dataset.kind = kind;
}

function disposeTree(root) {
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

function makeDemoScene() {
  demoRoot = new THREE.Group();
  demoRoot.name = "IGS_Rendering_Demo";
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 90),
    createPBRMaterial(THREE, { color: 0x53634f, roughness: 0.92 })
  );
  floor.name = "Ground";
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.06;
  floor.userData.igsCastShadow = false;
  demoRoot.add(floor);

  const plinthMaterial = createPBRMaterial(THREE, { color: 0x4c5c70, roughness: 0.34, metalness: 0.62, physical: true, clearcoat: 0.25 });
  const bodyMaterial = createPBRMaterial(THREE, { color: 0xc67c40, roughness: 0.28, metalness: 0.64, physical: true, clearcoat: 0.8 });
  const chromeMaterial = createPBRMaterial(THREE, { color: 0xc9d8e9, roughness: 0.18, metalness: 0.92 });
  const ceramicMaterial = createPBRMaterial(THREE, { color: 0x5b9dba, roughness: 0.22, metalness: 0.16, physical: true, clearcoat: 0.72 });

  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.82, 0.24, 64), plinthMaterial);
  pedestal.position.set(0, 0.12, 0);
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  demoRoot.add(pedestal);

  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.86, 64, 48), bodyMaterial);
  orb.position.set(0, 1.42, 0);
  orb.castShadow = true;
  orb.receiveShadow = true;
  demoRoot.add(orb);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.055, 18, 120), chromeMaterial);
  ring.rotation.x = Math.PI * 0.28;
  ring.position.set(0, 1.42, 0);
  ring.castShadow = true;
  demoRoot.add(ring);

  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.42, 2.0, 48), ceramicMaterial);
  column.position.set(-3.2, 0.96, -0.4);
  column.castShadow = true;
  column.receiveShadow = true;
  demoRoot.add(column);

  const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.58, 0.18, 100, 16), chromeMaterial);
  knot.position.set(3.0, 1.22, -0.25);
  knot.castShadow = true;
  knot.receiveShadow = true;
  demoRoot.add(knot);

  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.62, 40, 32), ceramicMaterial);
  sphere.position.set(2.8, 0.7, 2.4);
  sphere.castShadow = true;
  sphere.receiveShadow = true;
  demoRoot.add(sphere);

  for (let i = 0; i < 5; i++) {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.5, 0.5),
      createPBRMaterial(THREE, { color: [0x9aafc3, 0x657f9b, 0xc18d62, 0x879b79, 0x7b88ac][i], roughness: 0.55, metalness: 0.22 })
    );
    box.position.set(-3.3 + i * 0.55, 0.29, 2.4);
    box.rotation.y = i * 0.24;
    box.castShadow = true;
    demoRoot.add(box);
  }

  scene.add(demoRoot);
}

function updateMetrics() {
  if (!renderer || !scene) return;
  try {
    const target = selectedProfile === "mobile" ? "mobile" : "desktop";
    const report = profileGraphics(scene, renderer, { target, composer: post?.composer });
    lastReport = report;
    $("metric-draw").textContent = report.renderer.render.calls.toLocaleString();
    $("metric-triangles").textContent = report.renderer.render.triangles.toLocaleString();
    $("metric-ratio").textContent = report.renderer.pixelRatio.toFixed(2) + "×";
    const pixels = report.lights.totalShadowMapPixels;
    $("metric-shadow").textContent = shadowsEnabled ? (pixels / 1000000).toFixed(1) + " MP" : "Off";
  } catch (error) {
    setStatus("Profiler warning: " + (error?.message || error), "warning");
  }
}

function setAtmosphere(enabled) {
  fogEnabled = Boolean(enabled);
  scene.fog = fogEnabled ? new THREE.FogExp2(0x8b9cad, selectedProfile === "mobile" ? 0.006 : 0.004) : null;
}

function applyProfile(profileId) {
  selectedProfile = profileId;
  const profile = getRenderingProfile(profileId);
  const applied = applyRenderingProfile(THREE, renderer, scene, profileId, {
    shadows: shadowsEnabled,
    exposure: Number($("exposure").value)
  });
  lighting.sun.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
  lighting.sun.shadow.map?.dispose?.();
  lighting.sun.shadow.needsUpdate = true;
  lighting.setShadows(shadowsEnabled);
  $("shadows").checked = shadowsEnabled;
  $("bloom").checked = bloomEnabled;
  post.setBloom(bloomEnabled, { strength: profileId === "high" ? 0.42 : 0.28 });
  setAtmosphere(fogEnabled);
  renderer.setSize(viewport.clientWidth, viewport.clientHeight, false);
  post.resize(viewport.clientWidth, viewport.clientHeight);
  setStatus(profile.label + " rendering profile applied. Pixel ratio " + applied.pixelRatio.toFixed(2) + ".", "success");
  updateMetrics();
}

function setShadows(enabled) {
  shadowsEnabled = Boolean(enabled);
  lighting.setShadows(shadowsEnabled);
  applyRenderingProfile(THREE, renderer, scene, selectedProfile, {
    shadows: shadowsEnabled,
    exposure: Number($("exposure").value)
  });
  lighting.sun.shadow.mapSize.set(getRenderingProfile(selectedProfile).shadowMapSize, getRenderingProfile(selectedProfile).shadowMapSize);
  lighting.sun.shadow.map?.dispose?.();
  lighting.sun.shadow.needsUpdate = true;
  updateMetrics();
}

function createEnvironment() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const room = new RoomEnvironment();
  environmentTarget = pmrem.fromScene(room, 0.04);
  scene.environment = environmentTarget.texture;
  pmrem.dispose();
  disposeTree(room);
}

function fitCamera(root) {
  const bounds = new THREE.Box3().setFromObject(root);
  if (bounds.isEmpty()) return;
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const radius = Math.max(size.length() * 0.5, 0.2);
  const distance = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov * 0.5)) * 1.45;
  controls.target.copy(center);
  camera.near = Math.max(0.01, radius / 1000);
  camera.far = Math.max(1000, distance * 100);
  camera.position.copy(center).add(new THREE.Vector3(distance * 0.9, distance * 0.6, distance));
  camera.updateProjectionMatrix();
  controls.update();
}

function clearModel() {
  if (!modelRoot) return;
  scene.remove(modelRoot);
  disposeTree(modelRoot);
  modelRoot = null;
}

async function loadModel(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".glb")) {
    setStatus("Choose a self-contained .glb file. The general asset preview accepts multi-file .gltf folders.", "warning");
    return;
  }
  if (file.size > 150 * 1024 * 1024) {
    setStatus("This lab limits GLB files to 150 MB.", "warning");
    return;
  }
  loadingEl.hidden = false;
  setStatus("Loading " + file.name + " locally…");
  clearModel();
  try {
    const loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/");
    loader.setDRACOLoader(draco);
    loader.setMeshoptDecoder(MeshoptDecoder);
    const data = await file.arrayBuffer();
    const gltf = await new Promise((resolve, reject) => loader.parse(data, "", resolve, reject));
    if (!gltf.scene) throw new Error("The GLB does not contain a default scene.");
    modelRoot = gltf.scene;
    modelRoot.name = "Loaded_GLb_Model";
    scene.add(modelRoot);
    applyRenderingProfile(THREE, renderer, scene, selectedProfile, { shadows: shadowsEnabled, exposure: Number($("exposure").value) });
    fitCamera(modelRoot);
    setStatus("Loaded " + file.name + ". It remains local in this browser session.", "success");
    updateMetrics();
    draco.dispose();
  } catch (error) {
    setStatus("Could not load model: " + (error?.message || error), "error");
  } finally {
    loadingEl.hidden = true;
  }
}

function exportReport() {
  updateMetrics();
  const payload = {
    schema: "igs.rendering-lab-report.v1",
    exportedAt: new Date().toISOString(),
    profile: selectedProfile,
    controls: {
      shadows: shadowsEnabled,
      fog: fogEnabled,
      bloom: bloomEnabled,
      exposure: Number($("exposure").value),
      roughness: Number($("roughness").value),
      metalness: Number($("metalness").value),
      lightIntensity: Number($("light-intensity").value)
    },
    rendering: lastReport,
    notes: [
      "renderer.info and the graphics profiler counters are diagnostic counters, not a substitute for GPU timing.",
      "Browser performance does not reproduce a specific phone GPU or thermal state.",
      "Imported model files remain in the browser session and are not uploaded."
    ]
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "igs-rendering-report.json";
  anchor.click();
  URL.revokeObjectURL(url);
}

function init() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8b9cad);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1500);
  camera.position.set(8, 6, 11);
  renderer = createRenderer(THREE, { profile: "balanced" });
  renderer.domElement.setAttribute("aria-label", "Three-dimensional rendering preview");
  viewport.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.target.set(0, 1.2, 0);
  controls.maxDistance = 150;

  createEnvironment();
  lighting = createLightingRig(THREE, scene, { shadowMapSize: 1024, intensity: 1 });
  makeDemoScene();
  post = createPostProcessing(THREE, renderer, scene, camera, { enabled: false, strength: 0.42 });
  applyProfile("balanced");
  const resize = () => {
    const width = Math.max(1, viewport.clientWidth);
    const height = Math.max(1, viewport.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    post.resize(width, height);
  };
  new ResizeObserver(resize).observe(viewport);
  resize();

  renderer.setAnimationLoop(() => {
    const delta = Math.min(clock.getDelta(), 0.05);
    const now = performance.now();
    if (demoRoot && now - lastFrame > 1000) {
      demoRoot.rotation.y += 0.0009;
      lastFrame = now;
    }
    controls.update();
    post.render();
    if (now - lastMetricsAt > 1200) {
      lastMetricsAt = now;
      updateMetrics();
    }
  });
  ready = true;
  setStatus("Rendering Lab ready. Adjust a profile or load a GLB model.", "success");
}

let lastMetricsAt = 0;

try {
  init();
} catch (error) {
  setStatus("Renderer initialization failed: " + (error?.message || error), "error");
}

$("profile").addEventListener("change", () => {
  if (ready) applyProfile(profileSelect.value);
});
$("exposure").addEventListener("input", () => {
  $("exposure-label").textContent = Number($("exposure").value).toFixed(2);
  if (ready) applyRenderingProfile(THREE, renderer, scene, selectedProfile, { shadows: shadowsEnabled, exposure: Number($("exposure").value) });
});
$("shadows").addEventListener("change", () => { if (ready) setShadows($("shadows").checked); });
$("fog").addEventListener("change", () => { if (ready) { setAtmosphere($("fog").checked); updateMetrics(); } });
$("bloom").addEventListener("change", () => {
  bloomEnabled = $("bloom").checked;
  if (post) post.setBloom(bloomEnabled);
  updateMetrics();
});
$("roughness").addEventListener("input", () => {
  $("roughness-label").textContent = Number($("roughness").value).toFixed(2);
  if (!ready) return;
  const target = modelRoot || demoRoot;
  if (target) {
    applyPBRToScene(target, { roughness: Number($("roughness").value), metalness: Number($("metalness").value), force: true });
  }
});
$("metalness").addEventListener("input", () => {
  $("metalness-label").textContent = Number($("metalness").value).toFixed(2);
  if (!ready) return;
  applyPBRToScene(modelRoot || demoRoot, { roughness: Number($("roughness").value), metalness: Number($("metalness").value), force: true });
});
$("light-intensity").addEventListener("input", () => {
  const value = Number($("light-intensity").value);
  $("light-label").textContent = value.toFixed(2);
  lighting?.setIntensity(value);
});
$("model-file").addEventListener("change", async () => {
  const file = $("model-file").files?.[0];
  await loadModel(file);
  $("model-file").value = "";
});
$("reset-scene").addEventListener("click", () => {
  clearModel();
  fitCamera(demoRoot);
  setStatus("Demo rendering scene restored.", "success");
  updateMetrics();
});
$("export-report").addEventListener("click", exportReport);

window.addEventListener("beforeunload", () => {
  renderer?.setAnimationLoop(null);
  clearModel();
  lighting?.dispose();
  post?.dispose();
  environmentTarget?.dispose?.();
  renderer?.dispose();
});
