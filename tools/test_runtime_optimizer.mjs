import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  createStaticInstanceBatches, createDistanceLOD, chooseLODIndex,
  readRendererMetrics, evaluateRenderBudget
} from "./runtime_optimizer.mjs";

function makeMesh(name, geometry, material, position, extra = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.userData.igsStatic = true;
  Object.assign(mesh.userData, extra.userData || {});
  if (extra.castShadow !== undefined) mesh.castShadow = extra.castShadow;
  return mesh;
}

test("static sibling meshes become one InstancedMesh and save draw calls", () => {
  const root = new THREE.Group();
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshStandardMaterial();
  const group = new THREE.Group();
  root.add(group);
  group.add(makeMesh("crate-a", geometry, material, [1, 0, 0]));
  group.add(makeMesh("crate-b", geometry, material, [3, 0, 0]));
  group.add(makeMesh("crate-c", geometry, material, [5, 0, 0]));

  const result = createStaticInstanceBatches(root);
  assert.equal(result.batchCount, 1);
  assert.equal(result.meshesBatched, 3);
  assert.equal(result.drawCallsSaved, 2);
  const batch = group.children.find((child) => child.isInstancedMesh);
  assert.ok(batch);
  assert.equal(batch.count, 3);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  batch.getMatrixAt(1, matrix);
  position.setFromMatrixPosition(matrix);
  assert.equal(position.x, 3);
});

test("non-opted-in objects stay unchanged by default", () => {
  const root = new THREE.Group();
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshStandardMaterial();
  const first = new THREE.Mesh(geometry, material);
  const second = new THREE.Mesh(geometry, material);
  root.add(first, second);
  const result = createStaticInstanceBatches(root);
  assert.equal(result.batchCount, 0);
  assert.equal(root.children.length, 2);
  assert.equal(result.skipped["not-marked-static"], 2);
});

test("animated, transparent and child-bearing meshes are skipped", () => {
  const root = new THREE.Group();
  const geometry = new THREE.BoxGeometry();
  const solid = new THREE.MeshStandardMaterial();
  const transparent = new THREE.MeshStandardMaterial({transparent:true});
  const animatedGroup = new THREE.Group();
  animatedGroup.userData.igsAnimated = true;
  root.add(animatedGroup);
  animatedGroup.add(makeMesh("animated", geometry, solid, [0,0,0]));
  const transparentMesh = makeMesh("glass", geometry, transparent, [2,0,0]);
  const childMesh = makeMesh("holder", geometry, solid, [4,0,0]);
  childMesh.add(new THREE.Object3D());
  root.add(transparentMesh, childMesh);
  const result = createStaticInstanceBatches(root);
  assert.equal(result.batchCount, 0);
  assert.equal(result.skipped["animated-hierarchy"], 1);
  assert.equal(result.skipped["transparent-material"], 1);
  assert.equal(result.skipped["has-children"], 1);
});

test("custom shadow materials and render hooks are excluded", () => {
  const root = new THREE.Group();
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshStandardMaterial();
  const a = makeMesh("custom-depth",geometry,material,[0,0,0]);
  const b = makeMesh("custom-hook",geometry,material,[1,0,0]);
  a.customDepthMaterial = new THREE.MeshDepthMaterial();
  b.onBeforeRender = () => {};
  root.add(a,b);
  const result = createStaticInstanceBatches(root);
  assert.equal(result.batchCount,0);
  assert.equal(result.skipped["custom-shadow-material"],1);
  assert.equal(result.skipped["custom-render-hook"],1);
});

test("different parents or materials do not share a batch", () => {
  const root = new THREE.Group();
  const geometry = new THREE.BoxGeometry();
  const matA = new THREE.MeshStandardMaterial();
  const matB = new THREE.MeshStandardMaterial();
  const a = new THREE.Group(), b = new THREE.Group();
  root.add(a,b);
  a.add(makeMesh("a1",geometry,matA,[0,0,0]),makeMesh("a2",geometry,matA,[1,0,0]));
  b.add(makeMesh("b1",geometry,matA,[2,0,0]),makeMesh("b2",geometry,matB,[3,0,0]));
  const result = createStaticInstanceBatches(root);
  assert.equal(result.batchCount, 1);
  assert.equal(result.meshesBatched, 2);
});

