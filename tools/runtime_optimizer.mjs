import * as THREE from "three";

const RENDERABLE = (object) => object?.isMesh || object?.isSkinnedMesh || object?.isInstancedMesh;

function hasMorphTargets(mesh) {
  if (mesh.morphTargetInfluences?.length) return true;
  const attributes = mesh.geometry?.morphAttributes || {};
  return Object.values(attributes).some((items) => Array.isArray(items) && items.length > 0);
}

function isAnimatedHierarchy(mesh) {
  let cursor = mesh;
  while (cursor) {
    if (cursor.userData?.igsAnimated === true) return true;
    cursor = cursor.parent;
  }
  return false;
}

function isEffectivelyVisible(mesh) {
  let cursor = mesh;
  while (cursor) {
    if (cursor.visible === false) return false;
    cursor = cursor.parent;
  }
  return true;
}

function getSkipReason(mesh, options) {
  if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.isInstancedMesh) return "not-static-mesh";
  if (!mesh.parent) return "no-parent";
  if (mesh.children.length) return "has-children";
  if (mesh.userData?.igsNoBatch === true) return "opted-out";
  if (!options.assumeStatic && mesh.userData?.igsStatic !== true) return "not-marked-static";
  if (isAnimatedHierarchy(mesh)) return "animated-hierarchy";
  if (hasMorphTargets(mesh)) return "morph-targets";
  if (!isEffectivelyVisible(mesh)) return "not-visible";
  if (!mesh.geometry || !mesh.material || Array.isArray(mesh.material)) return "unsupported-material";
  if (mesh.material.transparent === true) return "transparent-material";
  if (mesh.material.visible === false) return "hidden-material";
  if (mesh.material.isShaderMaterial || mesh.material.isRawShaderMaterial) return "custom-shader";
  if (mesh.customDepthMaterial || mesh.customDistanceMaterial) return "custom-shadow-material";
  if (
    mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender ||
    mesh.onAfterRender !== THREE.Object3D.prototype.onAfterRender ||
    mesh.onBeforeShadow !== THREE.Object3D.prototype.onBeforeShadow ||
    mesh.onAfterShadow !== THREE.Object3D.prototype.onAfterShadow
  ) return "custom-render-hook";
  return null;
}

function batchKey(mesh) {
  return [
    mesh.parent.uuid,
    mesh.geometry.uuid,
    mesh.material.uuid,
    mesh.renderOrder,
    mesh.castShadow ? 1 : 0,
    mesh.receiveShadow ? 1 : 0,
    mesh.frustumCulled ? 1 : 0,
    mesh.layers.mask
  ].join("|");
}

function getWorldMatrixRelativeTo(parent, object) {
  const parentMatrix = parent.matrixWorld;
  const determinant = parentMatrix.determinant();
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) return null;
  const inverseParent = new THREE.Matrix4().copy(parentMatrix).invert();
  return inverseParent.multiply(object.matrixWorld);
}

/**
 * Combine explicitly static, compatible meshes into InstancedMesh batches.
 * By default each mesh must set mesh.userData.igsStatic = true.
 * Set assumeStatic only when the caller independently guarantees the target
 * hierarchy is not animated or procedurally moved.
 */
export function createStaticInstanceBatches(root, options = {}) {
  if (!root?.isObject3D) throw new TypeError("root must be a Three.js Object3D.");
  const config = {
    assumeStatic: false,
    minInstances: 2,
    maxInstancesPerBatch: 500,
    namePrefix: "IGS Instance Batch",
    ...options
  };
  if (!Number.isInteger(config.minInstances) || config.minInstances < 2) {
    throw new RangeError("minInstances must be an integer >= 2.");
  }
  if (!Number.isInteger(config.maxInstancesPerBatch) || config.maxInstancesPerBatch < config.minInstances) {
    throw new RangeError("maxInstancesPerBatch must be >= minInstances.");
  }

  root.updateMatrixWorld(true);
  const groups = new Map();
  const skipped = {};
  let visibleMeshCount = 0;
  let eligibleMeshCount = 0;

  root.traverse((object) => {
    if (!RENDERABLE(object)) return;
    if (isEffectivelyVisible(object)) visibleMeshCount++;
    const reason = getSkipReason(object, config);
    if (reason) {
      skipped[reason] = (skipped[reason] || 0) + 1;
      return;
    }
    eligibleMeshCount++;
    const key = batchKey(object);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(object);
  });

  const batches = [];
  let meshesBatched = 0;
  let drawCallsSaved = 0;
  let invalidTransformGroups = 0;

  for (const meshes of groups.values()) {
    if (meshes.length < config.minInstances) continue;
    const parent = meshes[0].parent;
    const chunks = [];
    for (let i = 0; i < meshes.length; i += config.maxInstancesPerBatch) {
      const slice = meshes.slice(i, i + config.maxInstancesPerBatch);
      if (slice.length >= config.minInstances) chunks.push(slice);
    }

    for (const chunk of chunks) {
      const transforms = chunk.map((mesh) => getWorldMatrixRelativeTo(parent, mesh));
      if (transforms.some((matrix) => matrix === null)) {
        invalidTransformGroups++;
        continue;
      }

      const first = chunk[0];
      const instanceMesh = new THREE.InstancedMesh(first.geometry, first.material, chunk.length);
      instanceMesh.name = config.namePrefix + " (" + chunk.length + ")";
      instanceMesh.castShadow = first.castShadow;
      instanceMesh.receiveShadow = first.receiveShadow;
      instanceMesh.frustumCulled = first.frustumCulled;
      instanceMesh.renderOrder = first.renderOrder;
      instanceMesh.layers.mask = first.layers.mask;
      instanceMesh.userData.igsInstancedBatch = true;
      instanceMesh.userData.igsInstanceCount = chunk.length;
      instanceMesh.userData.igsSourceNames = chunk.map((mesh) => mesh.name || mesh.uuid);
      instanceMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

      transforms.forEach((matrix, index) => instanceMesh.setMatrixAt(index, matrix));
      instanceMesh.instanceMatrix.needsUpdate = true;
      instanceMesh.computeBoundingBox();
      instanceMesh.computeBoundingSphere();

      parent.add(instanceMesh);
      for (const mesh of chunk) parent.remove(mesh);

      batches.push({
        name: instanceMesh.name,
        instances: chunk.length,
        parent: parent.name || parent.uuid,
        geometry: first.geometry.name || first.geometry.type,
        material: first.material.name || first.material.type,
        mesh: instanceMesh
      });
      meshesBatched += chunk.length;
      drawCallsSaved += chunk.length - 1;
    }
  }

  return {
    visibleMeshCount,
    eligibleMeshCount,
    meshesBatched,
    batchCount: batches.length,
    drawCallsEstimatedBefore: visibleMeshCount,
    drawCallsEstimatedAfter: visibleMeshCount - drawCallsSaved,
    drawCallsSaved,
    invalidTransformGroups,
    skipped,
    batches
  };
}

