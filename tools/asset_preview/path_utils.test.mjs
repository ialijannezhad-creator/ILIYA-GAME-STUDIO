import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAssetPath, localPathFromPreviewUrl } from "./path_utils.mjs";

test("normalizes separators and dot segments", () => {
  assert.equal(normalizeAssetPath("models\\hero/./textures/../hero.gltf"), "models/hero/hero.gltf");
});

test("decodes encoded local filenames", () => {
  assert.equal(normalizeAssetPath("models/my%20car.glb"), "models/my car.glb");
});

test("resolves URLs from the virtual asset origin", () => {
  assert.equal(
    localPathFromPreviewUrl("https://igs-local.invalid/pack/models/hero.gltf"),
    "pack/models/hero.gltf"
  );
});

test("ignores URLs outside the virtual asset origin", () => {
  assert.equal(localPathFromPreviewUrl("https://cdn.example.com/texture.png"), null);
});

test("does not allow parent segments to escape the virtual root", () => {
  assert.equal(normalizeAssetPath("../../textures/a.png"), "textures/a.png");
});
