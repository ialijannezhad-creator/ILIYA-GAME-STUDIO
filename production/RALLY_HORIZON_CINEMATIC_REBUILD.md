# Rally Horizon — Cinematic Rebuild Production Directive

Status: approved production brief; implementation must be evidence-driven.
Target repository: `ialijannezhad-creator/ILIYA-GAME-STUDIO`
Working branch: `copilot-ai-production-team-v1`
Existing playable prototype: `examples/rally-horizon`

## Executive direction

The current Rally Horizon browser prototype has failed the visual and handling quality bar reported by the user. Do not defend it as finished. Audit it, record defects, and build a substantially better cinematic racing experience. Do not merely add post-processing labels or inflate feature lists.

The user explicitly authorizes substantial implementation, including large code changes, but this does not authorize paid services, proprietary asset purchases, secrets, destructive history changes, or merging PRs.

## Engine strategy — do not assume Three.js is the only option

Perform a real engine decision study before implementation. Evaluate:
- Unreal Engine 5: preferred candidate for the high-fidelity desktop/console-quality flagship because of its rendering, lighting, material, terrain, physics and cinematic toolset.
- Unity: evaluate as an alternative for cross-platform production and mobile deployment; inspect whether URP or HDRP fits each target.
- Godot: evaluate as a lighter open-source option and determine the realistic visual/performance ceiling for this project.
- Three.js: retain only as the browser-playable edition / lightweight web preview, not as a forced implementation of the flagship.

Do not pick an engine from reputation alone. Inspect this repository's actual engine adapters, project files, available CI runners, editor/SDK availability, licensing and export constraints. Produce a scorecard covering visual ceiling, mobile viability, workflow/tool availability, asset pipeline, physics, build automation, repository footprint and maintenance cost.

Recommended product split to validate:
1. Cinematic flagship: Unreal Engine 5 if the toolchain and build/export path are genuinely available.
2. Mobile edition: choose Unity URP, Godot, or a carefully optimized native/web edition based on measured constraints. Do not promise Unreal-quality visuals on Galaxy A12.
3. Browser edition: retain Three.js as a separate lightweight build if useful.
Keep shared design data and asset metadata portable, but do not force one engine's implementation into another.

## Mandatory first phase: audit, reproduce, diagnose

Before large edits:
1. Inspect all Rally Horizon source, renderer setup, camera, CSS/UI, vehicle model, controls, physics, asset pipeline, tests and deployment.
2. Run the existing tests and browser smoke test. Capture console errors, failed network requests, render dimensions, pixel ratio, WebGL capabilities and screenshot evidence where the environment permits.
3. Determine why the user saw a blurred/soft screen and verify whether it is caused by CSS scaling, canvas sizing, devicePixelRatio, post-processing resolution, camera focus, texture filtering, anti-aliasing, compression, or another cause. Do not guess.
4. Record a defect list with severity, reproducible steps, root cause, owner and acceptance test.
5. Check the actual mobile target constraints. Use a real device test only if a physical device is available; otherwise label it unverified.

## Visual direction

Target a polished, cinematic off-road racing game with a coherent art direction, not a pile of effects:
- sharp, stable image; correct aspect ratio and canvas sizing; no accidental blur, stretched UI or low-resolution post-processing;
- physically based materials with authored albedo/normal/roughness/metallic/ambient-occlusion maps where appropriate;
- high-quality vehicle paint, glass, rubber, metal, lights, underbody, wheel/tire tread and interior details;
- convincing terrain materials, road surface variation, rocks, foliage, debris, decals, skid marks, dust and mud;
- carefully tuned exposure, tone mapping, color grading, sky, sun, environment lighting and shadows;
- contact shadows and stable shadow maps; avoid flicker, detached shadows and excessive acne;
- reflections appropriate to platform (SSR, probes, planar or baked alternatives); do not claim ray tracing unless actually implemented and supported;
- restrained motion blur, bloom, depth of field and lens effects. Effects must never make gameplay blurry or reduce readability;
- cinematic camera language: chase camera with damping, speed-sensitive FOV, controlled camera shake, collision response, replay/photo camera if feasible;
- distinct visual identity for Highland Run, Redstone Canyon and Dune Crossing, with lighting/weather matching each biome.

Do not add effects just to tick boxes. Provide before/after screenshots and explain the cost/benefit of each major effect.

## Vehicle art and animation

Create a real asset pipeline, not just a more complicated primitive mesh:
- Generate original vehicle assets with Blender automation where possible; use proper mesh topology, separate body/glass/lights/wheels/interior parts, UVs, materials and LODs.
- Export to a portable format such as glTF/GLB for web/mobile where appropriate, and native engine formats or import pipelines for Unity/Godot/Unreal.
- If automated asset generation cannot produce a credible hero model, state the limitation and create a high-quality, clearly labelled prototype asset rather than pretending it is production art.
- Record model source, generator, license/provenance, dimensions, polygon counts, texture sizes and export settings.
- Implement wheel rotation, steering angle, suspension travel, body roll/pitch, chassis response, brake lights, headlamps and wheel-ground contact.
- Use skeletal/rigged animation only where it adds value; vehicle motion should be driven by actual wheel/suspension state rather than decorative animation alone.

