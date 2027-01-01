# IGS Approved Game Asset Library

Place only assets that the project has permission to redistribute here.

## Supported hero assets
- `.glb` (preferred, self-contained)
- `.gltf` with every referenced buffer and texture kept in the same relative folder structure

## Registering an asset
Add the model file and register it in `asset-manifest.json`. Each entry must include:
- `path`: exact path relative to this directory
- `creator`: creator or source organization
- `source_url`: original source page
- `license`: exact license identifier or terms reference
- `intended_role`: intended use in a game
- `redistribution_approved`: explicitly set to `true` only after checking the license

Example entry:

```json
{
  "path": "vehicles/rally-car.glb",
  "creator": "Creator name",
  "source_url": "https://example.com/model-page",
  "license": "CC-BY-4.0",
  "intended_role": "player vehicle",
  "redistribution_approved": true
}
```

## Quality rules
- Do not add assets with unclear or non-redistributable licenses.
- Prefer authored PBR materials and real animation clips over placeholder geometry.
- Keep source originals; optimized copies belong in a separate generated output folder.
- Run `python tools/asset_pipeline.py` to validate the manifest and structurally audit every registered model.
- Run `python tools/asset_audit.py` for lower-level GLB/glTF diagnostics.
- Structural audit does not prove visual correctness or mobile performance.

The starter library is intentionally empty. The intake tool does not create models, auto-rig characters, or synthesize animation clips. Human review of provenance, license, appearance, scale, rigging, and animation remains required.
