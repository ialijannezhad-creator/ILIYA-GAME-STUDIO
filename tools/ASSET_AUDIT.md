# 3D Asset Audit (GLB / glTF)

`tools/asset_audit.py` is a Python 3.10+ standard-library inspector for glTF 2.0 JSON files and GLB 2.0 containers. It reads the GLB header/chunks, parses the JSON chunk, and inspects model structure without rendering or downloading remote resources.

## Run

```bash
python tools/asset_audit.py --input path/to/model.glb --output asset-report.json --markdown asset-report.md
python tools/asset_audit.py --input path/to/assets --max-triangles 25000 --max-texture-mb 16 --max-joints 64 --fail-on-warnings
python -m unittest discover -s tools -p "test_*.py" -v
```

## What is inspected

- GLB v2 header, declared file length, chunk boundaries, JSON chunk ordering, and JSON validity.
- glTF version, accessors, buffer views, buffers, external resource references, and path traversal.
- Nodes, meshes, primitives, POSITION/index accessor counts, and estimated triangle totals for triangle lists, strips, and fans.
- Materials, texture slots, texture/image references, and available PNG/JPEG dimensions.
- Animation clip names, channel counts, target paths, node and sampler references.
- Skin joint references and largest joint count per skin.
- Optional per-asset triangle, known image-byte, and joint-count budgets.

## Important interpretation limits

Triangle values are estimates based on accessor element counts; they do not validate vertex data, topology, draw calls, shader complexity, or rendered appearance. Vertex totals are summed per primitive and can count shared accessors more than once. Image-byte totals include external and data-URI images when measurable, not unknown embedded buffer-view payloads or remote resources. Remote URIs are never fetched. This tool does not decode every mesh buffer, render the model, inspect animation quality, or benchmark a real GPU/device. Budgets must be chosen for the actual scene and target hardware.
