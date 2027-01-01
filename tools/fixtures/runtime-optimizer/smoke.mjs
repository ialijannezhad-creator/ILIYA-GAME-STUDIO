import * as THREE from "three";
import {
  createStaticInstanceBatches, createDistanceLOD, readRendererMetrics, evaluateRenderBudget
} from "../../runtime_optimizer.mjs";

const root = new THREE.Group();
const geometry = new THREE.BoxGeometry();
const material = new THREE.MeshStandardMaterial();
for (let i = 0; i < 12; i++) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(i * 2, 0, 0);
  mesh.userData.igsStatic = true;
  root.add(mesh);
}
const report = createStaticInstanceBatches(root);
if (report.drawCallsSaved !== 11 || report.batchCount !== 1) {
  throw new Error("Expected 12 static meshes to become one instanced batch.");
}
const lod = createDistanceLOD([
  { object: new THREE.Group(), distance: 0 },
  { object: new THREE.Group(), distance: 30 },
  { object: new THREE.Group(), distance: 80 }
]);
if (!lod.isLOD || lod.levels.length !== 3) throw new Error("LOD fixture creation failed.");
const budget = evaluateRenderBudget({drawCalls:12,triangles:3000,geometries:2,textures:2},{maxDrawCalls:20,maxTriangles:5000});
if (!budget.passed) throw new Error("Fixture unexpectedly exceeded its render budget.");
console.log(JSON.stringify({
  staticMeshes:12,
  instancedBatches:report.batchCount,
  estimatedDrawCallsSaved:report.drawCallsSaved,
  lodLevels:lod.levels.length,
  sampleRendererCounters:readRendererMetrics({info:{render:{calls:12,triangles:3000,points:0,lines:0},memory:{geometries:2,textures:2}}}),
  budgetPassed:budget.passed
},null,2));
