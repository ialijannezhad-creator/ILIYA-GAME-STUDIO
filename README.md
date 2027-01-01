# ILIYA GAME STUDIO

**Framework version: 1.30.0**

A free, multi-engine game-development framework for AI-assisted production. It organizes work like a small professional studio: concept, design, engineering, art, audio, performance, automation, and QA.

**Supported engines:** Three.js (browser), Godot, Unity, and Unreal Engine (static adapter).  
**Workflow:** plan → build → inspect → test → improve.  
**Designed for:** AI chat workflows, GitHub-based projects, and mobile-first development.

> This repository contains reusable instructions, role definitions, checklists, templates, and developer tools. It is not a game engine or hosted build service. Slash-style workflow names are conventions you can type to an AI assistant; they are not executable commands unless your environment implements them.

## Specialist registry, workflows, task management and multi-engine QA (1.30.0)

The studio now includes **49 logical specialist role profiles** and **75 reusable skill/workflow definitions**, with deterministic task routing and a local project task board. These are structured profiles and recipes; they do not spawn 49 independent AI models. A connected assistant or agent runtime is still required to execute delegated work.

- Registry: [49 specialist roles](studio/agents.registry.json)
- Skill catalog: [75 skills and workflows](studio/skills.catalog.json)
- Engine contracts: [Web, Godot, Unity, Unreal](studio/engine-adapters.json)
- Runtime and commands: [Studio Runtime guide](tools/STUDIO_RUNTIME.md)

Examples:

```bash
python tools/studio_runtime.py route "Build a Godot GDScript player controller" --engine godot --explain
python tools/studio_runtime.py task add "Fix pause menu" --description "UI pause menu bug" --priority high --project /path/to/game
python tools/studio_runtime.py task list --project /path/to/game
python tools/studio_runtime.py task update IGS-0001 --status done --project /path/to/game
python tools/studio_runtime.py qa --project /path/to/game --engine web --output artifacts/qa/report.json
```

QA currently performs static project checks, local web asset-reference checks and JavaScript syntax checks, and delegates Godot/Unity structure checks to the existing native audit. Unreal checks validate the project descriptor and basic folder structure. Native engine builds, browser interaction, visual/audio correctness, and physical-device performance are only reported as verified when their separate runtime/device tests actually run. See [the detailed evidence boundaries](tools/STUDIO_RUNTIME.md).

## Quick start

1. Open `prompts/BOOTSTRAP.md`.
2. Copy its contents into your AI assistant.
3. Tell the assistant which project/repository to work on and which engine to use.
4. Use `/start` for a new game or `/audit` before major changes.
5. Inspect the existing project before editing and report only tests actually run.

## Developer tools

The `tools/igs.py` CLI performs static checks with Python's standard library:

```bash
python tools/igs.py doctor /path/to/game
python tools/igs.py validate /path/to/game
python tools/igs.py report /path/to/game --output igs-report.md
python -m unittest discover -s tools -p "test_*.py" -v
```

### Browser QA and performance sampling

The Playwright-based `tools/web_qa.mjs` runner opens HTML/Three.js builds at configured viewport sizes, checks browser console errors and failed requests, verifies required selectors and optional canvas dimensions/actions, captures screenshots, and measures browser frame intervals.

The performance sample reports average observed FPS, mean/p95/maximum frame intervals, frames over 50/100 ms, long tasks where supported, resource counts/transfer bytes, and basic navigation timing. It does not emulate a specific phone GPU or thermal profile.

Install Node.js 20+, Playwright, and Chromium:

```bash
npm install --no-save playwright
npx playwright install chromium
```

Copy `templates/igs.webqa.example.json` into the game project as `igs.webqa.json`, customize entry and selectors, and run:

```bash
node /path/to/ILIYA-GAME-STUDIO/tools/web_qa.mjs --project . --config igs.webqa.json
```

Reports are written to `artifacts/igs-web-qa/`. See [tools/WEB_QA.md](tools/WEB_QA.md).

### Screenshot pixel metrics

Install the optional Pillow dependency and analyze the screenshots:

```bash
python -m pip install -r tools/requirements-visual.txt
python tools/visual_analyzer.py --input artifacts/igs-web-qa --output artifacts/igs-visual/visual-report.json
```

