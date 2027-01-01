# IGS Developer Tools

ILIYA GAME STUDIO provides a Python project inspector and native-engine auditor, a Playwright browser QA runner, a screenshot pixel-metrics analyzer, a GLB/glTF structural asset auditor, runtime optimization helpers, and graphics profiling/quality tools.

## 1. Python project inspector

`tools/igs.py` uses only the Python standard library. Python 3.10+ is recommended.

```bash
python tools/igs.py doctor /path/to/game
python tools/igs.py validate /path/to/game
python tools/igs.py validate /path/to/game --json
python tools/igs.py report /path/to/game --output igs-report.md
python tools/igs.py serve /path/to/game --port 8000
python -m unittest discover -s tools -p "test_*.py" -v
```

It checks supported project markers, JSON manifests, local HTML references, relative JavaScript module references, a configured Godot main scene, and Python syntax. It does not execute gameplay or build native projects.

## 2. Browser QA and performance runner

`tools/web_qa.mjs` uses Playwright to smoke-test browser games, including Three.js and HTML/WebGL projects.

Requirements: Node.js 20+, Playwright, and Chromium.

```bash
npm install --no-save playwright
npx playwright install chromium
node /path/to/ILIYA-GAME-STUDIO/tools/web_qa.mjs --project . --config igs.webqa.json
```

Copy `templates/igs.webqa.example.json` into the game project as `igs.webqa.json` and customize its entry/selectors.

The runner reports browser console errors, uncaught exceptions, HTTP failures, required selectors, canvas dimensions, configured click smoke tests, and screenshots. Performance sampling is configured with:

```json
{
  "capturePerformance": true,
  "performanceSampleMs": 2500,
  "performanceWarningFps": 30
}
```

It records average browser-observed FPS, mean/p95/max frame interval, long-frame counts, long tasks if supported, resource transfer estimates, and navigation timing. The numbers describe the tested browser session only.

## 3. Screenshot pixel analyzer

Install the optional dependency:

```bash
python -m pip install -r tools/requirements-visual.txt
```

Analyze a folder of screenshots:

```bash
python tools/visual_analyzer.py --input artifacts/igs-web-qa --output artifacts/igs-visual/visual-report.json
```

The tool reports dimensions, file size, brightness, grayscale contrast, near-black/near-white ratios, average saturation, edge ratio, and coarse color entropy. Its warnings are heuristics, not AI scene understanding or artistic ratings.

See [VISUAL_ANALYSIS.md](VISUAL_ANALYSIS.md) for interpretation and limitations.

## 4. GLB / glTF asset and animation audit

`tools/asset_audit.py` uses only Python's standard library to inspect glTF 2.0 JSON and GLB 2.0 containers.

```bash
python tools/asset_audit.py --input /path/to/assets --output asset-report.json --markdown asset-report.md
python tools/asset_audit.py --input /path/to/model.glb --max-triangles 25000 --max-texture-mb 16 --max-joints 64 --fail-on-warnings
```

It checks container integrity, local resource references and path traversal, accessors, nodes, meshes, primitive modes, estimated vertices/triangles, material texture slots, available PNG/JPEG dimensions, animation clips/channels, and skin joint references. Budgets are per asset and should be set by the project.

See [ASSET_AUDIT.md](ASSET_AUDIT.md) for supported metrics and limitations.

## 5. Interactive GLB / glTF preview

Open `tools/asset_preview/index.html` through an HTTP server, not as a `file://` URL:

```bash
python tools/igs.py serve . --port 8000
```

Visit `http://localhost:8000/tools/asset_preview/`. The Three.js r170 viewer loads GLB files directly or accepts a complete asset folder for GLTF sidecar resources. It includes orbit/zoom, geometry statistics, material inspection, animation controls, skeleton and wireframe overlays, screenshot capture, and JSON report export.

The viewer loads Three.js from jsDelivr and therefore needs internet access. Local model files remain in the browser session; they are not uploaded. This is a visual inspection aid, not a native engine importer or physical-device performance test.

