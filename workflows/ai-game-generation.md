# /ai-game-generation — From Brief to Playable Browser Game

## Goal

Generate a playable Three.js game project from a natural-language brief and deliver a tested ZIP artifact without modifying the main branch.

## Procedure

1. Confirm that the brief describes a safe, non-graphic game concept and select a supported genre and graphics budget.
2. Build the constrained Copilot prompt with tools/ai_game.py.
3. Run Copilot CLI with permission to write only the single expected index.html output path; deny shell access.
4. Validate HTML structure, required DOM hooks, the pinned Three.js import, WebGLRenderer, actual 3D geometry, a game loop, and restricted APIs.
5. Create the project's README, game-spec.json, and igs.webqa.json.
6. Run tools/web_qa.mjs at mobile and desktop viewports.
7. Package project files and real QA evidence only when no error-level browser findings exist.
8. Upload the package, screenshots, reports, and generation prompt as a workflow artifact. Do not push generated game content to main.
9. Review screenshots and play the game on the intended physical device before calling it release-ready.

## Definition of done

The workflow produces a valid playable HTML project, required game controls and 3D runtime elements are present, browser QA has zero error-level findings, and a ZIP with manifest and hashes is uploaded. Visual quality, game balance, device performance, and native packaging remain separate validation tasks.
