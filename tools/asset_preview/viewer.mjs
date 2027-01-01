import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { normalizeAssetPath, localPathFromPreviewUrl } from "./path_utils.mjs";

const $ = (id) => document.getElementById(id);
const BASE_URL = "https://igs-local.invalid/";
const statusEl = $("status");
const stage = $("viewport");
const rootPicker = $("modelFile");
const folderPicker = $("folderFiles");
const rootSelect = $("rootSelect");
const loadFolderButton = $("loadFolder");
const animationSelect = $("animationSelect");
const materialSelect = $("materialSelect");
const materialDetails = $("materialDetails");
const statsPanel = $("stats");
const progressBar = $("progressBar");
const progressWrap = $("progressWrap");

let renderer, scene, camera, controls, currentRoot = null, mixer = null;
let currentAnimations = [], skeletonHelper = null, gridHelper = null, axesHelper = null;
let activeMaterials = [], uploadedFiles = new Map(), selectedRootPath = "";
let loadGeneration = 0, generatedUrls = new Map(), currentStats = null;
let dracoLoader = null;
const clock = new THREE.Clock();

function status(message, kind = "info") {
  statusEl.textContent = message;
  statusEl.dataset.kind = kind;
}
function setProgress(value) {
  progressWrap.hidden = value === null;
  if (value !== null) progressBar.value = Math.max(0, Math.min(100, value));
}
function disposeObject(root) {
  if (!root) return;
  root.traverse((object) => {
    if (object.geometry) object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material) continue;
      for (const value of Object.values(material)) {
        if (value && value.isTexture) value.dispose();
      }
      material.dispose();
    }
  });
}
function clearGeneratedUrls() {
  for (const url of generatedUrls.values()) URL.revokeObjectURL(url);
  generatedUrls.clear();
}
function initViewer() {
  dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/");
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1422);
  camera = new THREE.PerspectiveCamera(45, 1, 0.01, 10000);
  camera.position.set(4, 3, 5);
  renderer = new THREE.WebGLRenderer({
    antialias: window.devicePixelRatio <= 1.5,
    alpha: false,
    powerPreference: "low-power",
    preserveDrawingBuffer: false
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xdceaff, 0x293244, 2.0));
  const key = new THREE.DirectionalLight(0xffedcf, 2.5);
  key.position.set(4, 8, 5);
  scene.add(key);

  gridHelper = new THREE.GridHelper(20, 20, 0x52627b, 0x283548);
  gridHelper.position.y = -0.002;
  scene.add(gridHelper);
  axesHelper = new THREE.AxesHelper(1.5);
  axesHelper.visible = false;
  scene.add(axesHelper);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.target.set(0, 0.5, 0);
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
  renderer.setAnimationLoop(() => {
    const delta = Math.min(clock.getDelta(), 0.05);
    if (mixer) mixer.update(delta);
    controls.update();
    renderer.render(scene, camera);
  });
}
function safeDisposeCurrent() {
  if (mixer) mixer.stopAllAction();
  mixer = null;
  if (skeletonHelper) {
    scene.remove(skeletonHelper);
    skeletonHelper.dispose?.();
    skeletonHelper = null;
  }
  if (currentRoot) {
    scene.remove(currentRoot);
    disposeObject(currentRoot);
    currentRoot = null;
  }
  currentAnimations = [];
  activeMaterials = [];
  clearGeneratedUrls();
  updateAnimationPanel([]);
  updateMaterialPanel([]);
  statsPanel.textContent = "Load a model to inspect its structure.";
  currentStats = null;
}
function collectStats(root, gltf, fileBytes) {
  let meshes = 0, vertices = 0, triangles = 0, geometryCount = 0;
  const materials = new Set(), textures = new Set(), skins = new Set();
  root.traverse((object) => {
    if (object.isMesh || object.isSkinnedMesh || object.isInstancedMesh) {
      meshes++;
      if (object.geometry) {
        geometryCount++;
        const position = object.geometry.getAttribute("position");
        const count = position?.count || 0;
        vertices += count;
        const elements = object.geometry.index ? object.geometry.index.count : count;
        if (object.isMesh || object.isSkinnedMesh) triangles += Math.floor(elements / 3);
      }
      for (const material of (Array.isArray(object.material) ? object.material : [object.material])) {
        if (!material) continue;
        materials.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      }
    }
    if (object.isSkinnedMesh && object.skeleton) skins.add(object.skeleton);
  });
  const jointCount = [...skins].reduce((max, skin) => Math.max(max, skin.bones?.length || 0), 0);
  let nodes = 0;
  root.traverse(() => nodes++);
  return {
    fileBytes, meshes, geometryCount, vertices, triangles,
    materials: materials.size, textures: textures.size,
    animations: gltf.animations.length, joints: jointCount, nodes
  };
}
function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return "Unknown";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes, index = 0;
  while (value >= 1024 && index < units.length - 1) { value /= 1024; index++; }
  return value.toFixed(index ? 1 : 0) + " " + units[index];
}
function renderStats(stats) {
  currentStats = stats;
  const rows = [
    ["Meshes", stats.meshes], ["Geometry buffers", stats.geometryCount],
    ["Vertices", stats.vertices.toLocaleString()], ["Estimated triangles", stats.triangles.toLocaleString()],
    ["Materials", stats.materials], ["Textures", stats.textures],
    ["Animation clips", stats.animations], ["Largest skeleton", stats.joints + " joints"],
    ["Scene nodes", stats.nodes], ["Selected files", formatBytes(stats.fileBytes)]
  ];
  statsPanel.replaceChildren(...rows.map(([label, value]) => {
    const row = document.createElement("div");
    row.className = "stat";
    const key = document.createElement("span");
    key.textContent = label;
    const val = document.createElement("strong");
    val.textContent = value;
    row.append(key, val);
    return row;
  }));
}
function updateAnimationPanel(animations) {
  animationSelect.replaceChildren();
  animationSelect.add(new Option(animations.length ? "Choose animation…" : "No animations found", ""));
  animations.forEach((clip, index) => animationSelect.add(new Option(clip.name || ("Animation " + (index + 1)), String(index))));
  animationSelect.disabled = animations.length === 0;
  $("playAnimation").disabled = animations.length === 0;
  $("stopAnimation").disabled = animations.length === 0;
}
function materialDescription(material, index) {
  const color = material.color?.getHexString?.() ? "#" + material.color.getHexString() : "n/a";
  const details = [
    material.name || ("Material " + (index + 1)),
    "Type: " + (material.type || "Unknown"),
    "Color: " + color,
    "Roughness: " + (Number.isFinite(material.roughness) ? material.roughness.toFixed(2) : "n/a"),
    "Metalness: " + (Number.isFinite(material.metalness) ? material.metalness.toFixed(2) : "n/a"),
    "Opacity: " + (Number.isFinite(material.opacity) ? material.opacity.toFixed(2) : "n/a"),
    "Transparent: " + Boolean(material.transparent),
    "Maps: " + (["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap"].filter((key) => material[key]?.isTexture).join(", ") || "none detected")
  ];
  materialDetails.textContent = details.join("\n");
}
function updateMaterialPanel(materials) {
  activeMaterials = materials;
  materialSelect.replaceChildren();
  materialSelect.add(new Option(materials.length ? "Choose material…" : "No materials found", ""));
  materials.forEach((material, index) => materialSelect.add(new Option(material.name || ("Material " + (index + 1)), String(index))));
  materialSelect.disabled = materials.length === 0;
  materialDetails.textContent = materials.length ? "Choose a material to inspect its properties." : "No material information available.";
}
function fitCamera(root) {
  const bounds = new THREE.Box3().setFromObject(root);
  if (bounds.isEmpty()) {
    controls.target.set(0, 0, 0);
    camera.position.set(4, 3, 5);
    return;
  }
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const radius = Math.max(size.length() * 0.5, 0.05);
  const distance = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov * 0.5)) * 1.15;
  controls.target.copy(center);
  camera.near = Math.max(0.001, radius / 1000);
  camera.far = Math.max(1000, distance * 100);
  camera.position.copy(center).add(new THREE.Vector3(distance * 0.85, distance * 0.55, distance));
  camera.updateProjectionMatrix();
  controls.update();
}
function collectMaterials(root) {
  const materials = new Set();
  root.traverse((object) => {
    for (const material of (Array.isArray(object.material) ? object.material : [object.material])) {
      if (material) materials.add(material);
    }
  });
  return [...materials];
}
async function loadAsset(rootPath, files, fileBytes) {
  const generation = ++loadGeneration;
  status("Loading model and referenced resources…");
  setProgress(0);
  safeDisposeCurrent();
  uploadedFiles = new Map(files.map((file) => [normalizeAssetPath(file.webkitRelativePath || file.name), file]));
  const manager = new THREE.LoadingManager();
  const unresolved = [];
  manager.setURLModifier((url) => {
    if (url.startsWith("data:") || url.startsWith("blob:")) return url;
    const key = localPathFromPreviewUrl(url, BASE_URL);
    if (key === null) return url;
    const file = uploadedFiles.get(key);
    if (!file) {
      unresolved.push(key);
      return url;
    }
    if (!generatedUrls.has(key)) generatedUrls.set(key, URL.createObjectURL(file));
    return generatedUrls.get(key);
  });
  manager.onProgress = (_url, loaded, total) => {
    if (generation === loadGeneration && total) setProgress((loaded / total) * 100);
  };
  const loader = new GLTFLoader(manager);
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.setDRACOLoader(dracoLoader);
  const encodedPath = normalizeAssetPath(rootPath).split("/").map(encodeURIComponent).join("/");
  try {
    const gltf = await loader.loadAsync(BASE_URL + encodedPath);
    if (generation !== loadGeneration) {
      disposeObject(gltf.scene);
      return;
    }
    currentRoot = gltf.scene;
    scene.add(currentRoot);
    currentAnimations = gltf.animations || [];
    if (currentAnimations.length) mixer = new THREE.AnimationMixer(currentRoot);
    updateAnimationPanel(currentAnimations);
    updateMaterialPanel(collectMaterials(currentRoot));
    fitCamera(currentRoot);
    renderStats(collectStats(currentRoot, gltf, fileBytes));
    if ($("showSkeleton").checked) setSkeleton(true);
    setProgress(null);
    const warningText = unresolved.length ? " Missing local resources: " + [...new Set(unresolved)].join(", ") : "";
    status("Loaded " + rootPath + "." + warningText, unresolved.length ? "warning" : "success");
    document.querySelector(".empty-state").hidden = true;
  } catch (error) {
    if (generation !== loadGeneration) return;
    setProgress(null);
    document.querySelector(".empty-state").hidden = false;
    status("Could not load model: " + (error?.message || error), "error");
  }
}

