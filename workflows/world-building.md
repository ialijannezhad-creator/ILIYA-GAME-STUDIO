# /world-building — Procedural World Generation

## Goal
Generate a reproducible Three.js environment from a project-owned igs.world.json without replacing the target game's existing gameplay systems.

## Procedure
1. Inspect the project and confirm its Three.js version, module/bundler setup, coordinate convention, world scale, lighting, camera, collision, and performance constraints.
2. Copy templates/igs.world.example.json into the game as igs.world.json.
3. Choose biome, fixed seed, world dimensions, terrain resolution, route points, vegetation count, rock count, and water option.
4. Validate the config with python tools/world_builder.py --config igs.world.json --validate-only.
5. Generate into a new output directory. Do not overwrite authored terrain or assets without approval.
6. Preview the result over HTTP and inspect route clearance, terrain intersections, scale, normals, palette, and prop density.
7. Integrate createWorld(THREE) into the existing scene; preserve camera, lighting, player, controls, collision, audio, UI, and save systems.
8. Run Python unit tests, Node runtime smoke, browser QA, and target-device checks appropriate to the project.
9. Report generated outputs, seed/config, performance evidence, visual findings, and unverified work.

## Definition of done
The runtime factory creates a valid Three.js group with terrain, optional route/water, deterministic instanced props, metadata, and disposal. Tests verify config validation and real Three.js runtime instantiation. Do not call this an AI-authored world: it is procedural generation until a model adapter is implemented.
