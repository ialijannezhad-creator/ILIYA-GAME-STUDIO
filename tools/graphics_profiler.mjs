const DEFAULT_BUDGETS = {
  mobile: {
    maxDrawCalls: 140,
    maxTriangles: 500000,
    maxLights: 8,
    maxShadowLights: 2,
    maxShadowMapPixels: 8388608,
    maxPixelRatio: 1.5,
    maxPostProcessingPasses: 3,
    maxTextures: 100,
    maxEstimatedTextureMiB: 256
  },
  desktop: {
    maxDrawCalls: 500,
    maxTriangles: 2500000,
    maxLights: 24,
    maxShadowLights: 8,
    maxShadowMapPixels: 67108864,
    maxPixelRatio: 2,
    maxPostProcessingPasses: 8,
    maxTextures: 300,
    maxEstimatedTextureMiB: 1024
  }
};

function finiteNonNegative(value, label) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(label + " must be a non-negative finite number.");
  return value;
}

function getTextureDimensions(texture) {
  const source = texture?.image ?? texture?.source?.data ?? texture?.image?.data;
  if (Array.isArray(source)) {
    const first = source.find(item => item && Number.isFinite(item.width) && Number.isFinite(item.height));
    return first ? { width: first.width, height: first.height, faces: source.length } : null;
  }
  if (source && Number.isFinite(source.width) && Number.isFinite(source.height)) {
    return { width: source.width, height: source.height, faces: texture.isCubeTexture ? 6 : 1 };
  }
  if (texture?.mipmaps?.length && Number.isFinite(texture.mipmaps[0]?.width) && Number.isFinite(texture.mipmaps[0]?.height)) {
    return { width: texture.mipmaps[0].width, height: texture.mipmaps[0].height, faces: texture.isCubeTexture ? 6 : 1 };
  }
  return null;
}

function estimateTextureBytes(texture) {
  const dimensions = getTextureDimensions(texture);
  if (texture?.isCompressedTexture) return { bytes: null, dimensions };
  if (!dimensions) return { bytes: null, dimensions: null };
  const { width, height, faces } = dimensions;
  const channelsByFormat = new Map([
    [1021, 1], // AlphaFormat
    [1022, 3], // RGBFormat
    [1023, 4], // RGBAFormat
    [1024, 1], // LuminanceFormat (legacy)
    [1028, 1], // RedFormat
    [1030, 2]  // RGFormat
  ]);
  const channels = channelsByFormat.get(texture.format) ?? 4;
  const bytesPerChannel = texture.type === 1016 ? 2 : texture.type === 1015 ? 4 : 1;
  const base = width * height * channels * bytesPerChannel * faces;
  const mipFactor = texture.generateMipmaps === false || texture.minFilter === 1003 || texture.minFilter === 1006
    ? 1
    : 4 / 3;
  return { bytes: Math.ceil(base * mipFactor), dimensions };
}

function scanMaterial(material, textureSet, categories) {
  if (!material) return;
  const materials = Array.isArray(material) ? material : [material];
  for (const item of materials) {
    if (!item) continue;
    categories.materials++;
    if (item.transparent) categories.transparentMaterials++;
    if (item.alphaTest > 0) categories.alphaTestMaterials++;
    if (item.isShaderMaterial || item.isRawShaderMaterial) categories.customShaderMaterials++;
    if (item.envMap) categories.environmentMappedMaterials++;
    const seen = new WeakSet();
    const visit = (value, key = "", depth = 0) => {
      if (!value || depth > 5) return;
      if (value.isTexture) {
        textureSet.add(value);
        const mapKey = key.toLowerCase();
        if (mapKey.includes("normal")) categories.normalMaps++;
        else if (mapKey.includes("roughness")) categories.roughnessMaps++;
        else if (mapKey.includes("metalness")) categories.metalnessMaps++;
        else if (mapKey.includes("ao")) categories.aoMaps++;
        else if (mapKey.includes("emissive")) categories.emissiveMaps++;
        else if (mapKey.includes("env")) categories.environmentMaps++;
        else if (mapKey.includes("map") || mapKey.includes("texture")) categories.otherMaps++;
        return;
      }
      if (typeof value !== "object" || seen.has(value)) return;
      seen.add(value);
      if (Array.isArray(value)) {
        for (const entry of value) visit(entry, key, depth + 1);
      } else {
        for (const [childKey, child] of Object.entries(value)) {
          if (childKey === "parent" || childKey === "owner") continue;
          visit(child, childKey, depth + 1);
        }
      }
    };
    for (const [key, value] of Object.entries(item)) {
      if (key === "parent") continue;
      visit(value, key);
    }
  }
}

