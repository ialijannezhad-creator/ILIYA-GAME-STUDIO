# Workflow: 3D Asset Optimization

1. Preserve a source copy and run `tools/asset_audit.py`.
2. Run `gltf-transform inspect` to understand whether the asset is geometry-heavy, texture-heavy, or has excessive scene complexity.
3. Select a project profile based on the target engine/device; do not treat the example numbers as universal hardware limits.
4. Run `tools/asset_optimizer.mjs --mode optimize` into a new GLB output path.
5. Review the JSON optimization report and compare encoded file sizes.
6. Re-run `tools/asset_audit.py` on the optimized output. Resolve validation errors or regressions.
7. Preview the output in `tools/asset_preview/` and check textures, materials, object grouping, model scale, and all animations.
8. For static props only, generate optional LOD variants with `--mode lod`; keep ratios explicit and review every variant.
9. Import into the actual target engine. Confirm decoder support, texture color spaces, animation behavior, material fidelity, memory, draw calls, and physical-device frame times.
10. Record tested devices and leave unexecuted checks marked Not verified.

## Completion gate
The original asset remains intact; generated outputs pass structural validation; visual/animation regressions are reviewed; profile and size delta are recorded; runtime performance claims are based on actual engine/device measurements, not file size alone.
