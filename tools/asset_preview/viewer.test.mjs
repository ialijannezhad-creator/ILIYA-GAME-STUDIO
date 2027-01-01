import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("./index.html", import.meta.url), "utf8");
const viewer = await readFile(new URL("./viewer.mjs", import.meta.url), "utf8");

test("every DOM id requested by the viewer exists in the page", () => {
  const referenced = [...viewer.matchAll(/\$\("([^"]+)"\)/g)].map((match) => match[1]);
  const defined = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));
  const missing = [...new Set(referenced)].filter((id) => !defined.has(id));
  assert.deepEqual(missing, []);
});

test("page wires the stylesheet and module entry point", () => {
  assert.match(html, /href=["']\.\/style\.css["']/);
  assert.match(html, /src=["']\.\/viewer\.mjs["']/);
});

test("viewer includes real GLTF loader and interactive inspection systems", () => {
  assert.match(viewer, /from "three\/addons\/loaders\/GLTFLoader\.js"/);
  assert.match(viewer, /new THREE\.OrbitControls|new OrbitControls/);
  assert.match(viewer, /AnimationMixer/);
  assert.match(viewer, /setMeshoptDecoder\(MeshoptDecoder\)/);
  assert.match(viewer, /setDRACOLoader\(dracoLoader\)/);
  assert.match(viewer, /SkeletonHelper/);
  assert.match(viewer, /Wireframe|wireframe/);
  assert.match(viewer, /toBlob/);
  assert.match(viewer, /igs-asset-preview-report\.json/);
});

test("viewer maps uploaded files without using a server upload endpoint", () => {
  assert.match(viewer, /LoadingManager/);
  assert.match(viewer, /setURLModifier/);
  assert.match(viewer, /URL\.createObjectURL\(file\)/);
  assert.doesNotMatch(viewer, /fetch\s*\(\s*["'][^"']*(upload|api\/assets)/i);
});