See [asset_preview/README.md](asset_preview/README.md).

## 6. GLB / glTF optimization and LOD

Install the pinned glTF Transform CLI:

```bash
npm install --global @gltf-transform/cli@4.5.1
```

Create a separate optimized GLB:

```bash
node tools/asset_optimizer.mjs --mode optimize --input assets/model.glb --output build/model.mobile.glb --profile mobile
```

Profiles: `mobile` (1024 px, Meshopt, WebP), `balanced` (2048 px, Meshopt, WebP), and `quality` (4096 px, no geometry compression, automatic texture handling). Run `--dry-run` to inspect the exact command first. Existing outputs require `--overwrite`; the input is never modified.

Create separate simplified LOD variants for static assets:

```bash
node tools/asset_optimizer.mjs --mode lod --input assets/prop.glb --output build/prop-lods --lod-ratios 0.75,0.5,0.25
```

LOD ratios are targets, not exact triangle guarantees. Animated, skinned, and morph-target assets are blocked by default. The tool does not create runtime LOD switching or prove visual quality. Optimized outputs should be audited and previewed in the target engine. See [ASSET_OPTIMIZATION.md](ASSET_OPTIMIZATION.md).

## 7. Runtime LOD, Instancing, and Draw-Call Budgets

Install the pinned Three.js version used by the helper:

```bash
npm install three@0.170.0
node --test tools/test_runtime_optimizer.mjs
node tools/fixtures/runtime-optimizer/smoke.mjs
```

Import `tools/runtime_optimizer.mjs` in a Three.js project. Use `createDistanceLOD` for authored high/medium/low variants, `createStaticInstanceBatches` for explicitly tagged static meshes, `readRendererMetrics` to sample real `renderer.info` counters, and `evaluateRenderBudget` for configured warnings.

Static batching requires `mesh.userData.igsStatic = true` by default. Animated hierarchies, skinned/morph meshes, transparent/custom-shader materials, meshes with children, and hidden objects are skipped. Do not opt dynamic objects into batching. Draw-call savings are estimates; validate in the actual renderer and device.

See [RUNTIME_OPTIMIZATION.md](RUNTIME_OPTIMIZATION.md).

## 8. Advanced graphics and lighting profiler

`tools/graphics_profiler.mjs` inspects a Three.js scene and renderer without mutating either.

```bash
node --test tools/test_graphics_profiler.mjs
node tools/fixtures/graphics-profiler/smoke.mjs
```

Example:

```js
import { profileGraphics, compareGraphicsProfiles, createFrameTimeSampler } from "./graphics_profiler.mjs";

const before = profileGraphics(scene, renderer, { target: "mobile", composer });
console.table(before.warnings);
console.table(before.recommendations);

// Make one reversible change, then capture under the same camera/viewport/render setup:
const after = profileGraphics(scene, renderer, { target: "mobile", composer });
console.table(compareGraphicsProfiles(before, after));
```

It reports renderer dimensions/pixel ratio, draw calls/triangles, light types, active/configured shadow lights and shadow-map pixels, scene objects, materials/maps, estimated texture bytes, post-processing pass metadata, and optional CPU frame-interval samples. It does not automatically lower quality or change scene state.

Built-in mobile/desktop budgets are starting points; tune them to the game and device. Texture memory is approximate, pass count is not pass GPU time, and CPU frame intervals are not isolated GPU time. Use a physical target device for sustained performance checks. See [GRAPHICS_PROFILING.md](GRAPHICS_PROFILING.md) and [../templates/graphics-profiles.example.json](../templates/graphics-profiles.example.json).

## 9. Godot and Unity native engine project audit

`tools/engine_audit.py` is a read-only, standard-library Python audit for native project structure.

```bash
python tools/engine_audit.py --project /path/to/game --engine auto
python tools/engine_audit.py --project /path/to/godot --engine godot --format markdown
python tools/engine_audit.py --project /path/to/unity --engine unity --output unity-audit.json
python -m unittest tools.test_engine_audit -v
```

