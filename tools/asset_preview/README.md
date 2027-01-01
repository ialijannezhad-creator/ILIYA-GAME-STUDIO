# IGS 3D Asset Preview

A browser-based Three.js viewer for local GLB/glTF assets. It is designed to complement, not replace, `tools/asset_audit.py`.

## Open it

Serve the repository root over HTTP (do not open the HTML as a `file://` URL):

```bash
python tools/igs.py serve . --port 8000
```

Then open `http://localhost:8000/tools/asset_preview/` in a modern browser. An internet connection is required because the pinned Three.js r170 modules are loaded from jsDelivr.

## Browse the approved project library

The top **Library assets** selector reads `assets/game-library/asset-manifest.json` and lists entries explicitly marked `redistribution_approved: true`. Select an entry and choose **Load from library**. GLTF sidecar buffers and textures load from their normal relative repository URLs. Only approved entries are listed; local file and folder import remain available. Serve the repository root over HTTP.

## Load a model

- **Open GLB / GLTF** loads one file. This is best for a self-contained GLB.
- **Open asset folder** reads a directory selection and lets you choose the root `.glb` or `.gltf`. Use this for GLTF assets that reference separate buffers or textures.
- Drag and drop supports a single GLB/GLTF file; use folder import for GLTF sidecar resources.

The selected files are read locally in the browser. The viewer maps relative GLTF resource URLs to the selected local files; it does not upload model files to a server.

## Features

- Orbit, pan, zoom, and automatic camera framing.
- Mesh/geometry count, estimated vertices and triangles, material/texture counts, animation clip count, skin joint count, and selected file size.
- Animation selection, play/stop, and playback speed control.
- Material property inspector, wireframe toggle, grid, axes, and optional skeleton overlay.
- PNG screenshot and JSON summary export.

## Technical notes

Three.js and GLTFLoader are pinned to r170. The renderer caps pixel ratio at 1.5 and requests a low-power context to keep the preview reasonable on mobile hardware. Skeleton visualization and wireframe are off by default. Large models can still exceed phone memory or GPU capacity.

The preview's triangle/vertex counts are runtime geometry estimates. They are not a complete draw-call count and do not prove engine compatibility, visual correctness, rig quality, or real-device performance. Use `tools/asset_audit.py` for static structural checks and the target engine/device for final validation.
