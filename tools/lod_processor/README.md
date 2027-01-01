# IGS LOD & Mesh Processing Studio

Generate separate, real GLB level-of-detail variants with Blender's Decimate modifier. The original input is never overwritten.

## Requirements

- Blender with the glTF 2.0 importer/exporter enabled (included in standard Blender distributions).
- A local `.glb` or `.gltf` source model.

## Usage

```bash
python tools/lod_processor.py --input path/to/vehicle.glb --output-dir artifacts/lod --ratios 0.5,0.25
```

This produces files such as `vehicle_LOD50.glb`, `vehicle_LOD25.glb`, and a JSON report. The ratios are relative Decimate modifier targets; the final triangle count can differ due to topology and mesh constraints.

If Blender is not on PATH:

```bash
python tools/lod_processor.py --input vehicle.glb --blender /path/to/blender
```

Use `--dry-run` to inspect the command without launching Blender.

## Safety and quality behavior

- Each LOD is built by re-importing the original source, so reductions do not compound from one output to the next.
- Meshes with armature modifiers or shape keys are skipped to avoid silently damaging skinning or morph animation.
- Other static mesh objects receive a Blender Decimate modifier and are exported as independent GLB files.
- The source file is not edited or overwritten.
- The tool does not automatically configure runtime LOD switching in Unity, Godot, or Three.js.

## Required review

Decimation can change silhouettes, UVs, normals, material boundaries, and small details. Inspect every generated model, test its materials and animation behavior in the target engine, and profile the actual target device. Do not treat a ratio as a guaranteed triangle percentage or FPS gain.

## CI

Unit tests cover ratio validation, output naming, and command construction. A separate GitHub Actions integration job installs Blender, creates a deterministic test GLB, generates two LOD variants, and verifies that the exported triangle counts are lower. This validates the Blender processing path in CI; it is not a substitute for visual review or target-device profiling.