function collectPostProcessing(composer, explicitPasses) {
  const passes = Array.isArray(explicitPasses)
    ? explicitPasses
    : (Array.isArray(composer?.passes) ? composer.passes : []);
  return passes.map((pass, index) => ({
    index,
    name: pass?.constructor?.name || pass?.name || "UnknownPass",
    enabled: pass?.enabled !== false,
    needsSwap: pass?.needsSwap ?? null,
    renderToScreen: pass?.renderToScreen ?? null
  }));
}

function getRendererSize(renderer) {
  const target = {
    width: 0,
    height: 0,
    set(width, height) { this.width = width; this.height = height; return this; }
  };
  try {
    renderer?.getSize?.(target);
    if (target.width > 0 && target.height > 0) return { width: target.width, height: target.height };
  } catch {}
  const canvas = renderer?.domElement;
  if (canvas?.width > 0 && canvas?.height > 0) return { width: canvas.width, height: canvas.height };
  return { width: 0, height: 0 };
}

function getDrawingBufferSize(renderer, fallback) {
  const target = {
    width: 0,
    height: 0,
    set(width, height) { this.width = width; this.height = height; return this; }
  };
  try {
    renderer?.getDrawingBufferSize?.(target);
    if (target.width > 0 && target.height > 0) return { width: target.width, height: target.height };
  } catch {}
  return fallback;
}

function collectLights(scene) {
  const counts = {
    total: 0, ambient: 0, hemisphere: 0, directional: 0,
    point: 0, spot: 0, rectArea: 0, other: 0
  };
  const shadowLights = [];
  scene.traverse(object => {
    if (!object?.isLight || object.visible === false) return;
    counts.total++;
    if (object.isAmbientLight) counts.ambient++;
    else if (object.isHemisphereLight) counts.hemisphere++;
    else if (object.isDirectionalLight) counts.directional++;
    else if (object.isPointLight) counts.point++;
    else if (object.isSpotLight) counts.spot++;
    else if (object.isRectAreaLight) counts.rectArea++;
    else counts.other++;

    if (object.castShadow && object.shadow) {
      const width = object.shadow.mapSize?.width || 0;
      const height = object.shadow.mapSize?.height || 0;
      const faces = object.isPointLight ? 6 : 1;
      shadowLights.push({
        name: object.name || object.type || "Unnamed light",
        type: object.type || "Light",
        mapWidth: width,
        mapHeight: height,
        faces,
        mapPixels: width * height * faces,
        bias: object.shadow.bias ?? null,
        normalBias: object.shadow.normalBias ?? null,
        radius: object.shadow.radius ?? null,
        enabled: object.shadow.autoUpdate !== false || object.shadow.needsUpdate === true
      });
    }
  });
  return { counts, shadowLights };
}

