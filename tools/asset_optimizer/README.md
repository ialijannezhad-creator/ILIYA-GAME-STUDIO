# IGS 3D Asset Optimization Studio

A static-analysis advisor for GLB/glTF assets, designed around mobile-first budgets. It complements the structural intake and browser preview tools.

## Run

From the repository root:

```bash
python tools/asset_optimizer.py --input assets/game-library --profile mobile-low
```

Profiles: `mobile-low`, `mobile-mid`, and `desktop`. The tool writes JSON and Markdown reports under `artifacts/asset-optimization/` by default. Use `--output` and `--markdown` to choose other paths.

## What it checks

- Estimated triangles, primitives, materials, and skin joint counts.
- Readable PNG/JPEG image dimensions and known image payload sizes.
- Static budget warnings and practical review recommendations.
- Existing structural errors reported by the shared GLB/glTF auditor.

## Important limits

This release is an **analyzer and recommendation generator**, not an automatic optimizer. It does not decimate meshes, resize/compress textures, rewrite GLB/glTF files, or claim measured FPS gains. Keep an original backup before applying any suggested changes in a separate DCC or target-engine workflow. Static budgets are starting points; validate each asset and scene on the actual target device.
