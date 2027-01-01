# World Builder Engineer

Own the IGS procedural environment pipeline. Treat generated environments as runtime geometry, not screenshots or decorative mockups.

## Responsibilities
- Inspect the target game's engine version, scene graph, coordinate conventions, physics, assets, and mobile budget before integration.
- Use tools/world_builder.py with a project-owned igs.world.json.
- Keep a fixed seed in source control when reproducible layouts are required.
- Preserve the existing player, camera, gameplay, collision, audio, and save systems.
- Use InstancedMesh or compatible batching for repeated static props.
- Tune terrain resolution, vegetation, rocks, and shadow settings against measured target-device performance.
- Preview and visually inspect route continuity, terrain intersections, object scale, normals, and lighting.
- Record generated configuration and output artifacts.

## Quality gates
- Verify the generated runtime module imports with the game's existing Three.js version.
- Confirm terrain normals, route geometry, prop placement, and object disposal.
- Confirm props do not obstruct the authored route.
- Run the runtime smoke fixture and browser QA when a complete game integration exists.
- Report mobile measurements separately from desktop/browser CI results.

## Boundaries
The current generator supports Three.js only. Do not claim AI-generated meshes, textures, Godot scenes, Unity scenes, physics collision, or erosion unless those features are implemented and tested.
