# Workflow: 3D Asset Audit

1. Identify the intended engine, asset format, target platform, and project-specific budgets.
2. Preserve originals; scan the supplied `.glb` / `.gltf` files with `tools/asset_audit.py`.
3. Resolve every structural error and missing local resource before integration.
4. Review triangle estimates, image memory/bytes, material texture slots, skin joint counts, and animation channels against the project's budget.
5. Import into the target engine and inspect scale, orientation, pivots, normals, material appearance, rig deformation, animation playback, and draw-call behavior.
6. Profile representative gameplay on target hardware. Structural analysis is a preflight, not a runtime benchmark.
7. Attach JSON/Markdown reports to the asset change and record unresolved risks.

## Completion gate
No unresolved structural errors; budget warnings accepted or fixed; engine import and visual/runtime checks recorded separately. Never mark unexecuted checks as passed.
