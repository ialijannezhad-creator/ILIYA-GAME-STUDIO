# Asset Pipeline Standard

## Asset record
For every non-trivial asset, record:
- File path and asset type.
- Source/creator and license or permission.
- Intended use and target platform.
- Dimensions, format, compression, and approximate size where relevant.
- Import settings and dependencies.
- Whether it is temporary, approved, or production-ready.

## 3D assets
- Apply sensible scale and origin/pivot conventions.
- Check polygon count, material count, texture count, and animation complexity.
- Prefer efficient formats supported by the target engine.
- Validate normals, UVs, tangents, transparency, and animation clips.
- Use LODs or simplified variants for large scenes where appropriate.

## Textures and audio
- Choose dimensions based on visible screen contribution.
- Use platform-appropriate compression when supported.
- Avoid unnecessary duplicate maps and oversized source files in runtime builds.
- Keep audio levels consistent and avoid clipping.
- Stream or compress long audio where appropriate.

## Pipeline safety
- Keep source assets separate from generated/imported output when the engine expects it.
- Never overwrite an original source without a backup or version-control history.
- Verify license terms before shipping.
- Do not use unlicensed commercial references as production assets.

## Validation
Check that assets load on target platforms, paths are case-correct, materials render as expected, and missing-file behavior is understandable.
