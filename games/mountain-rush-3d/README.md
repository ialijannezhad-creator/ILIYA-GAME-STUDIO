# MOUNTAIN RUSH 3D

A mobile-first Three.js arcade mountain racer created with ILIYA GAME STUDIO.

## Run

Serve this directory from any static HTTP server (ES modules and the Three.js CDN import map require HTTP/HTTPS):

```bash
python -m http.server 8000
```

Open `http://localhost:8000/games/mountain-rush-3d/` from the repository root, or publish this folder with GitHub Pages.

## Controls

- Keyboard: W / Up accelerate, S / Down brake, A/D or Left/Right steer, P/Escape pause.
- Touch: left/right steering and brake/accelerate buttons.

## Features

Procedural sports car and rotating wheels, closed winding mountain circuit, procedural tree/rock scenery, lighting and shadows, off-road slowdown and obstacle collision, four checkpoints per lap, three-lap race, speedometer, timer, start/pause/resume/restart menus.

## Notes

This is a first playable web build. Rendering quality adapts to device pixel ratio; real-device performance and touch behavior still need validation on target phones. Three.js is loaded from jsDelivr, so the first launch requires an internet connection.