The analyzer measures brightness, grayscale contrast, near-black/near-white pixel ratios, saturation, edge ratio, and coarse color entropy. It flags only simple image-statistics thresholds; it does not understand scene content or judge artistic quality. See [tools/VISUAL_ANALYSIS.md](tools/VISUAL_ANALYSIS.md).

### GLB / glTF asset and animation audit

The standard-library `tools/asset_audit.py` inspects glTF 2.0 JSON and GLB 2.0 containers, mesh primitives, estimated triangle counts, material/texture references, local resource paths, animation channels, and skin joints. It can compare each asset against configurable project budgets and produce JSON/Markdown evidence:

```bash
python tools/asset_audit.py --input assets --output artifacts/asset-audit/report.json --markdown artifacts/asset-audit/report.md --max-triangles 25000 --max-texture-mb 16 --max-joints 64
```

These are structural estimates, not a renderer or real-device GPU benchmark. Texture totals may be incomplete for embedded or remote images. See [tools/ASSET_AUDIT.md](tools/ASSET_AUDIT.md).

### Interactive 3D asset preview

Open [the Three.js asset preview](tools/asset_preview/index.html) to inspect GLB/glTF models visually. Load a self-contained GLB or select the complete folder for a GLTF with external buffers/textures. The viewer supports orbit/zoom, mesh and triangle estimates, material inspection, animation playback, skeleton overlay, wireframe mode, screenshots, and JSON report export.

Serve the repository over HTTP:

```bash
python tools/igs.py serve . --port 8000
```

Then open `http://localhost:8000/tools/asset_preview/`. The viewer uses pinned Three.js r170 modules from jsDelivr, so internet access is needed. Model files are read locally in the browser and are not uploaded by the viewer. See [tools/asset_preview/README.md](tools/asset_preview/README.md).

### Advanced Rendering Lab (Three.js)

Open the Advanced Rendering Lab at tools/rendering_lab/index.html to inspect a local GLB under live physically based lighting. Switch Mobile, Balanced and High profiles; tune exposure, roughness, metalness and key-light strength; toggle dynamic shadow maps, atmospheric fog and Unreal Bloom; and export a graphics-profiler JSON report.

The runtime module tools/rendering_lab/rendering_runtime.mjs provides bounded renderer profiles, ACES/sRGB output, a multi-light rig with a shadow-casting directional sun, Standard/Physical material helpers, atmosphere settings and scene-wide PBR adjustment. The optional tools/rendering_lab/postprocessing.mjs adds EffectComposer, UnrealBloomPass and OutputPass.

Serve the repository over HTTP and open http://localhost:8000/tools/rendering_lab/. A local GLB is parsed inside the browser; it is not uploaded. The lab uses Three.js r170 modules from jsDelivr.

This implementation is a Three.js renderer toolkit and live viewer. It does not implement Unity URP/HDRP or Godot Forward+/Compatibility renderer adapters. The profiler is not a substitute for GPU timing or physical-device benchmarking. See tools/RENDERING_LAB.md and templates/rendering-profiles.example.json.

### AI Character & Animation Studio (Three.js)

Open [Character & Animation Studio](tools/character_studio/index.html) to load a local rigged GLB, orbit the character, inspect its skeleton and skinning readiness, preview animation clips, automatically map common clip names to idle/walk/run/jump/land/interact, adjust playback speed, and export a character audit JSON. Files are parsed locally in the browser; the GLB is not uploaded.

The runtime helper tools/character_animation.mjs provides an AnimationMixer-based state controller with cross-fades, looping locomotion, one-shot jump/land/interact actions, playback-rate control, and cleanup. Integrate it with an existing game's own movement and collision systems; it does not move the character or simulate physics.

Serve the repository over HTTP and open http://localhost:8000/tools/character_studio/. Use rigged GLB files with embedded resources. See tools/CHARACTER_ANIMATION_STUDIO.md.

This stage inspects and plays existing rigs and clips. It does not auto-rig an unrigged mesh, paint skin weights, create missing animation clips, retarget between incompatible skeletons, or generate custom character meshes. See the rigging checklist and integration example in the guide.