function collectGeometryAndObjects(scene) {
  const counts = {
    objects: 0, meshes: 0, skinnedMeshes: 0, instancedMeshes: 0,
    lines: 0, points: 0, sprites: 0, visibleRenderables: 0,
    shadowCasters: 0, shadowReceivers: 0
  };
  const geometries = new Set();
  scene.traverse(object => {
    counts.objects++;
    if (object.visible === false) return;
    if (object.isMesh || object.isSkinnedMesh || object.isInstancedMesh) {
      counts.visibleRenderables++;
      if (object.isSkinnedMesh) counts.skinnedMeshes++;
      else if (object.isInstancedMesh) counts.instancedMeshes++;
      else counts.meshes++;
      if (object.geometry) geometries.add(object.geometry);
      if (object.castShadow) counts.shadowCasters++;
      if (object.receiveShadow) counts.shadowReceivers++;
    } else if (object.isLine || object.isLineSegments || object.isLineLoop) counts.lines++;
    else if (object.isPoints) counts.points++;
    else if (object.isSprite) counts.sprites++;
  });
  return { ...counts, uniqueGeometries: geometries.size };
}

function collectRenderer(renderer) {
  const size = getRendererSize(renderer);
  const pixelRatio = typeof renderer?.getPixelRatio === "function" ? renderer.getPixelRatio() : 1;
  const drawingBuffer = getDrawingBufferSize(renderer, {
    width: Math.round(size.width * pixelRatio),
    height: Math.round(size.height * pixelRatio)
  });
  const info = renderer?.info || {};
  const render = info.render || {};
  const memory = info.memory || {};
  return {
    logicalSize: size,
    drawingBufferSize: drawingBuffer,
    pixelRatio,
    drawingBufferPixels: drawingBuffer.width * drawingBuffer.height,
    shadowMap: {
      enabled: renderer?.shadowMap?.enabled ?? null,
      type: renderer?.shadowMap?.type ?? null,
      autoUpdate: renderer?.shadowMap?.autoUpdate ?? null
    },
    toneMapping: renderer?.toneMapping ?? null,
    toneMappingExposure: renderer?.toneMappingExposure ?? null,
    outputColorSpace: renderer?.outputColorSpace ?? null,
    physicallyCorrectLights: renderer?.physicallyCorrectLights ?? null,
    render: {
      calls: render.calls ?? null,
      triangles: render.triangles ?? null,
      points: render.points ?? null,
      lines: render.lines ?? null,
      frame: render.frame ?? null
    },
    memory: {
      geometries: memory.geometries ?? null,
      textures: memory.textures ?? null
    }
  };
}

function buildFindings(report, budget) {
  const warnings = [];
  const recommendations = [];
  const pushBudget = (value, key, label, action) => {
    const limit = budget[key];
    if (limit == null || value == null || !Number.isFinite(value)) return;
    if (value > limit) {
      warnings.push({ metric: key, actual: value, limit, severity: "warning", message: label + " exceeds the configured budget." });
      recommendations.push({ priority: "high", area: key, suggestion: action });
    }
  };
  pushBudget(report.renderer.render.calls, "maxDrawCalls", "Draw calls", "Inspect material splits, repeated meshes, and render passes; batch only confirmed static compatible objects.");
  pushBudget(report.renderer.render.triangles, "maxTriangles", "Triangle count", "Inspect high-poly assets and use authored LOD variants for distant objects.");
  pushBudget(report.lights.counts.total, "maxLights", "Visible lights", "Reduce overlapping lights or bake/static-light selected environment elements where suitable.");
  pushBudget(report.lights.activeShadowLights.length, "maxShadowLights", "Active shadow-casting lights", "Keep dynamic shadow casting to the lights that materially affect gameplay; use baked/static alternatives where appropriate.");
  pushBudget(report.lights.totalShadowMapPixels, "maxShadowMapPixels", "Shadow-map pixel budget", "Reduce selected shadow-map resolutions, remove unnecessary shadow lights, or shorten shadow coverage.");
  pushBudget(report.renderer.pixelRatio, "maxPixelRatio", "Renderer pixel ratio", "Consider a lower capped pixel ratio on this target and compare visual quality before adopting it.");
  pushBudget(report.postProcessing.enabledCount, "maxPostProcessingPasses", "Enabled post-processing passes", "Profile full-screen effects individually and remove redundant passes rather than disabling all effects.");
  pushBudget(report.renderer.memory.textures, "maxTextures", "Renderer texture count", "Inspect duplicate textures, unused material maps, and asset reuse.");
  pushBudget(report.textures.estimatedMiB, "maxEstimatedTextureMiB", "Estimated material texture memory", "Review oversized textures, mipmaps, and duplicate maps; validate the result on the target device.");

  if (report.lights.activeShadowLights.some(light => light.type === "PointLight")) {
    recommendations.push({
      priority: "medium",
      area: "point-light-shadows",
      suggestion: "Point-light shadows use six shadow-map faces per light; consider a non-shadow point light or a suitable directional/spot light when the scene design allows."
    });
  }
  if (report.objects.shadowCasters > 150) {
    recommendations.push({
      priority: "medium",
      area: "shadow-casters",
      suggestion: "Review shadow-casting object count and disable casting only for objects that do not contribute a meaningful visible shadow."
    });
  }
  if (report.textures.unknownDimensions > 0) {
    warnings.push({
      metric: "textureDimensions",
      actual: report.textures.unknownDimensions,
      limit: 0,
      severity: "info",
      message: "Some referenced textures do not expose readable dimensions; estimated texture memory is incomplete."
    });
  }
  return { warnings, recommendations };
}

