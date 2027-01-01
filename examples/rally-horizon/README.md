# Rally Horizon — Playable Vertical Slice

Rally Horizon is a mobile-first arcade rally prototype produced by the ILIYA GAME STUDIO production pipeline. It now includes a three-stage championship, a persistent vehicle garage, detailed procedural 3D vehicle models and a configurable real-time graphics pipeline.

## Run

Open this directory through a local static HTTP server, then visit `index.html`. The game loads the pinned Three.js 0.170.0 module from jsDelivr, so an internet connection is required for the renderer dependency.

The project has no build step, no backend, no account requirement and no API key.

## Controls

- **Keyboard:** A/D or Left/Right to steer, W/Up to accelerate, S/Down to brake.
- **Touch:** hold the left/right steering pads and the gas/brake pedals.
- **Pause:** use the pause button or press P / Escape.
- **Restart:** use the restart button.

The stage includes a third-person chase camera, a winding highland road, procedural rally vehicle, roadside scenery, route tokens, collision obstacles, checkpoints and a finish condition. The environment and vehicle are procedural Three.js meshes; no third-party model, texture, audio or animation asset is claimed.

## Verification

Run the browser integration test from the repository root:

```sh
npm install --no-save playwright
npx playwright install chromium
node tests/rally_horizon_browser.mjs examples/rally-horizon
```

The test exercises the start, steering, pause, resume, restart and mobile touch-control paths. It is a browser smoke test, not proof of performance or visual quality on a physical Android device.

## Current scope

This is a playable prototype, not a finished commercial game. Imported artist-authored GLB hero models, more advanced rigged character/vehicle animations, original audio, fine-tuned physics, extra race modes and physical-device profiling remain future production work.
