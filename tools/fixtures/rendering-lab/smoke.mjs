import assert from "node:assert/strict";
import * as THREE from "three";
import {
  getRenderingProfile, applyRenderingProfile, createLightingRig,
  createPBRMaterial, applyAtmosphere
} from "../../rendering_lab/rendering_runtime.mjs";

const scene = new THREE.Scene();
const ground = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), createPBRMaterial(THREE, { color: 0x60745a, roughness: 0.9 }));
const object = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), createPBRMaterial(THREE, { color: 0xaabbcc, metalness: 0.4, roughness: 0.25 }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground, object);
const renderer = {shadowMap:{enabled:false,type:null},setPixelRatio(value){this.pixelRatio=value;},toneMapping:null,toneMappingExposure:1};
const profile = applyRenderingProfile(THREE, renderer, scene, "balanced");
const lighting = createLightingRig(THREE, scene, {shadowMapSize:1024});
const atmosphere = applyAtmosphere(THREE, scene, {color:0x8899aa,near:15,far:120});
assert.equal(profile.id, "balanced");
assert.equal(renderer.shadowMap.enabled, true);
assert.equal(lighting.sun.castShadow, true);
assert.ok(scene.fog);
assert.equal(getRenderingProfile("high").bloom, true);
atmosphere.restore();
lighting.dispose();
console.log(JSON.stringify({status:"passed",profile:profile.id,shadowMap:lighting.sun.shadow.mapSize.width,objects:2}));
