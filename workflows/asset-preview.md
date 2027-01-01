# Workflow: Interactive 3D Asset Preview

1. Run `tools/asset_audit.py` first and resolve structural errors.
2. Serve the repository over HTTP and open `tools/asset_preview/` in a modern browser.
3. Load a GLB directly or choose the complete folder for GLTF sidecar files.
4. Frame the model; inspect all sides, scale/orientation, mesh visibility, material properties, texture assignment, and wireframe topology.
5. Play every animation clip and inspect transitions. Enable the skeleton overlay only when needed.
6. Export a JSON preview report and optional PNG screenshot.
7. Import the asset into the actual target engine; verify material conversion, animation retargeting, pivots, collision setup, memory, and runtime performance independently.
8. Record browser, device, model version, observations, and unresolved issues.

## Completion gate
No unreviewed structural errors; preview loads all required resources; relevant animations and materials are inspected; engine import/runtime checks are either completed or explicitly marked Not verified.
