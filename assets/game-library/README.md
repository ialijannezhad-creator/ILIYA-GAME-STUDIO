# IGS Approved Game Asset Library

Place only assets that the project has permission to redistribute here.

## Supported hero assets
- `.glb` (preferred, self-contained)
- `.gltf` with every referenced buffer and texture kept in the same relative folder structure

## Required metadata
For every model, add a matching entry to `ASSET_MANIFEST.md` with:
- Exact relative file path
- Creator/source and original source URL
- License and redistribution permission
- Intended game role
- Known polygon/texture/animation notes
- Whether it is approved for redistribution

## Quality rules
- Do not add assets with unclear or non-redistributable licenses.
- Prefer authored PBR materials and real animation clips over placeholder geometry.
- Keep source originals; optimized copies belong in a separate generated output folder.
- Run `tools/asset_audit.py` before integration and inspect the model in `tools/asset_preview/`.
- Structural audit does not prove visual correctness or mobile performance.

This directory currently contains no production 3D models. The AI Game Creator will use procedural fallbacks until approved assets are added; it must not claim that missing models were generated.
