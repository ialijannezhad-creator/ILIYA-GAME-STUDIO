# Advanced Graphics & Lighting Profiler

The read-only Three.js profiler lives at `tools/graphics_profiler.mjs`. It collects scene, renderer, lighting, shadow, material, texture, post-processing, and CPU frame-interval data. It creates reports and recommendations but does not mutate scene objects, renderer flags, light settings, materials, or composer passes.

## Install and test

```bash
node --test tools/test_graphics_profiler.mjs
node tools/fixtures/graphics-profiler/smoke.mjs
```

No external dependency is required by this profiler module.

## Create a profile

```js
import { profileGraphics } from "./tools/graphics_profiler.mjs";

const report = profileGraphics(scene, renderer, {
  target: "mobile", // "mobile", "desktop", or "custom"
  composer,          // optional EffectComposer-like object with a passes array
  timestamp: new Date().toISOString()
});

console.log(report);
console.table(report.warnings);
console.table(report.recommendations);
```

For custom hardware/project limits, pass an explicit budget:

```js
const report = profileGraphics(scene, renderer, {
  target: "custom",
  budget: {
    maxDrawCalls: 110,
    maxTriangles: 420000,
    maxLights: 7,
    maxShadowLights: 2,
    maxShadowMapPixels: 8000000,
    maxPixelRatio: 1.4,
    maxPostProcessingPasses: 3,
    maxTextures: 90,
    maxEstimatedTextureMiB: 180
  }
});
```

The built-in mobile/desktop budgets are configurable starting points, not universal GPU limits. A warning means the selected configured threshold was exceeded; it does not mean the scene is necessarily slow or visually incorrect.

## What's measured

- Renderer: logical/drawing-buffer dimensions, pixel ratio, draw calls, triangles, points, lines, geometry/texture counters, tone mapping, exposure, color space and shadow-map settings.
- Lighting: counts by common light type, configured shadow lights, effective shadow lights while global shadow maps are enabled, each shadow map's dimensions, point-light cube faces and total estimated shadow-map texels.
- Scene objects: visible renderable counts, instancing/skinning, shadow casters/receivers and unique geometry objects.
- Materials/textures: transparent/alpha-tested/custom shader materials, environment mapping, map categories, unique referenced textures and an approximate texture-data size derived from dimensions, format/type and mipmap assumptions.
- Post-processing: pass name, enabled state, swap and screen flags. Pass count is visible, but the profiler does not claim to know each shader's actual GPU duration.
- Frame intervals: a bounded rolling sample of frame durations, average/median/p95/max, average FPS derived from CPU-observed frame intervals, and frames over a configured target.

## CPU frame interval sampling

Record frame intervals from your own animation loop or instrumentation:

```js
import { createFrameTimeSampler } from "./tools/graphics_profiler.mjs";

const frameTimes = createFrameTimeSampler({
  maxSamples: 240,
  targetFps: 60
});

// Use the time between consecutive animation frames:
frameTimes.recordDuration(deltaSeconds * 1000);

// Inspect periodically:
console.log(frameTimes.snapshot());
```

This is an observed frame-interval/CPU-side measure. It is **not** a GPU timer query and does not isolate GPU execution time. Browser scheduling, garbage collection, loading, CPU work and GPU synchronization may all affect it.

## Compare before / after

Capture a baseline and a post-change report under the same camera, viewport, render scale, scene state, quality settings and render-pass configuration:

```js
import { compareGraphicsProfiles } from "./tools/graphics_profiler.mjs";

const changes = compareGraphicsProfiles(beforeReport, afterReport);
console.table(changes);
```

The comparison reports counter deltas and percentages where available. It does not invent FPS gains or assert performance improvements from draw-call or texture changes.

## Reading estimated memory

The texture size is a rough estimate from readable source dimensions, format/type and mipmap assumptions. It is not GPU VRAM usage: driver alignment, compression blocks, render targets, cube/array layers, decoded formats, duplicate GPU allocations and browser/renderer internals may change actual memory consumption. Unknown image dimensions are reported separately. Treat texture estimates as comparative signals, not exact memory telemetry.

Shadow-map pixels estimate the configured map area and account for six faces for a point light. They are not a measurement of GPU milliseconds. When renderer-wide shadows are disabled, configured shadow lights remain listed but are excluded from the active shadow-map budget.

## Recommended workflow

1. Capture a baseline before changing lights or post-processing.
2. Use the same camera path, viewport, renderer pixel ratio, animation state and render passes for each comparison.
3. Inspect warnings and review suggestions one at a time.
4. Change one major cost source per iteration: shadow map size/count, light overlap, texture resolution, LOD, or full-screen passes.
5. Re-capture the report and compare deltas; visually inspect reflections, normal maps, ambient occlusion, silhouettes, shadow softness and color/exposure.
6. Check frame intervals during representative gameplay.
7. Repeat on the physical target device/browser/GPU. Desktop CI cannot certify phone thermals or sustained frame rate.

## Limits

- Read-only analysis; no automatic quality reduction or renderer mutation.
- No GPU timer-query implementation or exact VRAM measurement.
- No semantic image-quality judgement; use visual review and screenshot analysis alongside the numeric report.
- Post-processing is enumerated, not GPU-profiled pass-by-pass.
- Thresholds must be calibrated for the game's scene and actual target devices.
