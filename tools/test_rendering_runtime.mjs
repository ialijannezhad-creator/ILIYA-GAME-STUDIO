import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  RENDERING_PROFILES, getRenderingProfile, createRendererOptions,
  applyRenderingProfile, createLightingRig, createPBRMaterial,
  applyAtmosphere, applyPBRToScene, getRenderingCapabilities
} from "./rendering_lab/rendering_runtime.mjs";

function fakeRenderer() {
  return {
    shadowMap: { enabled: false, type: null },
    toneMapping: null,
    toneMappingExposure: 1,
    pixelRatio: 1,
    setPixelRatio(value) { this.pixelRatio = value; }
  };
}

test("exposes ordered mobile, balanced and high rendering budgets", () => {
  assert.deepEqual(Object.keys(RENDERING_PROFILES), ["mobile", "balanced", "high"]);
  assert.equal(getRenderingProfile("mobile").shadowMapSize, 512);
  assert.equal(getRenderingProfile("high").shadowMapSize, 2048);
  assert.throws(() => getRenderingProfile("cinema"), RangeError);
});

test("creates valid renderer options with bounded pixel ratio", () => {
  const options = createRendererOptions("mobile", { pixelRatio: 3 });
  assert.equal(options.pixelRatio, 2.5);
  assert.equal(options.antialias, false);
  assert.equal(options.shadows, true);
  assert.throws(() => createRendererOptions("high", { pixelRatio: NaN }), TypeError);
});

test("applies profile and shadow policy to actual Three.js meshes", () => {
  const scene = new THREE.Scene();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  const noShadow = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  noShadow.userData.igsCastShadow = false;
  scene.add(mesh, noShadow);
  const renderer = fakeRenderer();
  const applied = applyRenderingProfile(THREE, renderer, scene, "high", { exposure: 1.3, pixelRatio: 1.75 });
  assert.equal(renderer.shadowMap.enabled, true);
  assert.equal(renderer.pixelRatio, 1.75);
  assert.equal(renderer.toneMapping, THREE.ACESFilmicToneMapping);
  assert.equal(mesh.castShadow, true);
  assert.equal(mesh.receiveShadow, true);
  assert.equal(noShadow.castShadow, false);
  assert.equal(applied.exposure, 1.3);
  applyRenderingProfile(THREE, renderer, scene, "mobile", { shadows: false });
  assert.equal(mesh.castShadow, false);
});

test("builds a real shadow-casting three-point lighting rig", () => {
  const scene = new THREE.Scene();
  const rig = createLightingRig(THREE, scene, { shadowMapSize: 512, intensity: 0.8 });
  assert.equal(scene.children.includes(rig.sun), true);
  assert.equal(rig.sun.castShadow, true);
  assert.equal(rig.sun.shadow.mapSize.width, 512);
  rig.setShadows(false);
  assert.equal(rig.sun.castShadow, false);
  rig.setSunPosition(1, 4, 3);
  assert.equal(rig.sun.position.x, 1);
  rig.dispose();
  assert.equal(scene.children.includes(rig.sun), false);
});

test("creates standard and physical PBR materials with bounded parameters", () => {
  const standard = createPBRMaterial(THREE, { color: 0x8899aa, roughness: 2, metalness: -1 });
  assert.ok(standard.isMeshStandardMaterial);
  assert.equal(standard.roughness, 1);
  assert.equal(standard.metalness, 0);
  const physical = createPBRMaterial(THREE, { physical: true, clearcoat: 0.8, transmission: 0.2 });
  assert.ok(physical.isMeshPhysicalMaterial);
  assert.equal(physical.clearcoat, 0.8);
  assert.throws(() => createPBRMaterial(THREE, { roughness: Infinity }), TypeError);
});

test("applies atmosphere and can restore prior scene settings", () => {
  const scene = new THREE.Scene();
  const oldFog = new THREE.Fog(0xffffff, 1, 20);
  const oldBackground = new THREE.Color(0x123456);
  scene.fog = oldFog;
  scene.background = oldBackground;
  const atmosphere = applyAtmosphere(THREE, scene, { color: 0x99aabb, exponential: true, density: 0.02 });
  assert.ok(scene.fog.isFogExp2);
  assert.equal(scene.background.getHex(), 0x99aabb);
  atmosphere.restore();
  assert.equal(scene.fog, oldFog);
  assert.equal(scene.background, oldBackground);
  assert.throws(() => applyAtmosphere(THREE, scene, { far: 1, near: 10 }), RangeError);
});

test("updates only compatible materials in a scene", () => {
  const scene = new THREE.Scene();
  const standard = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  const basic = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  const locked = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  locked.userData.igsPBRLocked = true;
  scene.add(standard, basic, locked);
  const result = applyPBRToScene(scene, { roughness: 0.25, metalness: 0.7 });
  assert.equal(result.updatedMaterials, 1);
  assert.equal(standard.material.roughness, 0.25);
  assert.equal(basic.material.type, "MeshBasicMaterial");
  assert.equal(locked.material.roughness, 1);
});

test("reports capability fallback when no WebGL context exists", () => {
  assert.deepEqual(getRenderingCapabilities({}), {
    webgl: false, maxTextureSize: 0, maxRenderbufferSize: 0, maxSamples: 0
  });
});
