# IGS Advanced Rendering Lab

Version: 1.20.0
Runtime: Three.js 0.170.0

## Included

- Mobile, Balanced and High renderer profiles.
- Bounded pixel ratio, sRGB output and ACES Filmic tone mapping.
- Hemisphere fill, directional sun and cool fill lights.
- Real directional shadow maps with profile-based map sizes, bias and normal bias.
- MeshStandardMaterial and MeshPhysicalMaterial helpers.
- Scene-wide roughness/metalness tuning for compatible materials.
- Reversible linear or exponential fog.
- Optional post-processing with EffectComposer, UnrealBloomPass and OutputPass.
- Browser viewer for local GLB inspection and live parameter tuning.
- JSON report through the existing graphics profiler.

## Open the live lab

Serve the repository:

    python tools/igs.py serve . --port 8000

Open:

    http://localhost:8000/tools/rendering_lab/

The demo scene shows PBR materials, procedural image-based lighting, dynamic directional shadows, fog and optional bloom. Load a self-contained GLB to inspect your model. The file is parsed locally and is not uploaded. For a GLTF that depends on external buffers or textures, use the general Asset Preview folder loader.

The viewer downloads Three.js r170 and its loader/post-processing modules from jsDelivr. An internet connection is required for the viewer libraries.

## Runtime integration

    import * as THREE from "three";
    import {
      createRenderer, createLightingRig, applyRenderingProfile
    } from "./rendering_runtime.mjs";
    import { createPostProcessing } from "./postprocessing.mjs";

    const renderer = createRenderer(THREE, { profile: "balanced" });
    const lighting = createLightingRig(THREE, scene, {
      intensity: 1,
      shadowMapSize: 1024
    });

    applyRenderingProfile(THREE, renderer, scene, "balanced");
    const post = createPostProcessing(THREE, renderer, scene, camera, {
      enabled: false,
      strength: 0.42
    });

    // In the render loop:
    post.render();

    // On resize:
    renderer.setSize(width, height, false);
    post.resize(width, height);

    // On scene unload:
    post.dispose();
    lighting.dispose();
    renderer.dispose();

To get visible shadows, enable renderer.shadowMap, set castShadow=true on the directional light and occluding meshes, and receiveShadow=true on ground/receiving meshes. Keep the shadow camera frustum fitted to the active area. Tune bias and normalBias to reduce shadow acne and detachment.

## PBR materials

createPBRMaterial(THREE, options) creates Standard or Physical materials. Roughness and metalness are clamped to 0..1. Physical options include clearcoat, clearcoat roughness, transmission and IOR.

The helpers do not create base-color, normal, roughness, metallic, AO or emissive textures. Supply authored texture maps from the asset pipeline. applyPBRToScene(scene, settings) changes compatible material roughness and metalness. Set object.userData.igsPBRLocked=true to opt out unless force=true is explicitly used.

## Profiles and costs

Mobile: pixel ratio up to 1.0, 512 shadow map, no bloom by default.
Balanced: pixel ratio up to 1.35, 1024 shadow map, no bloom by default.
High: pixel ratio up to 1.75, 2048 shadow map; bloom can be enabled.

Bloom and larger shadow maps cost GPU memory/bandwidth. Use Mobile or Balanced on low-end phones and verify the real result on the target device. Profile counters are not GPU timings.

## Tests

    npm install --no-save three@0.170.0
    node --test tools/test_rendering_runtime.mjs
    node tools/fixtures/rendering-lab/smoke.mjs
    node --check tools/rendering_lab/postprocessing.mjs
    node --check tools/rendering_lab/app.mjs

Tests exercise Three.js scene objects, renderer policies through a renderer double, PBR materials, lighting creation/disposal and atmosphere validation/restoration. They do not create a WebGL context or benchmark a physical phone.

## Current boundaries

- Runtime implementation and live viewer target Three.js/browser projects.
- Godot and Unity remain supported by existing IGS audit/CI workflows; this stage does not add native adapters for Forward+, Compatibility, URP or HDRP.
- No AI-generated HDRI, custom texture generation, ray tracing, path tracing, SSAO, volumetric fog or cinematic depth-of-field implementation is included.
- The viewer's reflections use procedural RoomEnvironment PMREM, not a photographed HDRI.
- Browser profiler counters are diagnostics, not GPU timer queries.
- Always verify shadow quality, PBR appearance, post-processing cost and frame pacing on the target device.
