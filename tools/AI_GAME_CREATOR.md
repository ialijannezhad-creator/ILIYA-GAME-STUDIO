# IGS AI Game Creator

ILIYA GAME STUDIO v1.18.0 adds a manually triggered GitHub Actions pipeline that asks GitHub Copilot CLI to author a playable Three.js browser game from a natural-language brief.

## What it creates

- A complete browser game with an HTML entry point and maintainable local JavaScript/CSS modules.
- A real Three.js WebGL scene, camera, lights, a render/game loop, and procedural multi-mesh 3D objects.
- Game rules, player controls, objectives, collision or interaction, score/progress, and a completion state.
- Keyboard input and touch-friendly controls, plus start, pause, and restart UI.
- A responsive project README, game specification, and browser QA configuration.
- Playwright browser smoke evidence and a ZIP package with SHA-256 file hashes.

## Provider and authentication

The AI provider is GitHub Copilot CLI with automatic model selection. The model used can vary according to the account entitlement and Copilot service availability; the workflow does not guarantee a specific GPT, Claude, or Gemini model.

The workflow uses the short-lived GitHub Actions GITHUB_TOKEN and declares contents: read plus copilot-requests: write. No personal token or repository secret is required. In a personally-owned repository, GitHub bills Copilot CLI usage to the repository owner's Copilot seat. The run consumes the plan's available AI allowance.

## Run from a phone

1. Open the repository Actions tab.
2. Select IGS AI Game Creator.
3. Tap Run workflow.
4. Enter the game description, select a genre and graphics budget, then run the workflow.
5. Download the generated igs-ai-game artifact from the completed run.
6. Extract it and open project/index.html in a modern browser with internet access. Serving the folder over HTTP is recommended.

## Security and validation

Copilot is permitted to write only artifacts/igs-ai-game/project/index.html. Shell tools are denied. The brief is treated as untrusted creative data. The generated project is rejected if it misses the required game UI contract, pinned Three.js import, actual WebGL renderer, 3D Mesh/Geometry creation, or a game loop. Dynamic code evaluation, custom network requests, and external script tags are rejected.

Playwright then checks the generated page at a mobile-sized and desktop viewport. The packaging step refuses to produce a release ZIP if browser QA reports error-level findings. The uploaded workflow artifact is retained for seven days.

## Honest boundaries

This produces a playable browser-game source project, not a finished commercial game. Its models are authored as procedural Three.js geometry in code. It does not create separate AI-authored GLB files, photoreal PBR texture packs, professional skeletal character rigs, generated voice/music, or native Android/Windows builds. The generated source and browser test still require visual review and testing on the target physical device.

The current generator targets Three.js/browser games only. Godot and Unity game-code generation adapters are not part of this stage.
