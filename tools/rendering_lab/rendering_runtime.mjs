/**
 * ILIYA GAME STUDIO — Advanced Rendering Runtime
 * Three.js r170 rendering profiles, dynamic shadows, PBR materials and atmosphere.
 */

export const RENDERING_PROFILES = Object.freeze({
  mobile: Object.freeze({
    id: "mobile", label: "Mobile", maxPixelRatio: 1.0, antialias: false,
    shadows: true, shadowMapSize: 512, shadowType: "pcf",
    toneMapping: "aces", exposure: 1.0, bloom: false,
    maxLights: 4, fog: true
  }),
  balanced: Object.freeze({
    id: "balanced", label: "Balanced", maxPixelRatio: 1.35, antialias: true,
    shadows: true, shadowMapSize: 1024, shadowType: "pcf",
    toneMapping: "aces", exposure: 1.05, bloom: false,
    maxLights: 6, fog: true
  }),
  high: Object.freeze({
    id: "high", label: "High", maxPixelRatio: 1.75, antialias: true,
    shadows: true, shadowMapSize: 2048, shadowType: "pcf",
    toneMapping: "aces", exposure: 1.12, bloom: true,
    maxLights: 10, fog: true
  })
});

const TONE_MAPPING_KEYS = Object.freeze({
  aces: "ACESFilmicToneMapping",
  neutral: "NeutralToneMapping",
  linear: "LinearToneMapping",
  none: "NoToneMapping"
});

function clamp(value, min, max, label) {
  if (!Number.isFinite(value)) throw new TypeError(label + " must be a finite number.");
  return Math.min(max, Math.max(min, value));
}

export function getRenderingProfile(profileId = "balanced") {
  const profile = RENDERING_PROFILES[profileId];
  if (!profile) throw new RangeError("Unknown rendering profile: " + profileId);
  return { ...profile };
}

export function createRendererOptions(profileId = "balanced", overrides = {}) {
  const profile = getRenderingProfile(profileId);
  const pixelRatio = clamp(overrides.pixelRatio ?? profile.maxPixelRatio, 0.5, 2.5, "pixelRatio");
  return {
    antialias: overrides.antialias ?? profile.antialias,
    alpha: false,
    depth: true,
    stencil: false,
    powerPreference: overrides.powerPreference || "high-performance",
    pixelRatio,
    shadowMapSize: profile.shadowMapSize,
    shadows: profile.shadows,
    toneMapping: profile.toneMapping,
    exposure: profile.exposure
  };
}

export function createRenderer(THREE, options = {}) {
  if (!THREE?.WebGLRenderer) throw new TypeError("A compatible Three.js namespace is required.");
  const profileId = options.profile || "balanced";
  const settings = createRendererOptions(profileId, options);
  const renderer = new THREE.WebGLRenderer({
    canvas: options.canvas,
    antialias: settings.antialias,
    alpha: settings.alpha,
    depth: settings.depth,
    stencil: settings.stencil,
    powerPreference: settings.powerPreference
  });
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, settings.pixelRatio));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE[TONE_MAPPING_KEYS[settings.toneMapping]];
  renderer.toneMappingExposure = settings.exposure;
  renderer.shadowMap.enabled = settings.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

export function applyRenderingProfile(THREE, renderer, scene, profileId = "balanced", overrides = {}) {
  if (!THREE || !renderer?.shadowMap || !scene?.traverse) {
    throw new TypeError("applyRenderingProfile requires Three.js, a renderer and a scene.");
  }
  const profile = getRenderingProfile(profileId);
  const pixelRatio = clamp(overrides.pixelRatio ?? Math.min(globalThis.devicePixelRatio || 1, profile.maxPixelRatio), 0.5, 2.5, "pixelRatio");
  renderer.setPixelRatio(pixelRatio);
  renderer.shadowMap.enabled = overrides.shadows ?? profile.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE[TONE_MAPPING_KEYS[overrides.toneMapping || profile.toneMapping]];
  renderer.toneMappingExposure = clamp(overrides.exposure ?? profile.exposure, 0.1, 3, "exposure");
  scene.traverse((object) => {
    if (!(object.isMesh || object.isSkinnedMesh || object.isInstancedMesh)) return;
    const canCast = object.userData?.igsCastShadow !== false;
    const canReceive = object.userData?.igsReceiveShadow !== false;
    object.castShadow = Boolean(renderer.shadowMap.enabled && canCast);
    object.receiveShadow = Boolean(renderer.shadowMap.enabled && canReceive);
  });
  return {
    ...profile,
    pixelRatio,
    shadows: renderer.shadowMap.enabled,
    exposure: renderer.toneMappingExposure,
    toneMapping: overrides.toneMapping || profile.toneMapping
  };
}