### 3D asset optimization and LOD

The Node.js tool `tools/asset_optimizer.mjs` wraps the glTF Transform CLI to create validated, separate optimized GLB files. It provides mobile, balanced, and quality profiles, configurable texture-size limits, Meshopt/Draco/quantization options, and static-asset LOD variants. The default pass preserves node hierarchy and does not apply lossy mesh simplification.

Install the pinned CLI and run:

```bash
npm install --global @gltf-transform/cli@4.5.1
node tools/asset_optimizer.mjs --mode optimize --input assets/vehicle.glb --output build/vehicle.mobile.glb --profile mobile
```

Generate optional LOD files for static props:

```bash
node tools/asset_optimizer.mjs --mode lod --input assets/crate.glb --output build/crate-lods --lod-ratios 0.75,0.5,0.25
```

LOD generation creates simplified asset files, not runtime distance switching. Animated, skinned, and morph-target models are blocked by default. Always preview the result and validate it in the actual engine/device. WebP/AVIF reduce encoded file size but do not guarantee lower decoded GPU memory. See [tools/ASSET_OPTIMIZATION.md](tools/ASSET_OPTIMIZATION.md).

### Runtime LOD & Draw-Call optimization

The Three.js runtime module `tools/runtime_optimizer.mjs` provides distance-based LOD groups with hysteresis, opt-in batching of compatible static meshes into `InstancedMesh`, and render-budget checks using `renderer.info`.

Install the tested Three.js version:

```bash
npm install three@0.170.0
node --test tools/test_runtime_optimizer.mjs
node tools/fixtures/runtime-optimizer/smoke.mjs
```

Mark only confirmed static meshes with `userData.igsStatic = true`, then run `createStaticInstanceBatches(scene)`. Animated, skinned, morph-target, transparent, custom-shader, hidden, and child-bearing meshes are excluded. LOD levels must be authored separately and visually inspected. The module reports estimated draw-call savings; use actual `renderer.info` counters and a physical target device for performance evidence. See [tools/RUNTIME_OPTIMIZATION.md](tools/RUNTIME_OPTIMIZATION.md).

### Advanced graphics & lighting profiler

The read-only Three.js profiler `tools/graphics_profiler.mjs` audits renderer resolution, draw calls, triangles, light types, shadow-map cost, material/texture references, post-processing passes, and CPU-observed frame intervals. It generates configurable mobile/desktop budget warnings and targeted recommendations without automatically changing the scene or renderer.

```bash
node --test tools/test_graphics_profiler.mjs
node tools/fixtures/graphics-profiler/smoke.mjs
```

Use `profileGraphics(scene, renderer, { target: "mobile", composer })` to capture a report and `compareGraphicsProfiles(before, after)` to compare changes under the same conditions. Texture memory is an estimate, post-processing pass count is not GPU timing, and frame intervals are not isolated GPU time. Calibrate budgets and validate on the physical target device. See [tools/GRAPHICS_PROFILING.md](tools/GRAPHICS_PROFILING.md) and [templates/graphics-profiles.example.json](templates/graphics-profiles.example.json).

### Adaptive graphics quality system

The runtime system in `tools/adaptive_quality.mjs` adapts between project-defined quality profiles using sustained frame-interval windows, separate overload/recovery thresholds, cooldowns, and a manual profile override. Its opt-in applier can cap renderer pixel ratio, disable global shadows, disable named composer passes, and hide explicitly tagged cosmetic features. It captures and restores the original settings.

```bash
node --test tools/test_adaptive_quality.mjs
node tools/fixtures/adaptive-quality/smoke.mjs
```

Use `AdaptiveQualityController` and `createQualityApplier` together; apply the initial profile explicitly. Tag only optional cosmetic objects with `userData.igsQualityFeature`. Never tag UI, collision, player, navigation, or gameplay-critical objects. See [tools/ADAPTIVE_QUALITY.md](tools/ADAPTIVE_QUALITY.md) and [templates/adaptive-quality-profiles.example.json](templates/adaptive-quality-profiles.example.json).

