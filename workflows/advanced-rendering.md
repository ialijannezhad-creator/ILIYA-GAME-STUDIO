# Advanced Rendering Pipeline

## Goal

Configure a scalable Three.js real-time rendering setup and inspect it with the IGS Rendering Lab.

## Procedure

1. Inspect the target project, Three.js version, renderer setup, scene scale and target hardware.
2. Select Mobile, Balanced or High from the rendering profile template.
3. Configure sRGB output, ACES tone mapping and a bounded pixel ratio.
4. Add one shadow-casting directional key light with hemisphere/fill lighting.
5. Mark the correct meshes as shadow casters and receivers; fit the shadow camera to the playable region.
6. Use PBR materials with authored maps and tune roughness/metalness.
7. Add fog and optional bloom only when the art direction benefits and target hardware can afford it.
8. Run the graphics profiler, inspect warnings, compare profiles and test on a physical device.
9. Record exact settings, device and evidence. Do not confuse renderer counters with GPU timing.

## Definition of done

The scene uses an explicit rendering profile, key lighting and shadow policies are configured, PBR settings are valid, optional post-processing has a low-cost fallback, and a profiler report plus physical-device validation status are recorded.