Godot checks project.godot, the configured main scene, path-based autoloads, and literal res:// references in text scenes/resources/scripts. Unity checks ProjectVersion, package manifest JSON, build-scene paths, .asmdef JSON, C# file inventory, and duplicate 32-character GUID declarations in .meta files. Reports include metrics, finding codes, and a static-only scope statement.

The scan does not run the editor, resolve uid:// references, compile scripts/shaders, import assets, restore packages, build native exports, launch gameplay, or measure device performance. Use the native editor/command-line tools for those evidence levels. See [NATIVE_ENGINE_AUDIT.md](NATIVE_ENGINE_AUDIT.md).

## 10. Adaptive graphics quality system

`tools/adaptive_quality.mjs` provides an adaptive frame-interval controller and a reversible quality applier.

```bash
node --test tools/test_adaptive_quality.mjs
node tools/fixtures/adaptive-quality/smoke.mjs
```

The controller moves between ordered quality profiles only after consecutive overloaded or recovered frame-time windows. Separate thresholds and cooldowns reduce oscillation. The applier changes only explicit settings: renderer pixel-ratio cap, global shadow enablement, named composer passes, and scene objects tagged with `userData.igsQualityFeature`.

Create the applier after the renderer, scene, and composer are ready. Apply the starting profile explicitly, then feed it monotonic animation-frame intervals. Call `restore()` to return the original renderer/pass/visibility state. Keep essential gameplay/UI objects untagged. See [ADAPTIVE_QUALITY.md](ADAPTIVE_QUALITY.md) and [../templates/adaptive-quality-profiles.example.json](../templates/adaptive-quality-profiles.example.json).

Adaptation uses observed frame intervals, not isolated GPU timing. It does not infer device identity or thermal state and does not guarantee FPS gains without target-device testing.

## 11. GitHub Actions

The IGS repository CI checks Python tools (including the GLB/glTF auditor), the asset-audit fixture, asset-preview module syntax and path tests, optimizer unit tests and a real GLB optimization fixture, runtime LOD/instancing tests and smoke fixture, graphics/lighting profiler tests and smoke fixture, adaptive quality controller tests and smoke fixture, JavaScript syntax, Node utility tests, and a real Chromium fixture. It runs screenshot analysis and uploads the test evidence. A game repository using the reusable workflow gets static validation by default; add `igs.webqa.json` to opt into browser QA and screenshot analysis.

## Evidence and limitations

- Static validation is not runtime validation.
- Browser smoke tests are not a full game test suite.
- A canvas can exist while the rendered game is broken.
- Desktop Chromium does not emulate a particular Android phone GPU, browser, thermal state, or touch latency.
- Graphics-profiler texture memory is an estimate rather than GPU VRAM telemetry; post-processing pass count is not GPU timing; frame intervals are CPU-observed and not isolated GPU time.
- Adaptive quality profiles are project-specific and must be visually reviewed; frame-time adaptation is not proof of isolated GPU bottlenecks.
- Screenshot pixel metrics cannot determine if shadows are correct, materials are realistic, or a composition is attractive.
- GLB/glTF structural estimates do not validate rendered appearance, animation quality, GPU cost, or real-device performance.
- Native Godot and Unity builds, script compilation, editor import, and runtime QA still require engine-specific execution adapters; the native-engine audit is static only.
- Review screenshots before sharing them; they may show user data.


### Procedural World Builder

Use tools/world_builder.py with templates/igs.world.example.json to generate a seeded Three.js environment. It outputs world.generated.mjs, world.generated.json, an orbitable preview.html, and reports. See WORLD_BUILDER.md. The generator currently targets Three.js only.


### AI-assisted World Builder

The .github/workflows/igs-ai-world-builder.yml workflow calls GitHub Copilot CLI (automatic model selection) to create a constrained world proposal, validates it with tools/ai_world.py, and generates a Three.js environment. Configure the COPILOT_GITHUB_TOKEN Actions secret first. See tools/AI_WORLD_BUILDER.md. The model proposes parameters; deterministic IGS code creates geometry.
