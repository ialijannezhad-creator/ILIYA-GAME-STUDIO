# Character and Animation Pipeline

## Goal

Validate a rigged character, inspect its bones and clips, map common animation names to gameplay states, and integrate the Three.js animation controller with the host game's movement system.

## Procedure

1. Load a self-contained rigged GLB into the Character Studio browser tool.
2. Inspect the readiness report, skinned mesh count, bone hierarchy and skin attributes.
3. Enable the skeleton overlay and review the rest pose and joint placement.
4. Play every clip and confirm it deforms the expected bones and mesh regions.
5. Map Idle, Walk, Run, Jump, Land and Interact clips by clear clip names.
6. Export the JSON audit report and keep it with the game asset.
7. Integrate the character animation runtime into the game's Three.js update loop.
8. Keep physics, world movement, collision and environment interaction in the host game.
9. Test on the actual target device and report any deformation or performance issues.

## Definition of done

The character passes structural rig checks, available clips are mapped and previewed, the runtime controller transitions states without errors, resources are disposed correctly, and missing clips or deformation concerns are documented.