## Driving, physics and controls

Replace arcade-looking but unconvincing movement with a coherent handling model:
- fixed or semi-fixed physics timestep, acceleration, torque curve, gearing, engine braking, service brake, handbrake, steering response and speed-sensitive steering;
- tire grip and slip, traction limits, surface-dependent friction, suspension, damping, weight transfer and collision response;
- differentiated grip for asphalt, dirt, gravel, sand, snow and mud where those surfaces exist;
- AI vehicles with varied but fair driving behavior if race mode includes opponents;
- mobile touch controls with clear zones, pointer capture, multi-touch support, responsive feedback and adjustable sensitivity;
- keyboard/controller abstraction for desktop; remappable controls where feasible;
- camera follow must be stable and must not cause the vehicle to feel disconnected.
Do not fake physics with arbitrary position offsets. Document simplifications and validate handling with repeatable tests.

## Production team assignments

Producer/director: coordinate the work, own scope, maintain a decision log, integrate work and reject incomplete claims.

Technical director:
- produce engine scorecard and choose flagship/mobile/web architecture;
- define shared data contracts and asset conventions;
- verify actual toolchains and build paths before committing to an engine migration.

3D art pipeline:
- build Blender-based hero vehicle generation/import pipeline;
- create one detailed hero vehicle first, with UV/material/LOD/export validation;
- create environment asset kit and provenance manifest.

Rendering specialist:
- diagnose blur and rendering defects;
- implement coherent lighting, PBR materials, shadowing, reflections and post-processing per engine;
- provide quality tiers without degrading image clarity.

Physics engineer:
- implement and tune vehicle dynamics and surface interaction;
- add deterministic/repeatable handling tests.

Gameplay engineer and designer:
- improve race loop, vehicle feel, AI, camera, HUD, garage and progression;
- ensure the first playable minute is polished.

Animation engineer:
- implement wheel/suspension/body response and secondary animations tied to gameplay state.

World/level designer:
- rebuild one representative track to a high standard before scaling to every biome;
- add meaningful trackside composition, elevation, turns, landmarks and racing lines.

Audio designer:
- create or integrate original/licensed engine, tire, gear, wind, collision and environment sounds;
- no placeholder beeps presented as finished audio.

QA/performance engineer:
- create visual regression captures and interaction tests;
- profile CPU/GPU/memory, loading, frame pacing and thermal risk;
- test desktop and mobile quality tiers separately;
- maintain a known-defects list and block release on critical visual/gameplay regressions.

## Delivery sequence — vertical slices, not parallel chaos

Milestone A — Audit and engine decision:
- reproducible defect report, screenshots, test baseline, engine scorecard and architecture decision record.

Milestone B — Hero quality slice:
- one detailed vehicle, one polished track section, working camera, lighting, shadows, materials and convincing driving.
- Do not expand content until this slice is approved by objective acceptance checks.

Milestone C — Production systems:
- complete vehicle roster pipeline, garage, upgrades, AI, audio, weather and race progression.

Milestone D — Platform builds:
- flagship build for selected high-end target;
- mobile build with adaptive settings and touch controls;
- web build only if it remains useful.

Milestone E — QA and release:
- build artifacts, reproducible test report, screenshots/video evidence, device matrix, known limitations and installation/run instructions.

## Non-negotiable acceptance criteria

A milestone is not complete because files exist or CI passes. It must include:
- exact engine and version;
- changed files and commit SHA;
- build/test commands and raw pass/fail result;
- screenshot evidence from the actual running build when supported;
- clear labels: implemented, unit-tested, integration-tested, engine-smoke-tested, browser-tested, device-tested, or not verified;
- known defects and measured performance, never invented;
- no white screen, no persistent blur, no missing critical assets, no broken touch controls;
- a playable race from start to finish with pause/restart and reliable controls;
- no unlicensed or fabricated asset provenance.

## First Copilot execution prompt

You are the ILIYA GAME STUDIO production team. Execute this directive, not just summarize it.

Start with the Producer/Director and Technical Director. Inspect the repository and invoke the relevant specialist agents for independent, bounded work. First deliver Milestone A with concrete evidence. Then implement Milestone B on the selected engine. If the necessary editor/SDK/renderer or asset-generation capability is unavailable in this environment, do not fake it: build the best verifiable parts, provide exact local build steps, and mark the remaining work blocked.

Do not rewrite the existing web prototype until the engine decision is documented. Do not create a fake Unreal/Unity/Godot project that cannot open or build. Do not merge any PR. Keep all work on the assigned branch and open/update a PR for review.
