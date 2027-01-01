import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";
import process from "node:process";
import * as THREE from "three";

const modulePath=process.argv[2];
assert.ok(modulePath,"Pass the generated world.generated.mjs path.");
const {createWorld,worldConfig}=await import(pathToFileURL(path.resolve(modulePath)).href);
assert.equal(typeof createWorld,"function");
assert.ok(["forest","desert","alpine","canyon","swamp"].includes(worldConfig.biome));
const world=createWorld(THREE);
try {
  assert.ok(world.group.isGroup);
  assert.equal(world.metadata.biome,worldConfig.biome);
  assert.equal(world.metadata.seed,worldConfig.seed);
  assert.ok(world.group.children.some(child=>child.name==="IGS_Terrain"),"Generated terrain is missing.");
  const route=world.group.children.find(child=>child.name==="IGS_Generated_Route");
  assert.equal(Boolean(route),world.metadata.routeEnabled,"Route mesh does not match route metadata.");
  const vegetation=world.group.children.find(child=>child.name==="IGS_Instanced_Vegetation_Canopies");
  const rocks=world.group.children.find(child=>child.name==="IGS_Instanced_Rocks");
  assert.equal(world.metadata.vegetationInstances,vegetation?.count??0);
  assert.equal(world.metadata.rockInstances,rocks?.count??0);
  if(world.metadata.vegetationInstances>0)assert.ok(vegetation?.isInstancedMesh,"Vegetation must use InstancedMesh.");
  if(world.metadata.rockInstances>0)assert.ok(rocks?.isInstancedMesh,"Rocks must use InstancedMesh.");
  const terrain=world.group.children.find(child=>child.name==="IGS_Terrain");
  assert.equal(terrain.geometry.attributes.position.count,(worldConfig.terrain.segments+1)**2);
  assert.ok(terrain.geometry.attributes.color,"Terrain vertex colors are missing.");
  console.log("IGS World Builder runtime smoke passed:",JSON.stringify(world.metadata));
} finally {
  world.dispose();
  assert.equal(world.group.children.length,0,"dispose() should clear generated world objects.");
}
