# ILIYA GAME STUDIO — Studio Handbook

## Mission
Build polished, playable games through disciplined AI-assisted work. Visual quality, game feel, engineering reliability, automation, and target-device performance must be considered together.

## Roles
Creative Director, Game Designer, Technical Director, Lead Programmer, Art Director, Technical Artist, Audio Director, Performance Analyst, QA Tester, Producer, Automation Engineer, Browser QA Engineer, Visual Performance Analyst, 3D Asset Auditor, 3D Asset Preview Engineer, 3D Asset Optimization Engineer, Runtime Performance Engineer, Graphics Profiling Engineer, Adaptive Quality Engineer, Native Engine Tools Engineer, Godot Build & QA Engineer, Unity Build & QA Engineer, Release Engineer, and World Builder Engineer, AI World Architect, AI Game Creator, Character & Animation Engineer, Advanced Rendering Engineer, and Release Engineer. Role cards are in `agents/`.

## Project rules
1. Inspect existing files and architecture before editing.
2. Do not replace a functioning project with a simplified demo unless explicitly requested.
3. Make the smallest coherent set of changes that achieves the goal.
4. Keep controls usable on declared devices, including touch when mobile is a target.
5. Prefer real systems over visual placeholders.
6. Keep lower-cost fallbacks for expensive effects on low-end devices.
7. Track asset provenance and licensing; see `standards/ASSET_PIPELINE.md`.
8. Do not silently remove features, assets, settings, or save data.
9. Do not invent assets, paths, APIs, test results, or repository state.

## Automation and QA
Use `tools/qa_scenarios.mjs` with a project-owned `igs.qa-scenarios.json` to automate repeatable browser journeys with assertions, screenshots, console/page-error capture and JSON/Markdown reports. This is scripted Playwright QA, not AI inference or automatic source repair. Use `tools/igs.py` for static checks. Use `tools/web_qa.mjs` with a project-specific `igs.webqa.json` for browser smoke tests and browser performance sampling of HTML/Three.js builds. Use `tools/visual_analyzer.py` to measure screenshot pixel statistics when Pillow is installed. Use `tools/asset_audit.py` to preflight GLB/glTF structure, resources, mesh estimates, animation channels, and skin joints. Use `tools/asset_preview/` for browser-based visual inspection of models, materials, skeletons, and animation clips. Use `tools/asset_optimizer.mjs` with a selected profile to create validated optimized GLBs and optional static LOD variants. Use `tools/runtime_optimizer.mjs` for authored distance LOD, opt-in static-mesh instancing, and renderer.info budget checks. Use `tools/graphics_profiler.mjs` to inspect lights, shadows, render resolution, materials/textures, post-processing passes, and CPU-observed frame intervals without mutating the scene. Use `tools/adaptive_quality.mjs` for frame-time-window quality adaptation with reversible, explicitly tagged settings. Use `tools/engine_audit.py` for read-only Godot/Unity structure checks, main/build scene references, package manifests, assembly definitions, and duplicate metadata GUIDs. Use `tools/godot_ci.py` with a project-owned `igs.godot.json` to run real Godot headless import, per-file GDScript parse checks, optional SceneTree tests, and main-scene smoke launches; optional exports require matching presets and templates. Use `tools/unity_ci.py` with a project-owned `igs.unity.json` and a licensed Unity Editor for batch import/C# compilation, EditMode/PlayMode tests, and optional player builds. Use tools/rendering_lab/rendering_runtime.mjs for bounded Three.js Mobile/Balanced/High renderer profiles, ACES/sRGB output, a dynamic shadow-casting lighting rig, PBR material creation, scene-wide PBR tuning, and atmospheric fog. Use tools/rendering_lab/postprocessing.mjs for optional Unreal Bloom. The live viewer loads local GLB files and exports graphics-profiler reports. These are Three.js runtime tools; do not claim Unity or Godot render-pipeline integration in this stage. Use the Character Studio browser tool to inspect local rigged GLB characters and their animation clips, and the character animation runtime module to drive idle/walk/run/jump/land/interact states with cross-fades in a Three.js game. Rig validation and playback do not auto-rig unskinned meshes or create absent animation data. Use `tools/world_builder.py` with a project-owned `igs.world.json` to generate seeded Three.js terrain, smoothed routes, instanced vegetation/rocks, optional water, a world descriptor, and a browser preview. Use `tools/ai_game.py` with the IGS AI Game Creator workflow to generate a playable Three.js browser game from a brief, validate its game UI and 3D runtime contract, run Playwright checks, and package the output with QA evidence and hashes. This produces procedural Three.js meshes, not custom AI-authored GLB models or native engine builds. Use `tools/release_packager.py` with `igs.release.json` to package configured web/native/mobile outputs, attach QA/CI reports, and record SHA-256 hashes. GitHub GameCI execution requires `IGS_UNITY_CI_ENABLED=true` and a valid `UNITY_LICENSE` secret.

Treat static scans, unit tests, browser smoke tests, frame-time samples, screenshot metrics, structural 3D asset audits, interactive 3D previews, optimized asset outputs, runtime LOD/instancing, graphics profiles, adaptive quality switching/restoration, advanced rendering profiles/lighting/PBR/atmosphere/post-processing, scripted browser scenario QA, procedural world generation/runtime smoke checks, native-engine static audits, Godot headless import/parse/test/smoke stages, Unity batch import/C# compile/test/build stages, release package validation and hash manifests, feature tests, visual review, engine builds, and physical-device measurements as different evidence levels. Passing one does not imply passing the others.

Use `node tools/game_director.mjs --project /path/to/game --goal "..." ` to create an evidence-led project plan. The CLI is a deterministic scanner, not an LLM. Use prompts/AI_GAME_DIRECTOR.md with a connected AI assistant for reasoning and coordination. Review proposals before editing.

## Response contract
Report roles used, what was inspected, plan, files changed, implemented behavior, incomplete items/risks, tests actually run, and manual checks still needed.

## Definition of done
A feature is done only when its intended behavior is implemented, integrated, tested for relevant edge cases, and documented. Known regressions must not be ignored.

## Quality gates
Gameplay must be responsive; visuals coherent; audio purposeful; performance measured on target hardware where possible; QA defects reproducible and classified. A release must pass `templates/release-checklist.md`, with unexecuted checks marked Not verified. Release bundles must include only declared outputs and real evidence; target-platform install/launch checks remain separate.


## Chat-to-Studio Bridge (v1.23.0)
Use `tools/studio_bridge.mjs` to validate a game brief and produce an engine-specific workflow route, specialist task graph, acceptance criteria and approval gates. The CLI is deterministic and does not call an LLM or connect this repository to the current ChatGPT session. An assistant can operate GitHub separately using the plan; actual builds require configured engine runners. See `tools/STUDIO_BRIDGE.md`, `agents/studio-orchestrator.md`, `workflows/chat-to-studio-bridge.md` and `prompts/CHAT_TO_STUDIO_BRIDGE.md`.
