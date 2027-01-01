# Workflow: Runtime LOD & Draw-Call Optimization

1. Record a baseline on the target engine/device: renderer.info counters, frame intervals, scene state, camera position, render passes, and thermal conditions where practical.
2. Inspect repeated mesh/material combinations and distinguish static props from animated/gameplay objects.
3. Mark only known static meshes with `userData.igsStatic = true`; tag animated ancestors with `userData.igsAnimated = true`.
4. Run `createStaticInstanceBatches` on a copied/test scene and inspect skipped reasons, hierarchy changes, transforms, shadows, collisions, picking, and estimated savings.
5. Generate high/medium/low asset variants separately. Verify matching pivots, dimensions, materials, silhouette, normals, and UVs.
6. Attach variants using `createDistanceLOD`; choose distance thresholds based on camera scale, scene density, and target resolution. Tune hysteresis to avoid visible popping.
7. Sample renderer.info metrics consistently before and after. Compare actual draw calls, triangles, geometry/texture counts, and frame times.
8. Test gameplay features that rely on source mesh identity, raycasting, shadows, collisions, animation, and multiple cameras.
9. Profile on physical target hardware. Revert any transformation that causes visual or gameplay regression.

## Completion gate
Measured improvement must be demonstrated under comparable scene/camera/pass conditions; visuals and interaction must remain correct; animated assets must be protected; target-device results and remaining unknowns must be recorded.