/** Create a real Three.LOD object from explicit distance levels. */
export function createDistanceLOD(levels, options = {}) {
  if (!Array.isArray(levels) || levels.length < 2) {
    throw new TypeError("levels must contain at least two { object, distance } entries.");
  }
  const hysteresis = options.hysteresis ?? 0.1;
  if (!Number.isFinite(hysteresis) || hysteresis < 0 || hysteresis >= 0.5) {
    throw new RangeError("hysteresis must be >= 0 and < 0.5.");
  }

  let previousDistance = -1;
  for (let index = 0; index < levels.length; index++) {
    const level = levels[index];
    if (!level?.object?.isObject3D) throw new TypeError("Every LOD level needs a Three.js Object3D.");
    if (!Number.isFinite(level.distance) || level.distance < 0) {
      throw new RangeError("LOD distances must be finite and non-negative.");
    }
    if (index === 0 && level.distance !== 0) {
      throw new RangeError("The highest-detail LOD must start at distance 0.");
    }
    if (level.distance <= previousDistance) {
      throw new RangeError("LOD distances must be strictly increasing.");
    }
    previousDistance = level.distance;
  }

  const lod = new THREE.LOD();
  lod.name = options.name || "IGS Distance LOD";
  for (let index = 0; index < levels.length; index++) {
    const { object, distance } = levels[index];
    lod.addLevel(object, distance, index === 0 ? 0 : hysteresis);
  }
  return lod;
}

/** Pure helper for hysteresis-aware LOD selection. */
export function chooseLODIndex(distance, levels, currentIndex = -1, hysteresis = 0.1) {
  if (!Number.isFinite(distance) || distance < 0) throw new RangeError("distance must be finite and non-negative.");
  if (!Array.isArray(levels) || levels.length < 2) throw new TypeError("levels must contain at least two entries.");
  if (!Number.isFinite(hysteresis) || hysteresis < 0 || hysteresis >= 0.5) throw new RangeError("hysteresis must be >= 0 and < 0.5.");

  let previous = -1;
  for (let index = 0; index < levels.length; index++) {
    const value = levels[index]?.distance;
    if (!Number.isFinite(value) || value < 0 || (index === 0 && value !== 0) || value <= previous) {
      throw new RangeError("LOD distances must start at 0 and increase strictly.");
    }
    previous = value;
  }

  let selected = Math.max(0, Math.min(currentIndex, levels.length - 1));
  if (!Number.isInteger(currentIndex) || currentIndex < 0 || currentIndex >= levels.length) {
    selected = 0;
    while (selected + 1 < levels.length && distance >= levels[selected + 1].distance) selected++;
    return selected;
  }

  while (selected + 1 < levels.length) {
    const boundary = levels[selected + 1].distance;
    if (distance < boundary * (1 + hysteresis)) break;
    selected++;
  }
  while (selected > 0) {
    const boundary = levels[selected].distance;
    if (distance >= boundary * (1 - hysteresis)) break;
    selected--;
  }
  return selected;
}

/** Snapshot real renderer counters after a completed render. */
export function readRendererMetrics(renderer) {
  if (!renderer?.info?.render || !renderer?.info?.memory) {
    throw new TypeError("renderer must expose Three.js renderer.info counters.");
  }
  const { render, memory } = renderer.info;
  return {
    drawCalls: render.calls,
    triangles: render.triangles,
    points: render.points,
    lines: render.lines,
    geometries: memory.geometries,
    textures: memory.textures
  };
}

/** Return warnings for caller-defined per-frame budgets. */
export function evaluateRenderBudget(metrics, budget = {}) {
  const warnings = [];
  const checks = [
    ["drawCalls", "maxDrawCalls", "draw calls"],
    ["triangles", "maxTriangles", "triangles"],
    ["geometries", "maxGeometries", "geometries"],
    ["textures", "maxTextures", "textures"]
  ];
  for (const [metric, limitKey, label] of checks) {
    const limit = budget[limitKey];
    if (limit === undefined || limit === null) continue;
    if (!Number.isFinite(limit) || limit < 0) throw new RangeError(limitKey + " must be a non-negative finite number.");
    const actual = metrics?.[metric];
    if (!Number.isFinite(actual)) throw new TypeError("metrics." + metric + " must be a finite number.");
    if (actual > limit) warnings.push({
      metric, actual, limit,
      message: label + " " + actual + " exceeds configured budget " + limit + "."
    });
  }
  return { passed: warnings.length === 0, warnings };
}
