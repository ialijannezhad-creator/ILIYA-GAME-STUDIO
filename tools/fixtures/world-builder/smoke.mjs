import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";
import process from "node:process";
import * as THREE from "three";

const modulePath=process.argv[2];
assert.ok(modulePath,"Pass the generated world.generated.mjs path.");
const {createWorld,worldConfig}=await import(pathToFileURL(path.resolve(modulePath)).href);
assert.equal(typeof createWorld,"function");
assert.equal(worldConfig.biome,"canyon");
const world=createWorld(THREE);
try {
  assert.ok(world.group.isGroup);
  assert.equal(world.metadata.biome,"canyon");
  assert.ok(world.group.children.some(child=>child.name==="IGS_Terrain"));
  assert.ok(world.group.children.some(child=>child.name==="IGS_Generated_Route"));
  const vegetation=world.group.children.find(child=>child.name==="IGS_Instanced_Vegetation_Canopies");
  const rocks=world.group.children.find(child=>child.name==="IGS_Instanced_Rocks");
  assert.ok(vegetation&&vegetation.isInstancedMesh&&vegetation.count>0);
  assert.ok(rocks&&rocks.isInstancedMesh&&rocks.count>0);
  const terrain=world.group.children.find(child=>child.name==="IGS_Terrain");
  assert.ok(terrain.geometry.attributes.position.count>1000);
  assert.ok(terrain.geometry.attributes.color);
  assert.equal(world.group.userData.igsWorld.seed,41721);
  console.log("IGS World Builder runtime smoke passed:",JSON.stringify(world.metadata));
} finally {
  world.dispose();
  assert.equal(world.group.children.length,0);
}
