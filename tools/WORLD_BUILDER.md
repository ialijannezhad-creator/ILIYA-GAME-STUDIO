# IGS World Builder

Version 1.16.0 adds deterministic procedural environment generation for Three.js projects. It creates runtime geometry; it is not an AI image prompt or a new game engine.

## Generate a world

Copy the example JSON template into the game project as igs.world.json, edit its values, then run from the ILIYA GAME STUDIO repository:

    python tools/world_builder.py --config /path/to/game/igs.world.json --output-dir /path/to/game/generated/world

Validate without writing output:

    python tools/world_builder.py --config /path/to/game/igs.world.json --validate-only

The output directory contains:
- world.generated.mjs — executable Three.js world factory.
- world.generated.json — normalized, versioned configuration.
- preview.html — orbitable browser preview.
- report.json and report.md — generation summary and evidence limitations.

## Add it to a Three.js game

The generated module accepts the existing Three.js namespace to avoid bundling a second copy:

    import * as THREE from "three";
    import { createWorld } from "./generated/world/world.generated.mjs";

    const world = createWorld(THREE);
    scene.add(world.group);

    // When unloading or replacing the world:
    scene.remove(world.group);
    world.dispose();

The factory returns an object with group, metadata, and dispose(). Its group contains a deformed terrain grid, smoothed route ribbon, InstancedMesh vegetation and rocks, and optional shallow water patches. It does not add lights or replace the host game's renderer, camera, physics, controls, or gameplay.

## World settings

- biome: forest, desert, alpine, canyon, or swamp.
- quality: mobile, balanced, or high. This is an intent label; numeric settings control actual geometry counts.
- seed: fixed integer for deterministic terrain and prop placement.
- size.width / size.depth: 40–500 world units.
- terrain.segments: grid resolution from 24 to 192.
- terrain.amplitude: terrain height control from 1 to 40.
- route.points: 3–10 normalized [x, z] points, each coordinate in the 0–1 range.
- vegetation.count: 0–2500 requested instances.
- rocks.count: 0–1200 requested instances.
- water.enabled: adds three simple water patches; this is not a hydrology simulation.

Repeated props use shared geometry and InstancedMesh batches. Placement is seeded and objects near the route are rejected to keep a corridor clear.

## Preview

Serve the generated folder over HTTP; direct file:// opening may be blocked by browser module security:

    python -m http.server 8000 --directory /path/to/game/generated/world

Open http://localhost:8000/preview.html. The preview imports Three.js r170 and OrbitControls from jsDelivr, so previewing needs network access. A game can use its own installed Three.js version if it provides the APIs used by the generated module.

## Validation

    python -m unittest tools.test_world_builder -v
    python tools/world_builder.py --config templates/igs.world.example.json --output-dir artifacts/igs-world
    node --check artifacts/igs-world/world.generated.mjs
    node tools/fixtures/world-builder/smoke.mjs artifacts/igs-world/world.generated.mjs

The runtime smoke test uses the pinned Three.js version installed by CI. It instantiates the generated world, checks its meshes and instancing, and disposes it.

## Current scope and next integrations

Implemented: seeded terrain, five biome palettes and height variations, smoothed route ribbon, instanced vegetation and rocks, optional water patches, browser preview, reports, and tests.

Not implemented: AI model generation, AI-authored textures, terrain erosion simulation, route collision/physics, navmesh, automatic biome transitions, Godot scene export, or Unity scene export.

Generated worlds still need lighting/art-direction review and performance checks on target hardware. The preview is not a substitute for an in-game integration test.