The controller reacts to multiple consecutive sample windows, not isolated spikes. CPU-observed frame intervals are not isolated GPU timings. Built-in profiles are starting points, and gains must be verified on the physical target device.

### Godot & Unity native project audit

The Python tool `tools/engine_audit.py` adds read-only structural audits for native projects:

```bash
python tools/engine_audit.py --project /path/to/game --engine auto
python tools/engine_audit.py --project /path/to/godot-game --engine godot --format markdown --output artifacts/godot-audit.md
python tools/engine_audit.py --project /path/to/unity-game --engine unity --output artifacts/unity-audit.json
python -m unittest tools.test_engine_audit -v
```

Godot checks the configured main scene, path-based autoloads, and literal res:// dependencies in text scenes/resources/scripts. Unity checks editor version, package manifest, build scene paths, assembly-definition JSON, C# inventory, and duplicate GUIDs in .meta files. The audit is static and read-only; it does not open either editor, compile scripts, import assets, build exports, launch gameplay, or benchmark a device.

CI runs separate synthetic Godot and Unity fixtures. See [tools/NATIVE_ENGINE_AUDIT.md](tools/NATIVE_ENGINE_AUDIT.md).


### Godot native build & QA

The new native runner tools/godot_ci.py uses the actual Godot editor executable in headless mode. It checks the engine version, imports project resources, parse-checks GDScript files, runs an optional SceneTree test script, launches the main scene for a short smoke run, and can optionally export through a named preset when matching templates are installed.

    python tools/godot_ci.py --project /path/to/godot-game --output artifacts/godot-ci/report.json
    python -m unittest tools.test_godot_ci -v

Copy templates/igs.godot.example.json into the game project as igs.godot.json. See tools/GODOT_CI.md and workflows/godot-native-ci.md. The dedicated GitHub Actions workflow runs the checked-in Godot fixture with Godot 4.8 stable. Headless success is not visual QA or a physical-device benchmark; GDScript checks do not compile C#/.NET projects.


### Unity native build & QA

The new tools/unity_ci.py runner uses a locally installed and licensed Unity Editor in batch mode. It performs a structural audit, imports assets and compiles C#, runs configured EditMode/PlayMode test suites, and can create a player build through a temporary Editor helper that is removed after the run.

    python tools/unity_ci.py --project /path/to/unity-game --editor Unity --output-dir artifacts/unity-ci --output artifacts/unity-ci/report.json
    python -m unittest tools.test_unity_ci -v

Copy templates/igs.unity.example.json into the game project as igs.unity.json. See tools/UNITY_CI.md. The opt-in GameCI workflow tests and builds a checked-in Unity fixture; it requires repository variable IGS_UNITY_CI_ENABLED=true and secret UNITY_LICENSE. It is disabled by default until a valid license file is configured.


### AI-assisted World Builder (GitHub Copilot)

The manually triggered .github/workflows/igs-ai-world-builder.yml workflow uses GitHub Copilot CLI to translate a natural-language environment brief into a validated IGS world configuration, then generates and runtime-tests the Three.js scene. It authenticates with the built-in GitHub Actions GITHUB_TOKEN and needs no personal token or repository secret. The workflow grants contents: read and copilot-requests: write. Copilot usage is billed to the repository owner's Copilot entitlement and is subject to the plan's allowance; model selection is automatic. The AI proposes parameters; deterministic IGS code creates geometry. See [tools/AI_WORLD_BUILDER.md](tools/AI_WORLD_BUILDER.md).

### AI Game Creator (Three.js)

The manually triggered .github/workflows/igs-ai-game-creator.yml workflow uses GitHub Copilot CLI to create a playable browser game from a natural-language brief. The generated single-file project includes a Three.js WebGL scene, procedural multi-mesh objects, gameplay rules, keyboard/touch controls, start/pause/restart UI, and a completion objective. IGS validates the source, runs Playwright browser smoke tests at mobile and desktop viewports, and creates a ZIP with QA evidence and SHA-256 hashes. It uses the built-in Actions GITHUB_TOKEN with copilot-requests: write; no personal token or repository secret is required. The model is selected automatically and depends on the Copilot plan and service availability.