export function createLightingRig(THREE, scene, options = {}) {
  if (!THREE || !scene?.add) throw new TypeError("createLightingRig requires Three.js and a Scene.");
  const strength = clamp(options.intensity ?? 1, 0, 3, "intensity");
  const shadowSize = Math.max(256, Math.min(4096, Math.round(options.shadowMapSize ?? 1024)));
  const target = new THREE.Object3D();
  target.name = "IGS_Sun_Target";
  target.position.set(0, options.targetHeight ?? 0, 0);

  const hemisphere = new THREE.HemisphereLight(
    options.skyColor ?? 0xc7ddff,
    options.groundColor ?? 0x465064,
    1.0 * strength
  );
  hemisphere.name = "IGS_Sky_Fill";

  const sun = new THREE.DirectionalLight(options.sunColor ?? 0xffe2b6, 3.0 * strength);
  sun.name = "IGS_Directional_Sun";
  sun.position.set(options.sunX ?? -7, options.sunY ?? 12, options.sunZ ?? 6);
  sun.target = target;
  sun.castShadow = options.shadows !== false;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = -18;
  sun.shadow.camera.right = 18;
  sun.shadow.camera.top = 18;
  sun.shadow.camera.bottom = -18;
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 80;
  sun.shadow.bias = -0.00018;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 3;

  const fill = new THREE.DirectionalLight(options.fillColor ?? 0x9fc8ff, 0.55 * strength);
  fill.name = "IGS_Cool_Fill";
  fill.position.set(7, 4, -6);
  fill.castShadow = false;

  scene.add(hemisphere, sun, fill, target);
  return {
    hemisphere, sun, fill, target,
    setShadows(enabled) { sun.castShadow = Boolean(enabled); },
    setIntensity(value) {
      const next = clamp(value, 0, 3, "intensity");
      hemisphere.intensity = 1.0 * next;
      sun.intensity = 3.0 * next;
      fill.intensity = 0.55 * next;
    },
    setSunPosition(x, y, z) {
      if (![x, y, z].every(Number.isFinite)) throw new TypeError("Sun position must be finite.");
      sun.position.set(x, y, z);
    },
    dispose() {
      scene.remove(hemisphere, sun, fill, target);
      sun.shadow?.map?.dispose?.();
    }
  };
}

export function createPBRMaterial(THREE, options = {}) {
  if (!THREE?.MeshStandardMaterial) throw new TypeError("A compatible Three.js namespace is required.");
  const roughness = clamp(options.roughness ?? 0.65, 0, 1, "roughness");
  const metalness = clamp(options.metalness ?? 0, 0, 1, "metalness");
  const common = {
    color: options.color ?? 0xffffff,
    roughness,
    metalness,
    map: options.map ?? null,
    normalMap: options.normalMap ?? null,
    roughnessMap: options.roughnessMap ?? null,
    metalnessMap: options.metalnessMap ?? null,
    aoMap: options.aoMap ?? null,
    emissive: options.emissive ?? 0x000000,
    emissiveMap: options.emissiveMap ?? null,
    emissiveIntensity: clamp(options.emissiveIntensity ?? 0, 0, 10, "emissiveIntensity")
  };
  if (options.physical) {
    return new THREE.MeshPhysicalMaterial({
      ...common,
      clearcoat: clamp(options.clearcoat ?? 0, 0, 1, "clearcoat"),
      clearcoatRoughness: clamp(options.clearcoatRoughness ?? 0.2, 0, 1, "clearcoatRoughness"),
      transmission: clamp(options.transmission ?? 0, 0, 1, "transmission"),
      ior: clamp(options.ior ?? 1.5, 1, 2.333, "ior")
    });
  }
  return new THREE.MeshStandardMaterial(common);
}

export function applyAtmosphere(THREE, scene, options = {}) {
  if (!THREE?.Fog || !scene) throw new TypeError("applyAtmosphere requires Three.js and a scene.");
  const enabled = options.enabled !== false;
  const color = options.color ?? 0xa7b9ce;
  const previousFog = scene.fog;
  const previousBackground = scene.background;
  const near = clamp(options.near ?? 18, 0.1, 10000, "fog near");
  const requestedFar = options.far ?? 120;
  if (!Number.isFinite(requestedFar) || requestedFar <= near) throw new RangeError("fog far must be greater than fog near.");
  const far = clamp(requestedFar, near + 0.1, 20000, "fog far");
  if (enabled) {
    scene.fog = options.exponential
      ? new THREE.FogExp2(color, clamp(options.density ?? 0.012, 0, 0.2, "fog density"))
      : new THREE.Fog(color, near, far);
    if (options.setBackground !== false) scene.background = new THREE.Color(color);
  } else {
    scene.fog = null;
  }
  return {
    enabled,
    restore() {
      scene.fog = previousFog;
      scene.background = previousBackground;
    }
  };
}

export function applyPBRToScene(scene, settings = {}) {
  if (!scene?.traverse) throw new TypeError("applyPBRToScene requires a scene.");
  const roughness = clamp(settings.roughness ?? 0.7, 0, 1, "roughness");
  const metalness = clamp(settings.metalness ?? 0.05, 0, 1, "metalness");
  let updated = 0;
  scene.traverse((object) => {
    if (!(object.isMesh || object.isSkinnedMesh || object.isInstancedMesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material || !("roughness" in material) || !("metalness" in material)) continue;
      if (settings.force !== true && object.userData?.igsPBRLocked === true) continue;
      material.roughness = roughness;
      material.metalness = metalness;
      material.needsUpdate = true;
      updated++;
    }
  });
  return { updatedMaterials: updated, roughness, metalness };
}

export function getRenderingCapabilities(renderer) {
  const gl = renderer?.getContext?.();
  if (!gl) return { webgl: false, maxTextureSize: 0, maxRenderbufferSize: 0, maxSamples: 0 };
  return {
    webgl: true,
    maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0,
    maxRenderbufferSize: gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 0,
    maxSamples: gl.getParameter(gl.MAX_SAMPLES) || 0,
    renderer: renderer.capabilities?.isWebGL2 ? "WebGL2" : "WebGL1",
    precision: renderer.capabilities?.precision || "unknown"
  };
}