/**
 * Inspect a Three.js scene and renderer without mutating either.
 * Budget values are project-specific starting points, not universal hardware limits.
 */
export function profileGraphics(scene, renderer, options = {}) {
  if (!scene || typeof scene.traverse !== "function") throw new TypeError("scene must expose Three.js Object3D.traverse().");
  if (!renderer || typeof renderer !== "object") throw new TypeError("renderer must be a Three.js renderer-like object.");

  const target = options.target || "mobile";
  if (!["mobile", "desktop", "custom"].includes(target)) throw new RangeError("target must be mobile, desktop, or custom.");
  if (target === "custom" && !options.budget) throw new TypeError("A custom target requires options.budget.");

  const budget = { ...(DEFAULT_BUDGETS[target] || {}), ...(options.budget || {}) };
  for (const [key, value] of Object.entries(budget)) finiteNonNegative(value, "budget." + key);

  const lightData = collectLights(scene);
  const objects = collectGeometryAndObjects(scene);
  const textureSet = new Set();
  const materialCategories = {
    materials: 0, transparentMaterials: 0, alphaTestMaterials: 0,
    customShaderMaterials: 0, environmentMappedMaterials: 0,
    normalMaps: 0, roughnessMaps: 0, metalnessMaps: 0, aoMaps: 0,
    emissiveMaps: 0, environmentMaps: 0, otherMaps: 0
  };
  scene.traverse(object => {
    if (object?.material) scanMaterial(object.material, textureSet, materialCategories);
  });

  let estimatedTextureBytes = 0;
  let unknownDimensions = 0;
  const textureDetails = [];
  for (const texture of textureSet) {
    const estimate = estimateTextureBytes(texture);
    if (estimate.bytes == null) unknownDimensions++;
    else estimatedTextureBytes += estimate.bytes;
    textureDetails.push({
      name: texture.name || texture.uuid || "Unnamed texture",
      type: texture.type ?? null,
      dimensions: estimate.dimensions,
      estimatedBytes: estimate.bytes
    });
  }

  const rendererReport = collectRenderer(renderer);
  const postProcessing = collectPostProcessing(options.composer, options.passes);
  const activeShadowLights = rendererReport.shadowMap.enabled === false ? [] : lightData.shadowLights;
  const lights = {
    ...lightData,
    activeShadowLights,
    totalShadowMapPixels: activeShadowLights.reduce((sum, light) => sum + light.mapPixels, 0)
  };
  const textures = {
    count: textureSet.size,
    estimatedBytes: estimatedTextureBytes,
    estimatedMiB: Math.round(estimatedTextureBytes / (1024 * 1024) * 100) / 100,
    unknownDimensions,
    details: textureDetails,
    maps: materialCategories
  };
  const report = {
    schemaVersion: "1.0.0",
    generatedAt: options.timestamp || new Date().toISOString(),
    target,
    renderer: rendererReport,
    lights,
    objects,
    textures,
    materials: {
      total: materialCategories.materials,
      transparent: materialCategories.transparentMaterials,
      alphaTest: materialCategories.alphaTestMaterials,
      customShaders: materialCategories.customShaderMaterials,
      environmentMapped: materialCategories.environmentMappedMaterials
    },
    postProcessing: {
      totalCount: postProcessing.length,
      enabledCount: postProcessing.filter(pass => pass.enabled).length,
      passes: postProcessing
    },
    budget
  };
  const findings = buildFindings(report, budget);
  report.warnings = findings.warnings;
  report.recommendations = findings.recommendations;
  report.passed = findings.warnings.every(warning => warning.severity === "info");
  return report;
}