This stage generates a Three.js browser game using procedural meshes in code. It does not create AI-authored GLB assets, professional skeletal rigs, PBR texture packs, original audio, or native Android/Windows builds. The output is not pushed to main. See tools/AI_GAME_CREATOR.md.

### Procedural World Builder (Three.js)

The new standard-library tool tools/world_builder.py creates a deterministic 3D environment from a project-owned igs.world.json. It generates a Three.js runtime module, a versioned world descriptor, an orbitable browser preview, and JSON/Markdown reports.

Copy templates/igs.world.example.json into a game as igs.world.json, customize it, and run:

    python tools/world_builder.py --config /path/to/game/igs.world.json --output-dir /path/to/game/generated/world

The generator supports five biome palettes (forest, desert, alpine, canyon, swamp), seeded height-deformed terrain, smoothed route ribbons, InstancedMesh vegetation and rocks, and optional shallow water patches. Integrate the generated factory with the game's existing Three.js namespace. See tools/WORLD_BUILDER.md, workflows/world-building.md, and prompts/WORLD_BUILDER.md.

This is procedural generation, not an integrated generative-AI model. It currently generates Three.js worlds only; it does not author AI meshes/textures or export native Godot/Unity scenes. Visual quality and target-device performance still need review.

### AI Game Director

Run `node tools/game_director.mjs --project /path/to/game --goal "your goal"` to inspect a project and generate a prioritized plan with specialist role assignments and acceptance criteria. The local planner is deterministic; it does not call an LLM or edit game source. Give its report to your connected AI assistant with [prompts/AI_GAME_DIRECTOR.md](prompts/AI_GAME_DIRECTOR.md).

See [tools/GAME_DIRECTOR.md](tools/GAME_DIRECTOR.md), [agents/ai-game-director.md](agents/ai-game-director.md), and [workflows/game-director.md](workflows/game-director.md).

### Scripted game-journey QA

The `tools/qa_scenarios.mjs` runner executes repeatable Playwright journeys from a project-owned `igs.qa-scenarios.json`. It supports click/fill/press/wait, visibility/text/URL assertions, screenshots, console/page-error capture and JSON/Markdown reports. It complements `tools/web_qa.mjs`; it does not infer game rules or repair source code.

```bash
node --test tools/test_qa_scenarios.mjs
node tools/qa_scenarios.mjs --project /path/to/game --config igs.qa-scenarios.json --output artifacts/qa-scenarios
```

See [tools/QA_SCENARIOS.md](tools/QA_SCENARIOS.md) and [templates/igs.qa-scenarios.example.json](templates/igs.qa-scenarios.example.json).

### Release packaging & integrity

The standard-library tools/release_packager.py validates explicitly configured game outputs and creates a ZIP bundle with an embedded manifest, SHA-256 hashes, and attached QA/CI evidence. It supports browser builds, Godot exports, Unity player folders, and APK/AAB files without bundling project caches or requiring an engine installation.

Copy templates/igs.release.example.json into the game as igs.release.json, edit its artifact paths, then run:

    python tools/release_packager.py --project /path/to/game --validate-only
    python tools/release_packager.py --project /path/to/game

The output contains a versioned ZIP, manifest.json, report.json, and report.md. Required missing outputs or failed/unverifiable required evidence block packaging. Optional missing platforms are shown as warnings. SHA-256 confirms packaged file identity; packaging does not prove installation, runtime behavior, visual quality, or physical-device performance. See tools/RELEASE_PACKAGING.md.

## GitHub Actions

This repository tests its Python and Node.js utilities, installs Chromium, runs a real browser fixture, and saves QA evidence as an artifact. It also analyzes the resulting screenshots.

Game repositories can call the reusable validation workflow:

```yaml
name: IGS Validation
on:
  push:
  pull_request:

jobs:
  validate:
    uses: ialijannezhad-creator/ILIYA-GAME-STUDIO/.github/workflows/igs-reusable.yml@main
```

The reusable workflow always runs static validation. If the game repository contains `igs.webqa.json`, it also runs Playwright browser QA, adds screenshot metrics, and uploads the resulting reports and images.

## Production toolkit

