# Runtime LOD, Instancing, and Draw-Call Budgets

The Three.js runtime module is `tools/runtime_optimizer.mjs`. It provides three independent systems: distance-based LOD groups, safe static-mesh instancing, and renderer budget reporting.

## Install / import

The module imports Three.js as an ES module. It is tested with Three.js r170:

```bash
npm install three@0.170.0
```

In a bundled project:

```js
import * as THREE from "three";
import {
  createStaticInstanceBatches,
  createDistanceLOD,
  readRendererMetrics,
  evaluateRenderBudget
} from "./tools/runtime_optimizer.mjs";
```

## 1. Build distance-based LOD

Create high-, medium-, and low-detail model objects from your asset pipeline, then group them:

```js
const treeLOD = createDistanceLOD([
  { object: treeHigh, distance: 0 },
  { object: treeMedium, distance: 28 },
  { object: treeLow, distance: 75 }
], {
  name: "Pine Tree LOD",
  hysteresis: 0.12
});

scene.add(treeLOD);
```

Three.js updates the `THREE.LOD` levels during rendering. Distances are measured from the LOD object's origin; place its origin/pivot deliberately. Each level should depict the same asset with matching scale/orientation. The helper validates level order and provides hysteresis to reduce rapid switching near boundaries.

Use visually inspected LOD variants. The helper does not generate simplified meshes or cross-fade transitions.

## 2. Instance repeated static meshes

Mark only meshes that are genuinely static:

```js
scene.traverse((object) => {
  if (object.isMesh && isKnownStaticProp(object)) {
    object.userData.igsStatic = true;
  }
});

const batchReport = createStaticInstanceBatches(scene, {
  minInstances: 2,
  maxInstancesPerBatch: 500
});

console.table({
  batches: batchReport.batchCount,
  meshes: batchReport.meshesBatched,
  estimatedDrawCallsSaved: batchReport.drawCallsSaved
});
```

By default, batching only accepts meshes with `userData.igsStatic === true`. It groups objects only when they share the same parent, geometry, material, and render-state flags. It excludes skinned meshes, morph-target meshes, transparent/custom-shader materials, objects with children, hidden objects, opt-outs, and hierarchies tagged `userData.igsAnimated = true`.

The optional `assumeStatic: true` bypasses the per-mesh marker. Use it only when you have independently guaranteed that the affected objects and their ancestors will not animate or move procedurally. Never apply it to a mixed animated scene.

Batches preserve the source world transforms relative to their common parent and keep source geometry/material references. The result reports eligible/skipped meshes, batches, and estimated draw-call reduction. A batch may not reduce actual GPU passes in the way the estimate suggests when shadows, multiple cameras, post-processing, or custom rendering are involved.

## 3. Measure real renderer counters

Call after a completed render:

```js
const metrics = readRendererMetrics(renderer);
const budget = evaluateRenderBudget(metrics, {
  maxDrawCalls: 120,
  maxTriangles: 500000,
  maxGeometries: 300,
  maxTextures: 100
});

if (!budget.passed) console.warn("Render budget exceeded", budget.warnings);
```

The counters come from `renderer.info`; they are actual values for the measured render sequence, but should be sampled consistently (same camera, render passes, scene state, and reset policy). Draw calls and triangle limits are project-specific examples, not universal phone limits.

## Test

```bash
npm install three@0.170.0
node --test tools/test_runtime_optimizer.mjs
node tools/fixtures/runtime-optimizer/smoke.mjs
```

## Important limits

- This is a runtime helper library, not a universal scene auto-optimizer.
- Instancing is only appropriate for repeated, compatible, static objects.
- Do not instance independently animated, skinned, morph-target, transparent, or custom-shader objects using this default path.
- LOD levels must be created/optimized separately and visually checked for popping, silhouette errors, UV artifacts, and material mismatch.
- Draw-call estimates are not physical-device benchmarks. Profile on the actual Android/browser/GPU target.
- Batching can change scene object identity and per-object interaction. Preserve collision and gameplay references separately; use source-name metadata on generated batches to trace replacements.