test("max batch size splits large groups predictably", () => {
  const root = new THREE.Group();
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshStandardMaterial();
  for (let i=0; i<5; i++) root.add(makeMesh("m"+i,geometry,material,[i,0,0]));
  const result = createStaticInstanceBatches(root,{maxInstancesPerBatch:2});
  assert.deepEqual(result.batches.map(batch=>batch.instances),[2,2]);
  assert.equal(result.drawCallsSaved,2);
  assert.equal(root.children.filter(child=>child.isMesh && !child.isInstancedMesh).length,1);
});

test("explicit assumeStatic can batch unmarked objects", () => {
  const root = new THREE.Group();
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshStandardMaterial();
  root.add(new THREE.Mesh(geometry,material),new THREE.Mesh(geometry,material));
  const result = createStaticInstanceBatches(root,{assumeStatic:true});
  assert.equal(result.batchCount,1);
  assert.equal(result.meshesBatched,2);
});

test("morph targets are excluded from static instancing", () => {
  const root = new THREE.Group();
  const geometry = new THREE.BoxGeometry();
  geometry.morphAttributes.position = [new THREE.Float32BufferAttribute(new Array(geometry.attributes.position.count*3).fill(0),3)];
  const material = new THREE.MeshStandardMaterial();
  root.add(makeMesh("morph",geometry,material,[0,0,0]),makeMesh("morph2",geometry,material,[2,0,0]));
  const result = createStaticInstanceBatches(root);
  assert.equal(result.batchCount,0);
  assert.equal(result.skipped["morph-targets"],2);
});

test("LOD selection uses thresholds and hysteresis", () => {
  const levels = [{distance:0},{distance:20},{distance:60}];
  assert.equal(chooseLODIndex(19,levels),0);
  assert.equal(chooseLODIndex(21,levels),1);
  assert.equal(chooseLODIndex(20.5,levels,0,0.1),0);
  assert.equal(chooseLODIndex(22.1,levels,0,0.1),1);
  assert.equal(chooseLODIndex(54,levels,2,0.1),2);
  assert.equal(chooseLODIndex(53,levels,2,0.1),1);
});

test("createDistanceLOD creates a real Three.LOD object", () => {
  const high = new THREE.Group();
  const low = new THREE.Group();
  const lod = createDistanceLOD([{object:high,distance:0},{object:low,distance:30}],{name:"Tree LOD"});
  assert.ok(lod.isLOD);
  assert.equal(lod.name,"Tree LOD");
  assert.equal(lod.levels.length,2);
  assert.equal(lod.levels[1].distance,30);
});

test("invalid LOD levels and hysteresis are rejected", () => {
  assert.throws(()=>createDistanceLOD([{object:new THREE.Group(),distance:2},{object:new THREE.Group(),distance:1}]),/distance/);
  assert.throws(()=>createDistanceLOD([{object:new THREE.Group(),distance:0},{object:new THREE.Group(),distance:1}],{hysteresis:0.8}),/hysteresis/);
  assert.throws(()=>chooseLODIndex(2,[{distance:5},{distance:10}]),/start at 0/);
});

test("draw-call budgets pass or warn using real renderer-style metrics", () => {
  const metrics={drawCalls:42,triangles:15000,geometries:16,textures:8};
  assert.equal(evaluateRenderBudget(metrics,{maxDrawCalls:50,maxTriangles:20000}).passed,true);
  const result=evaluateRenderBudget(metrics,{maxDrawCalls:30,maxTriangles:10000});
  assert.equal(result.passed,false);
  assert.equal(result.warnings.length,2);
});

test("renderer metrics read Three.js renderer.info counters", () => {
  const fake={info:{render:{calls:7,triangles:123,points:2,lines:4},memory:{geometries:8,textures:9}}};
  assert.deepEqual(readRendererMetrics(fake),{drawCalls:7,triangles:123,points:2,lines:4,geometries:8,textures:9});
});
