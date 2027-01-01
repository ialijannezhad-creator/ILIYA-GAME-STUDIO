# Rally Horizon / Mountain Rush — Milestone A Initial Repository Audit

Date: 2027-01-01
Branch: `copilot-ai-production-team-v1`
Scope: source inspection of `games/mountain-rush-3d/index.html`, its README, and the repository's documented engine guides.
Status: **source audit only** — no claim of a running-device test, screenshot capture, frame-rate measurement, or successful native engine build.

## 1. Current implementation observed

The current playable web prototype is a single HTML file using Three.js 0.170.0 from jsDelivr.

Observed implementation:
- Procedural closed Catmull-Rom circuit with ribbon road geometry.
- Procedural cone-based mountain silhouettes, low-poly trees and rocks.
- Procedural box-based car body/cabin and cylinder wheels.
- Basic chase camera, keyboard/touch input, speedometer, timer, checkpoints and three-lap loop.
- Hemisphere + directional lighting; PCF soft shadows at 1024 map resolution.
- ACES tone mapping and renderer pixel ratio capped at 1.6.
- No imported production vehicle mesh, UV set, authored PBR texture set, LOD chain, rigged vehicle asset, or documented Blender export pipeline is present in this game folder.
- No imported terrain/foliage asset library or authored biome material sets are present in this game folder.
- No real vehicle dynamics library/model is evident in this file; movement is track-progress advancement plus lateral offset and simple speed loss.

## 2. Concrete quality risks found in source

| Area | Evidence in source | Impact / next action |
|---|---|---|
| Vehicle art | Body, cabin and trim are assembled from BoxGeometry; wheels from CylinderGeometry | Cannot meet realistic hero-car target. Create/import a proper GLB hero asset with separate body, glass, lights, wheels and authored materials. |
| Environment | Trees use ConeGeometry; mountains use ConeGeometry; rocks use DodecahedronGeometry | Strong low-poly/procedural appearance. Replace hero-view assets and improve terrain composition/material variation. |
| Surface response | Single MeshStandardMaterial for road and one for ground | No authored asphalt/gravel/dirt material response or surface-dependent grip. |
| Lighting | One directional light and hemisphere light; shadow map 1024 | Basic lighting baseline only. Need shadow stability and quality tiers validated on target hardware. |
| Reflections | No environment map/reflection pipeline configured | Vehicle paint and glass lack convincing environment response. |
| Motion blur / post | No motion-blur pipeline is present in this file | Do not add blur blindly; first establish a sharp baseline and only add restrained speed effect after acceptance. |
| Driving model | Speed changes and progress/offset are hand-coded; collisions only subtract speed | Not credible tire/suspension/weight-transfer physics. Implement and test a defined vehicle model. |
| Asset delivery | Three.js loaded from a CDN import map | First launch requires network and CDN availability; consider locally bundled runtime for dependable packaging. |
| Mobile validation | DPR capped at 1.6, but no measured device profile is included | A cap alone is not performance evidence. Capture real frame pacing, GPU/CPU and memory on target devices. |

## 3. Engine/toolchain decision — preliminary, not a build claim

Repository engine guides exist for Godot, Unity and Three.js. No Unreal project or Unreal-specific build adapter was found in the inspected root engine-guide listing. The existence of a guide is not proof that an editor, license, SDK, export template or build runner is available.

| Candidate | What repository evidence supports | Decision |
|---|---|---|
| Three.js | Existing browser game and guide; immediate web iteration path | Keep as the web preview/portable prototype while the hero slice is improved. |
| Godot | Guide plus documented headless CI runner in repository docs | Strong open-source candidate for a native/mobile prototype, pending actual editor/template and project validation. |
| Unity | Guide plus documented optional CI runner; docs state licensing and Android modules are required | Candidate for mobile if a valid licensed editor and Android toolchain are actually available. |
| Unreal Engine 5 | No Unreal project/build adapter observed in the inspected root listing | Do not select or promise a UE5 build until an actual editor/toolchain and automation path are demonstrated. |

**Preliminary recommendation:** do not migrate the whole game blindly. Keep the web edition buildable, and evaluate Godot versus Unity for the native mobile edition using actual CI capability and target-device profiling. UE5 remains a high-end flagship option only if a real licensed toolchain becomes available. This is a provisional decision based on repository evidence, not an engine benchmark.

## 4. Milestone B vertical-slice scope

Do not add more cars/tracks yet. Build one quality slice with:
1. One detailed original hero car asset (GLB for web; source asset and provenance retained).
2. One short, composed mountain road section with terrain variation, proper road shoulder, rocks/foliage clusters and readable racing line.
3. PBR material set for paint, glass, rubber, metal, road and terrain.
4. Clear daylight lighting, stable shadows, environment reflections where supported, and sharp output at native canvas size.
5. A damped chase camera with speed-sensitive FOV; no persistent blur.
6. A coherent vehicle handling model with acceleration, braking, steering response, grip, surface friction and suspension response.
7. Touch + keyboard controls, pause/restart, and a short finishable test route.

## 5. Required validation before claiming completion

- Browser smoke test on the served build (not file://).
- No console errors or failed critical asset requests.
- Screenshot from the actual running build at desktop and mobile aspect ratios.
- Explicitly report renderer resolution, DPR, shadow settings and quality tier.
- If a physical target phone is available, record model, OS, test duration, frame-time distribution, memory and thermal observations. Otherwise label device testing **not performed**.
- Record exact commit SHA, commands, test output, known issues and asset provenance.
- No claim of FPS, device compatibility, native export or visual acceptance without evidence.

## 6. Immediate blockers / next work

1. This audit is source-based; browser automation/screenshot capture has not yet been demonstrated for this branch.
2. No imported hero vehicle asset currently exists in the inspected game folder.
3. Native engine choice remains provisional until CI editor/toolchain availability is confirmed.
4. Do not use a new post-processing stack as a substitute for the hero asset, world art, material and physics work.

**Acceptance state:** Milestone A source inspection recorded. Full Milestone A (live reproduction, toolchain verification, screenshot evidence and actual engine build checks) remains incomplete. Milestone B has not yet been implemented.
