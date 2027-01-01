# IGS AI Game Generation — Multi-file Production Route

The `.github/workflows/igs-ai-game-creator.yml` workflow invokes GitHub Copilot CLI with automatic model selection and the built-in Actions token.

## Project output
- Generates a maintainable browser project rooted at `artifacts/igs-ai-game/project/`, not a single monolithic HTML file.
- The entry point remains `index.html`; local ES modules may live under `js/` and styles under `css/`.
- If the repository contains approved assets in `assets/game-library/`, the workflow copies them into the generated project's `assets/` directory.
- The generator may integrate those local GLB/glTF files through the pinned Three.js 0.170.0 GLTFLoader. It must preserve existing PBR materials and only use animation clips actually present in the model.
- No original GLB model generation, automatic rigging, missing-clip synthesis or voice/audio production is implied.

## Quality pipeline
1. Generate the project with a scoped write permission limited to the isolated project directory.
2. Validate the HTML entry point, required game UI hooks, pinned Three.js runtime and forbidden APIs.
3. Run the GLB/glTF structural auditor on supplied local assets and preserve JSON/Markdown reports.
4. Run browser QA at Android-small (360x800) and desktop (1365x768).
5. Package the project and QA/asset-audit evidence as a workflow artifact.

Browser smoke tests establish runtime and layout evidence only. They do not certify artistic quality, model appearance, game balance, GPU timing or performance on a physical phone. Those remain explicit review gates.