- `prompts/` — project audit, feature implementation, graphics, mobile performance, release review, visual/performance audit, graphics profiling, adaptive graphics quality, Copilot-assisted world generation, Godot native build/QA, AI world generation, and release packaging.
- `agents/` — specialist studio roles, including AI world architecture, QA, automation, visual performance, 3D asset auditing, preview engineering, asset optimization, runtime performance, graphics profiling, adaptive quality, native Godot build/QA, native Unity build/QA, release engineering, and static native-engine auditing.
- `workflows/` — start, prototype, build, graphics, physics, optimize, assets, automation, QA, browser QA, visual analysis, asset audit, asset preview, asset optimization, runtime optimization, graphics profiling, adaptive quality, native engine audit, Godot native CI, Unity native CI, release packaging, and release.
- `engines/` — Three.js, Godot, and Unity guidance.
- `tools/engine_audit.py` — static Godot/Unity project audit, with tests and fixtures.
- `standards/` — coding, mobile performance, and asset pipeline.
- `templates/` — game brief, feature spec, milestone plan, QA/release checklists, browser QA config, and release packaging config.
- `tools/world_builder.py` — deterministic Three.js procedural world generator.
- `tools/ai_world.py` — validates AI proposals and produces AI-assisted Three.js worlds.
- `tools/` — Python inspector, browser QA runner, scripted scenario QA runner, screenshot analyzer, GLB/glTF asset auditor, asset optimizer, interactive Three.js asset preview, runtime LOD/instancing helpers, graphics/lighting profiler, adaptive quality controller, Godot headless CI runner, Unity batch CI runner, release packager, fixtures, documentation, and tests.
- `.github/` — issue/PR templates and CI workflows.

## Engine selection

Choose one engine per game: **Three.js** for browser/WebGL games, **Godot** for a dedicated game-engine workflow and native exports, or **Unity** for projects needing its ecosystem. "Multi" means the studio supports all three; it does not mean one game should mix them.

## Working rules

- Inspect before editing and preserve working features.
- Prefer complete, playable systems over decorative mockups.
- Separate static checks, unit tests, browser smoke tests, feature tests, visual pixel metrics, visual review, and physical-device measurements.
- Never claim a build, test, benchmark, or visual inspection happened unless it did.
- Optimize for actual target hardware.
- Use original or properly licensed assets and audio.

## License
MIT. See [LICENSE](LICENSE).


### Chat-to-Studio Bridge (v1.23.0)
Turn a game idea into a validated intake, engine-specific workflow route, specialist task graph, acceptance criteria and approval gates:

```bash
node tools/studio_bridge.mjs --project /path/to/game --goal "Build a mobile 3D racing game" --engine web-threejs --platform android-mobile --feature "touch controls" --feature "garage"
node --test tools/test_studio_bridge.mjs
```

The bridge is an assistant-operated planning protocol, not a live ChatGPT socket or autonomous LLM. It does not edit game source, execute project code or dispatch workflows. See [the bridge guide](tools/STUDIO_BRIDGE.md).


## ChatGPT Game Code Studio integration (v1.29.0)

This release adds a provider-neutral orchestration layer inspired by the role-based architecture of [Claude Code Game Studios](https://github.com/Donchitos/Claude-Code-Game-Studios), while preserving ILIYA GAME STUDIO's existing engine tools, pipelines, and CI.

- [Agent architecture](studio/AGENT_ARCHITECTURE.md): specialist roles, review panel, approval gates, and evidence policy.
- [ChatGPT bootstrap prompt](prompts/CHATGPT_STUDIO_BOOTSTRAP.md): repository-first instructions for ChatGPT and other capable assistants.
- [Third-party notices](THIRD_PARTY_NOTICES.md): MIT attribution for adapted upstream material.

**Compatibility note:** this is an assistant-facing workflow and role adapter, not a live ChatGPT API integration or an autonomous 49-agent runtime. Actual parallel subagents, repository access, and code execution depend on the host environment and its connected tools. The architecture is provider-neutral so it can be used with ChatGPT, Claude, or another assistant.

The integration is intentionally incremental: detailed upstream Claude-specific hooks, slash-command runtime, and provider-specific settings are not copied wholesale. They must be redesigned and tested before adoption.
