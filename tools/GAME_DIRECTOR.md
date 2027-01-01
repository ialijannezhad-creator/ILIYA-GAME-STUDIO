# IGS AI Game Director (v1.22.0)

The local director scans a project tree (excluding common generated/dependency folders), detects likely engine markers and selected project artifacts, and produces a prioritized proposal with specialist role assignments and acceptance criteria.

## Run

```bash
node tools/game_director.mjs --project /path/to/game --goal "Improve the mobile racing gameplay"
```

Optional: `--output reports/director` (must remain inside the project). Outputs are `director-plan.json` and `director-plan.md`.

## What it does
- Detects common Three.js/Web, Godot and Unity project markers.
- Notes missing project documentation, recognizable entry points and QA configuration.
- Suggests mobile performance, asset audit, rendering review and regression tasks when supported by scanned evidence.
- Assigns each task a priority, specialist role, rationale and observable acceptance criterion.
- Includes preservation and evidence guardrails.

## AI connection
The CLI is deterministic and offline; it does not invoke Claude, ChatGPT, another LLM, or an external API. To use an AI assistant as the reasoning/coordination layer, provide its context with `prompts/AI_GAME_DIRECTOR.md` and the generated plan. This keeps the model integration explicit and avoids pretending a local rule-based scan is an AI model.

## Safety and limitations
The scanner reads file names and package.json metadata only. It does not execute project code, install dependencies, edit source files, infer gameplay correctness, or guarantee that every detected file is relevant. Engine detection is heuristic. Review all proposed tasks before implementation. Output paths are restricted to the project directory.

## Tests

```bash
node --test tools/test_game_director.mjs
node tools/game_director.mjs --project tools/fixtures/game-director/threejs --goal "Validate mobile game readiness"
```