async function loadLibraryAsset(entry) {
  const generation = ++loadGeneration;
  status("Loading approved library asset: " + entry.path + "…");
  setProgress(0);
  safeDisposeCurrent();
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => {
    if (generation === loadGeneration && total) setProgress((loaded / total) * 100);
  };
  const loader = new GLTFLoader(manager);
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.setDRACOLoader(dracoLoader);
  const encodedPath = entry.path.split("/").map(encodeURIComponent).join("/");
  const modelUrl = new URL("../../assets/game-library/" + encodedPath, import.meta.url);
  try {
    const gltf = await loader.loadAsync(modelUrl.href);
    if (generation !== loadGeneration) { disposeObject(gltf.scene); return; }
    currentRoot = gltf.scene;
    scene.add(currentRoot);
    currentAnimations = gltf.animations || [];
    if (currentAnimations.length) mixer = new THREE.AnimationMixer(currentRoot);
    updateAnimationPanel(currentAnimations);
    updateMaterialPanel(collectMaterials(currentRoot));
    fitCamera(currentRoot);
    renderStats(collectStats(currentRoot, gltf, 0));
    if ($("showSkeleton").checked) setSkeleton(true);
    setProgress(null);
    status("Loaded library asset: " + entry.path + " · " + entry.license, "success");
    document.querySelector(".empty-state").hidden = true;
  } catch (error) {
    if (generation !== loadGeneration) return;
    setProgress(null);
    document.querySelector(".empty-state").hidden = false;
    status("Could not load library asset: " + (error?.message || error), "error");
  }
}
async function initLibraryBrowser() {
  const picker = $("libraryAssets");
  const loadButton = $("loadLibraryAsset");
  const count = $("libraryCount");
  try {
    const response = await fetch("../../assets/game-library/asset-manifest.json", { cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const manifest = await response.json();
    if (manifest.schema_version !== 1 || !Array.isArray(manifest.assets)) throw new Error("Unsupported asset manifest schema");
    const approved = manifest.assets.filter((entry) =>
      entry && entry.redistribution_approved === true &&
      typeof entry.path === "string" && entry.path.trim() &&
      !entry.path.startsWith("/") && !entry.path.includes("\\") &&
      !entry.path.split("/").some((part) => !part || part === "." || part === "..") &&
      /\.(glb|gltf)$/i.test(entry.path)
    );
    picker.replaceChildren(new Option(approved.length ? "Choose a library asset…" : "No approved assets registered", ""));
    approved.forEach((entry, index) => picker.add(new Option((entry.name || entry.path.split("/").pop()) + " · " + (entry.intended_role || "3D asset"), String(index))));
    picker.disabled = approved.length === 0;
    loadButton.disabled = true;
    count.textContent = "Library: " + approved.length + " approved";
    picker.addEventListener("change", () => { loadButton.disabled = picker.value === ""; });
    loadButton.addEventListener("click", () => {
      const entry = approved[Number(picker.value)];
      if (entry) loadLibraryAsset(entry);
    });
    if (!approved.length) status("Library connected. No approved 3D assets are registered yet.", "warning");
  } catch (error) {
    picker.replaceChildren(new Option("Library unavailable", ""));
    picker.disabled = true;
    loadButton.disabled = true;
    count.textContent = "Library: unavailable";
    status("Could not read the asset library manifest: " + (error?.message || error), "warning");
  }
}
function setSkeleton(enabled) {
  if (skeletonHelper) {
    scene.remove(skeletonHelper);
    skeletonHelper.dispose?.();
    skeletonHelper = null;
  }
  if (!enabled || !currentRoot) return;
  let hasSkin = false;
  currentRoot.traverse((object) => { if (object.isSkinnedMesh) hasSkin = true; });
  if (!hasSkin) return;
  skeletonHelper = new THREE.SkeletonHelper(currentRoot);
  skeletonHelper.material.depthTest = false;
  skeletonHelper.renderOrder = 10;
  scene.add(skeletonHelper);
}
function setWireframe(enabled) {
  for (const material of activeMaterials) {
    if ("wireframe" in material) {
      material.wireframe = enabled;
      material.needsUpdate = true;
    }
  }
}
function buildFileList(files) {
  const all = [...files];
  const candidates = all.filter((file) => /\.(glb|gltf)$/i.test(file.name));
  uploadedFiles = new Map(all.map((file) => [normalizeAssetPath(file.webkitRelativePath || file.name), file]));
  rootSelect.replaceChildren();
  candidates.forEach((file) => {
    const path = normalizeAssetPath(file.webkitRelativePath || file.name);
    rootSelect.add(new Option(path, path));
  });
  rootSelect.disabled = candidates.length === 0;
  loadFolderButton.disabled = candidates.length === 0;
  if (candidates.length) {
    rootSelect.value = normalizeAssetPath(candidates[0].webkitRelativePath || candidates[0].name);
    selectedRootPath = rootSelect.value;
    status(all.length + " file(s) selected. Choose the GLB/GLTF root and press Load folder model.");
  } else status("No .glb or .gltf model found in the selected folder.", "warning");
}
rootPicker.addEventListener("change", async () => {
  const file = rootPicker.files?.[0];
  if (!file) return;
  await loadAsset(file.name, [file], file.size);
  rootPicker.value = "";
});
folderPicker.addEventListener("change", () => buildFileList(folderPicker.files || []));
rootSelect.addEventListener("change", () => { selectedRootPath = rootSelect.value; });
loadFolderButton.addEventListener("click", async () => {
  const files = [...(folderPicker.files || [])];
  const rootFile = uploadedFiles.get(selectedRootPath);
  if (!rootFile) return status("The selected root model was not found in the uploaded folder.", "error");
  await loadAsset(selectedRootPath, files, files.reduce((sum, file) => sum + file.size, 0));
});
stage.addEventListener("dragover", (event) => { event.preventDefault(); stage.classList.add("dragging"); });
stage.addEventListener("dragleave", () => stage.classList.remove("dragging"));
stage.addEventListener("drop", async (event) => {
  event.preventDefault();
  stage.classList.remove("dragging");
  const file = [...(event.dataTransfer?.files || [])].find((item) => /\.(glb|gltf)$/i.test(item.name));
  if (!file) return status("Drop a GLB file here. For GLTF with external files, use folder import.", "warning");
  await loadAsset(file.name, [file], file.size);
});
$("resetCamera").addEventListener("click", () => { if (currentRoot) fitCamera(currentRoot); });
$("showGrid").addEventListener("change", (event) => { gridHelper.visible = event.target.checked; });
$("showAxes").addEventListener("change", (event) => { axesHelper.visible = event.target.checked; });
$("showSkeleton").addEventListener("change", (event) => setSkeleton(event.target.checked));
$("wireframe").addEventListener("change", (event) => setWireframe(event.target.checked));
materialSelect.addEventListener("change", () => {
  if (materialSelect.value === "") {
    materialDetails.textContent = "Choose a material to inspect its properties.";
    return;
  }
  const material = activeMaterials[Number(materialSelect.value)];
  if (material) materialDescription(material, Number(materialSelect.value));
});
$("playAnimation").addEventListener("click", () => {
  const index = Number(animationSelect.value);
  const clip = currentAnimations[index];
  if (!clip || !mixer) return;
  mixer.stopAllAction();
  mixer.clipAction(clip).reset().setEffectiveTimeScale(Number($("playbackSpeed").value)).play();
});
$("stopAnimation").addEventListener("click", () => { mixer?.stopAllAction(); });
$("playbackSpeed").addEventListener("change", () => {
  if (mixer) mixer.timeScale = Number($("playbackSpeed").value);
});
$("exportReport").addEventListener("click", () => {
  if (!currentStats) return status("Load a model before exporting a report.", "warning");
  const data = {
    generatedAt: new Date().toISOString(), tool: "IGS Asset Preview", stats: currentStats,
    materials: activeMaterials.map((material, index) => ({
      index, name: material.name || ("Material " + (index + 1)), type: material.type,
      roughness: material.roughness ?? null, metalness: material.metalness ?? null,
      transparent: Boolean(material.transparent), opacity: material.opacity ?? null
    })),
    animations: currentAnimations.map((clip) => ({ name: clip.name, durationSeconds: clip.duration, tracks: clip.tracks.length }))
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = "igs-asset-preview-report.json"; anchor.click();
  URL.revokeObjectURL(url);
});
$("saveScreenshot").addEventListener("click", () => {
  if (!currentRoot) return status("Load a model before saving a screenshot.", "warning");
  renderer.render(scene, camera);
  renderer.domElement.toBlob((blob) => {
    if (!blob) return status("Screenshot capture failed.", "error");
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "igs-asset-preview.png"; anchor.click();
    URL.revokeObjectURL(url);
  }, "image/png");
});

initViewer();
initLibraryBrowser();
window.addEventListener("beforeunload", () => {
  dracoLoader?.dispose();
  controls?.dispose();
  renderer?.dispose();
});
status("Ready. Load a GLB file or choose a folder containing a GLTF model.");
