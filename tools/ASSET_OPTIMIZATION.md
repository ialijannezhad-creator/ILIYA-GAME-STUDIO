# GLB / glTF Asset Optimization

The IGS optimizer is a safety-oriented orchestration layer around the official glTF Transform CLI. It preserves the source file, uses explicit profiles, validates every generated output, records file-size changes, and keeps lossy LOD simplification separate from the default optimization pass.

## Install

Install a pinned CLI version with Node.js LTS:

```bash
npm install --global @gltf-transform/cli@4.5.1
gltf-transform --version
```

The optimizer can use a different executable with `--cli` or the `GLTF_TRANSFORM_BIN` environment variable.

## Standard optimization

```bash
node tools/asset_optimizer.mjs --mode optimize \
  --input assets/vehicle.glb \
  --output build/vehicle.mobile.glb \
  --profile mobile
```

Profiles are defaults, not performance promises:

| Profile | Texture max edge | Geometry compression | Texture handling |
|---|---:|---|---|
| mobile | 1024 px | Meshopt | WebP |
| balanced | 2048 px | Meshopt | WebP |
| quality | 4096 px | none | automatic format handling |

Override settings explicitly when needed:

```bash
node tools/asset_optimizer.mjs --mode optimize \
  --input assets/hero.glb --output build/hero.glb \
  --profile balanced --texture-size 1024 \
  --compression draco --texture-format webp
```

The default pass disables mesh simplification, hierarchy flattening, mesh joining, instancing, and palette merging. Those transforms can change scene structure, object grouping, or visual results; opt into them only through a separately reviewed pipeline. The optimizer refuses in-place source overwrite, requires a GLB output (to keep external resources packed into one file), validates the temporary result, and refuses to overwrite existing outputs unless `--overwrite` is supplied.

A JSON report records CLI version, settings, command, validation result, and before/after file sizes. A smaller file is not guaranteed; compare the report's size delta.

## LOD variants

For a static prop, produce separate simplified GLB files:

```bash
node tools/asset_optimizer.mjs --mode lod \
  --input assets/crate.glb --output build/crate-lods \
  --lod-ratios 0.75,0.5,0.25
```

The ratio is a target fraction of vertices to retain, not an exact guaranteed triangle count. Each output is validated and included in `igs-lod-report.json`. Animated, skinned, and morph-target assets are blocked by default. `--allow-animated-lod` is an explicit expert override and does not guarantee correct deformation.

This command creates asset variants only. It does not create runtime distance switching, cross-fades, collision LODs, or visual silhouette checks. Integrate and inspect LODs in the actual game engine.

## Useful commands

```bash
# Print the exact planned optimizer command without running it.
node tools/asset_optimizer.mjs --mode optimize --input assets/prop.glb --output build/prop.glb --profile mobile --dry-run

# Inspect a model's component and draw-call information.
gltf-transform inspect assets/prop.glb

# Run static structural checks before and after optimization.
python tools/asset_audit.py --input assets
python tools/asset_audit.py --input build
```

## Runtime and quality cautions

- Meshopt, Draco, and quantization can require compatible decoder support in the target engine/runtime.
- WebP and AVIF mainly reduce encoded asset/package size; they do not guarantee lower decoded GPU texture memory.
- Texture resizing and lossy encoding can affect appearance. Review all important materials and texture channels.
- Mesh simplification can affect silhouettes, UVs, normals, skinning, and morph targets. Keep originals and inspect variants.
- Mesh joining, instancing, or flattening can change object-level animation and scene hierarchy. They are disabled by default here.
- Fewer triangles or smaller files do not automatically mean fewer draw calls or higher FPS.
- Confirm import, materials, animation, memory, and frame times in the actual target engine and physical device.
