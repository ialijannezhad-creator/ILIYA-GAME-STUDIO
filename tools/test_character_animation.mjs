import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { classifyAnimationClip, inspectCharacter, createCharacterAnimator } from "./character_animation.mjs";

function makeClip(name) {
  return new THREE.AnimationClip(name, 0.4, []);
}

function makeRiggedCharacter() {
  const root = new THREE.Group();
  root.name = "Test Hero";
  const hip = new THREE.Bone();
  hip.name = "Hips";
  root.add(hip);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0, 1, 0, 0], 3));
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial());
  mesh.name = "HeroBody";
  mesh.bind(new THREE.Skeleton([hip]));
  root.add(mesh);
  return root;
}

test("classifies common animation clip naming conventions", () => {
  assert.equal(classifyAnimationClip("mixamo.com|Walking"), "walk");
  assert.equal(classifyAnimationClip("Run_Fast"), "run");
  assert.equal(classifyAnimationClip("Armature|Jumping"), "jump");
  assert.equal(classifyAnimationClip("Idle_Breathing"), "idle");
  assert.equal(classifyAnimationClip("Pickup_Object"), "interact");
  assert.equal(classifyAnimationClip("CustomDance"), null);
});

test("inspects skeleton, skin weights, geometry and semantic clip map", () => {
  const root = makeRiggedCharacter();
  const clips = ["Idle", "Walking", "Running", "Jump", "Interact"].map(makeClip);
  const report = inspectCharacter(root, clips);
  assert.equal(report.name, "Test Hero");
  assert.equal(report.skinnedMeshCount, 1);
  assert.equal(report.boneCount, 1);
  assert.equal(report.rigReady, true);
  assert.equal(report.availableStates.walk[0], "Walking");
  assert.equal(report.availableStates.run[0], "Running");
  assert.equal(report.animations.length, 5);
});

test("flags unrigged models without inventing a skeleton", () => {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  const report = inspectCharacter(root, []);
  assert.equal(report.rigReady, false);
  assert.ok(report.issues.some((issue) => issue.code === "NO_SKINNED_MESH"));
  assert.ok(report.issues.some((issue) => issue.code === "NO_ANIMATIONS"));
});

test("plays semantic locomotion states and one-shot actions through Three.js mixer", () => {
  const root = makeRiggedCharacter();
  const clips = ["Idle", "Walk", "Run", "Jump", "Land", "Interact"].map(makeClip);
  const animator = createCharacterAnimator(THREE, root, clips, { fadeSeconds: 0.05 });
  assert.equal(animator.state, "idle");
  assert.equal(animator.setLocomotion({ speed: 1 }), true);
  assert.equal(animator.state, "walk");
  assert.equal(animator.setLocomotion({ speed: 7 }), true);
  assert.equal(animator.state, "run");
  assert.equal(animator.jump(), true);
  assert.equal(animator.state, "jump");
  animator.setLocomotion({ speed: 0, grounded: true });
  assert.equal(animator.state, "land");
  assert.equal(animator.interact(), true);
  assert.equal(animator.state, "interact");
  animator.setPlaybackRate(1.5);
  animator.update(0.016);
  animator.stop();
  assert.equal(animator.state, "stopped");
  animator.dispose();
});

test("returns false for missing semantic clips and rejects invalid rates", () => {
  const animator = createCharacterAnimator(THREE, makeRiggedCharacter(), [makeClip("Idle")]);
  assert.equal(animator.setState("walk"), false);
  assert.equal(animator.jump(), false);
  assert.throws(() => animator.setPlaybackRate(5), RangeError);
  animator.dispose();
});
