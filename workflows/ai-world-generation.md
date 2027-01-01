# /ai-world-generation — Copilot-assisted World Builder

1. User submits a creative world brief through the manually triggered GitHub Actions workflow.
2. IGS builds a constrained prompt with the exact configuration schema, biome, quality, seed, and output path.
3. GitHub Copilot CLI runs with automatic model selection.
4. Its only permitted write is the JSON proposal file. Shell execution is denied.
5. IGS validates the proposal, overrides explicit user selections, and enforces the selected geometry budget.
6. The deterministic World Builder creates the Three.js scene module, descriptor, preview, and reports.
7. A Node.js smoke test imports and instantiates the generated scene with pinned Three.js.
8. The workflow uploads the preview and evidence as an artifact. It never commits AI output to main.

Do not expose the Copilot token or put it in workflow inputs. Do not claim a specific model when Copilot selected automatically. Do not claim AI mesh or texture generation.
