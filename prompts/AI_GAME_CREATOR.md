# IGS AI Game Creator — Game Brief Contract

Use the IGS AI Game Creator workflow to turn a creative brief into a playable Three.js browser game.

Describe the player's role, the core action, the objective, the environment, and the intended mood. The generator can select among racing, exploration, puzzle, platformer, or obstacle-course genres, with a mobile, balanced, or high geometry budget.

The generated result must include:
- A real Three.js WebGL scene and a continuous game loop.
- Procedural multi-part 3D meshes and a designed environment.
- Actual gameplay rules, responsive input, interaction/collision, progress, and completion.
- Keyboard and touch controls.
- Start, pause, restart, and status UI.
- Responsive mobile and desktop layout.

The pipeline validates the HTML, required UI hooks, pinned Three.js version, 3D meshes, and browser runtime. It does not currently create separate AI-authored GLB models, professional skeletal rigs, PBR texture packs, generated audio, or native engine builds.