/** Compare numeric counters from two profile reports; no inference about FPS is made. */
export function compareGraphicsProfiles(before, after) {
  if (!before?.renderer || !after?.renderer || !before?.lights || !after?.lights) {
    throw new TypeError("before and after must be graphics profile reports.");
  }
  const get = (report, path) => path.split(".").reduce((value, key) => value?.[key], report);
  const paths = [
    "renderer.render.calls",
    "renderer.render.triangles",
    "renderer.pixelRatio",
    "renderer.drawingBufferPixels",
    "renderer.memory.geometries",
    "renderer.memory.textures",
    "lights.counts.total",
    "lights.shadowLights.length",
    "lights.totalShadowMapPixels",
    "textures.estimatedBytes",
    "postProcessing.enabledCount"
  ];
  return paths.map(path => {
    const previous = path.endsWith(".length")
      ? get(before, path.slice(0, -7))?.length
      : get(before, path);
    const current = path.endsWith(".length")
      ? get(after, path.slice(0, -7))?.length
      : get(after, path);
    if (!Number.isFinite(previous) || !Number.isFinite(current)) return { metric: path, before: previous ?? null, after: current ?? null, delta: null, percentChange: null };
    return {
      metric: path,
      before: previous,
      after: current,
      delta: current - previous,
      percentChange: previous === 0 ? null : Math.round((current - previous) / previous * 10000) / 100
    };
  });
}

/** Rolling CPU frame-interval sampler; this is not a GPU timer. */
export function createFrameTimeSampler(options = {}) {
  const maxSamples = options.maxSamples ?? 240;
  const targetFps = options.targetFps ?? 60;
  if (!Number.isInteger(maxSamples) || maxSamples < 2) throw new RangeError("maxSamples must be an integer >= 2.");
  if (!Number.isFinite(targetFps) || targetFps <= 0) throw new RangeError("targetFps must be positive.");
  const samples = [];
  const targetFrameMs = 1000 / targetFps;

  return {
    recordDuration(durationMs) {
      finiteNonNegative(durationMs, "durationMs");
      samples.push(durationMs);
      if (samples.length > maxSamples) samples.shift();
      return this.snapshot();
    },
    snapshot() {
      if (samples.length === 0) {
        return { sampleCount: 0, targetFps, targetFrameMs, averageMs: null, medianMs: null, p95Ms: null, maxMs: null, overBudgetFrames: 0, averageFps: null };
      }
      const sorted = [...samples].sort((a,b) => a-b);
      const sum = samples.reduce((total, value) => total + value, 0);
      const percentile = p => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
      const averageMs = sum / samples.length;
      return {
        sampleCount: samples.length,
        targetFps,
        targetFrameMs,
        averageMs: Math.round(averageMs * 100) / 100,
        medianMs: Math.round(percentile(0.5) * 100) / 100,
        p95Ms: Math.round(percentile(0.95) * 100) / 100,
        maxMs: Math.round(sorted[sorted.length - 1] * 100) / 100,
        overBudgetFrames: samples.filter(value => value > targetFrameMs).length,
        averageFps: averageMs > 0 ? Math.round(100000 / averageMs) / 100 : null
      };
    },
    reset() { samples.length = 0; }
  };
}
