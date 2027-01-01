# IGS AI World Builder

ILIYA GAME STUDIO uses GitHub Copilot CLI as the AI design provider for this hosted workflow. Copilot Free includes limited monthly AI usage and uses automatic model selection; the exact underlying model can change. Premium model selection is not required.

The AI does not create raw 3D meshes or textures in this stage. It reads the creative brief and creates one structured world configuration. The existing deterministic IGS World Builder validates that proposal and creates the Three.js terrain, route, and instanced props.

## One-time setup

1. Enable GitHub Copilot Free on the account that owns this repository: https://github.com/features/copilot/plans
2. Create a fine-grained personal access token: https://github.com/settings/personal-access-tokens/new
3. Select the personal account as resource owner. Restrict repository access to this repository where available.
4. Add the account permission named Copilot Requests with Read access. Do not grant repository write, administration, or unrelated permissions.
5. In this repository, open Settings → Secrets and variables → Actions → New repository secret.
6. Use the exact secret name COPILOT_GITHUB_TOKEN and paste the token value. Never put the token in a source file, workflow input, issue, prompt, or chat.

The workflow runs in a personal repository, so it uses a user-owned fine-grained token with Copilot Requests permission. It does not use the retired GitHub Models inference API.

## Run from a phone or browser

1. Open the repository's Actions tab.
2. Select IGS AI World Builder.
3. Tap Run workflow.
4. Describe the world, choose a biome or let AI choose, choose a quality budget, and enter a seed.
5. Open the completed workflow run and download its igs-ai-world artifact.
6. Extract it. Open generated/preview.html through an HTTP server, not as a direct file URL.

No PC or local model runtime is required. The GitHub-hosted runner installs Copilot CLI and runs the generator.

## What it does

- Uses GitHub Copilot CLI with automatic model selection.
- Gives the AI a constrained environment-design task.
- Grants write access only to the single proposal path; shell execution is denied.
- Validates the proposal against the strict IGS world configuration schema.
- Overrides biome, quality, and seed when explicitly selected by the user.
- Applies geometry-count ceilings for mobile, balanced, and high profiles.
- Generates the actual Three.js world using IGS World Builder.
- Runs a real Three.js runtime smoke test and uploads the preview and reports.

## Quality budgets

| Profile | Terrain segments | Vegetation | Rocks |
|---|---:|---:|---:|
| mobile | 96 | 600 | 250 |
| balanced | 144 | 1,400 | 700 |
| high | 192 | 2,500 | 1,200 |

The generator reduces values that exceed the selected profile and records every adjustment in ai-world-report.json.

## Important limits

- Copilot Free has a limited monthly allowance; each run consumes Copilot usage. If the allowance is exhausted, the run may need to wait for the quota reset.
- The workflow uses automatic model selection. It does not guarantee Claude, GPT, Gemini, or another specific underlying model.
- AI designs parameters and layout intent. Geometry is generated procedurally by the existing Three.js tool.
- It does not generate AI-authored GLB models, PBR textures, animations, audio, navmeshes, or collision meshes.
- It does not push generated content to the main branch. Results are uploaded as a temporary workflow artifact.
- Preview and CI smoke tests do not replace visual inspection or performance testing on the target phone.
- The brief is sent to GitHub Copilot for processing. Do not include credentials or private information in it.

## Offline validation

The AI step requires an authenticated Copilot CLI, but proposal validation and geometry generation can be tested without an AI request:

    python -m unittest tools.test_ai_world -v
    python tools/ai_world.py finalize --proposal tools/fixtures/world-builder/ai-proposal.example.json --output-dir artifacts/igs-ai-world-local
