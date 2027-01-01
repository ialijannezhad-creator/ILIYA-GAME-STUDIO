import test from "node:test";
import assert from "node:assert/strict";
import {
  PROFILES, parseArgs, resolveOptimizeSettings, buildOptimizeArgs,
  validateInputOutput, parseAssetFeatures, buildLodArgs, validateLodFeatures
} from "./asset_optimizer.mjs";

test("mobile profile keeps scene structure and uses mobile texture budget", () => {
  const options = parseArgs(["--input","a.glb","--output","b.glb","--profile","mobile"]);
  const settings = resolveOptimizeSettings(options);
  assert.equal(settings.textureSize, 1024);
  assert.equal(settings.compression, "meshopt");
  assert.equal(settings.textureFormat, "webp");
  const args = buildOptimizeArgs("a.glb","b.glb",settings);
  assert.ok(args.includes("--simplify") && args[args.indexOf("--simplify")+1] === "false");
  assert.ok(args.includes("--join") && args[args.indexOf("--join")+1] === "false");
  assert.ok(args.includes("--flatten") && args[args.indexOf("--flatten")+1] === "false");
});

test("all profiles resolve to documented defaults", () => {
  assert.deepEqual(Object.keys(PROFILES).sort(), ["balanced","mobile","quality"]);
  assert.equal(resolveOptimizeSettings({profile:"balanced"}).textureSize, 2048);
  assert.equal(resolveOptimizeSettings({profile:"quality"}).compression, "none");
});

test("custom safe options override profile defaults", () => {
  const settings = resolveOptimizeSettings({
    profile:"mobile", textureSize:512, compression:"draco", textureFormat:"none"
  });
  assert.deepEqual(settings, {textureSize:512,compression:"draco",textureFormat:"none"});
});

test("invalid profile and texture settings are rejected", () => {
  assert.throws(() => resolveOptimizeSettings({profile:"fastest"}), /Profile/);
  assert.throws(() => resolveOptimizeSettings({profile:"mobile",textureSize:64}), /texture-size/);
  assert.throws(() => resolveOptimizeSettings({profile:"mobile",compression:"unknown"}), /compression/);
});

test("optimizer refuses in-place source overwrite", () => {
  assert.throws(() => validateInputOutput("assets/hero.glb","assets/hero.glb"), /different/);
});

test("optimizer only accepts glb and gltf output extensions", () => {
  assert.throws(() => validateInputOutput("assets/hero.obj","build/hero.glb"), /Input/);
  assert.throws(() => validateInputOutput("assets/hero.glb","build/hero.obj"), /Output/);
  assert.throws(() => validateInputOutput("assets/hero.gltf","build/hero.gltf"), /single-file GLB/);
});

test("LOD blocks animated, skinned, and morph-target assets without explicit override", () => {
  assert.throws(() => validateLodFeatures({animations:1,skins:0,morphTargets:0}), /blocked by default/);
  assert.throws(() => validateLodFeatures({animations:0,skins:1,morphTargets:0}), /blocked by default/);
  assert.throws(() => validateLodFeatures({animations:0,skins:0,morphTargets:2}), /blocked by default/);
  assert.equal(validateLodFeatures({animations:1,skins:0,morphTargets:0}, true), true);
});

test("LOD command uses explicit ratio and error threshold", () => {
  assert.deepEqual(buildLodArgs("a.glb","a.lod.glb",0.5,0.001),
    ["simplify","a.glb","a.lod.glb","--ratio","0.5","--error","0.001"]);
});

test("glTF features identify animation, skinning, and morph targets", () => {
  const doc = {
    asset:{version:"2.0"},
    animations:[{}],
    skins:[{}],
    meshes:[{primitives:[{targets:[{},{}]}]}]
  };
  const info = parseAssetFeatures(Buffer.from(JSON.stringify(doc)), ".gltf");
  assert.deepEqual(info,{animations:1,skins:1,morphTargets:2});
});

test("GLB container parsing reads JSON chunk for LOD safety", () => {
  const json = Buffer.from(JSON.stringify({asset:{version:"2.0"},animations:[{}]}));
  const paddedLength = Math.ceil(json.length/4)*4;
  const padded = Buffer.alloc(paddedLength,0x20);
  json.copy(padded);
  const total = 12 + 8 + padded.length;
  const glb = Buffer.alloc(total);
  glb.write("glTF",0,"ascii");
  glb.writeUInt32LE(2,4);
  glb.writeUInt32LE(total,8);
  glb.writeUInt32LE(padded.length,12);
  glb.writeUInt32LE(0x4E4F534A,16);
  padded.copy(glb,20);
  assert.deepEqual(parseAssetFeatures(glb,".glb"),{animations:1,skins:0,morphTargets:0});
});

test("LOD ratios are parsed as numeric values", () => {
  const options = parseArgs(["--mode","lod","--input","prop.glb","--output","lods","--lod-ratios","0.8,0.5"]);
  assert.deepEqual(options.lodRatios,[0.8,0.5]);
  assert.equal(options.mode,"lod");
});
