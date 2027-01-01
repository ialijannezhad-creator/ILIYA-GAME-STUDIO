# ILIYA GAME STUDIO

A free, multi-engine game-development framework for AI-assisted production. It organizes work like a small professional studio: concept, design, engineering, art, audio, performance, automation, and QA.

**Supported engines:** Three.js (browser), Godot, and Unity.  
**Workflow:** plan → build → inspect → test → improve.  
**Designed for:** AI chat workflows, GitHub-based projects, and mobile-first development.

> This repository contains reusable instructions, role definitions, checklists, templates, and a small developer CLI. It is not a game engine or hosted build service. Slash-style workflow names are conventions you can type to an AI assistant; they are not executable commands unless your environment implements them.

## Quick start

1. Open `prompts/BOOTSTRAP.md`.
2. Copy its contents into your AI assistant.
3. Tell the assistant which project/repository to work on and which engine to use.
4. Use `/start` for a new game or `/audit` before making major changes to an existing project.
5. Ask the assistant to inspect existing files, make small coherent changes, and report exactly what it tested.

## Developer tools

The `tools/igs.py` CLI provides static project checks using Python's standard library. No pip packages are required.

```bash
python tools/igs.py doctor /path/to/game
python tools/igs.py validate /path/to/game
python tools/igs.py validate /path/to/game --json
python tools/igs.py report /path/to/game --output igs-report.md
python tools/igs.py serve /path/to/game --port 8000
python -m unittest discover -s tools -p "test_*.py" -v
```

It can inspect local HTML references, relative JavaScript imports, JSON manifests, a configured Godot main scene, and Python syntax. It does **not** run the game, build Unity/Godot exports, inspect visual quality, or measure FPS. Read [tools/README.md](tools/README.md) for details.

## GitHub Actions

This repository includes CI to test the IGS tools themselves. Game repositories can call the reusable workflow.

Create `.github/workflows/igs.yml` in the game repository:

```yaml
name: IGS Validation
on:
  push:
  pull_request:

jobs:
  validate:
    uses: ialijannezhad-creator/ILIYA-GAME-STUDIO/.github/workflows/igs-reusable.yml@main
```

The reusable workflow checks out the game repository, downloads the IGS validator, and runs a strict static scan. It does not claim a runtime or visual test.

## Production toolkit

### Copy-paste prompts
- `prompts/PROJECT_AUDIT.md` — inspect an existing game before editing.
- `prompts/FEATURE_IMPLEMENTATION.md` — implement a complete feature in an existing project.
- `prompts/GRAPHICS_REVIEW.md` — review and improve the rendered scene.
- `prompts/MOBILE_PERFORMANCE.md` — investigate mobile performance with evidence.
- `prompts/RELEASE_CHECK.md` — review release readiness.

### Standards and workflows
- `standards/` — coding, mobile performance, and asset-pipeline rules.
- `workflows/` — start, prototype, build, graphics, physics, optimize, QA, assets, release, and automation.
- `agents/` — specialist role cards for the studio team.

### GitHub collaboration
Issue templates for bug reports and feature requests are in `.github/ISSUE_TEMPLATE/`. Pull requests use `.github/PULL_REQUEST_TEMPLATE.md`.

## Repository map
- `STUDIO.md` — principles, quality bar, and delivery contract.
- `project.yaml` — default configuration and supported workflows.
- `prompts/` — copy-paste instructions for AI assistants.
- `agents/` — specialist role cards.
- `workflows/` — repeatable production workflows.
- `engines/` — Three.js, Godot, and Unity guidance.
- `standards/` — engineering, mobile performance, and asset rules.
- `templates/` — briefs, feature specifications, milestones, QA, and release checklists.
- `tools/` — local developer CLI and unit tests.
- `.github/` — issue templates, pull-request template, and CI workflows.

## Engine selection
- **Three.js** — standalone HTML/WebGL games and browser distribution.
- **Godot** — dedicated game-engine workflow and native exports.
- **Unity** — projects needing its ecosystem, tooling, or platform pipeline.

Choose one engine per project. "Multi" means the studio supports all three, not that one game should mix them.

## Working rules
- Inspect the existing project before changing it.
- Preserve working features unless explicitly asked otherwise.
- Prefer complete, playable systems over decorative mockups.
- Distinguish implemented, partial, and planned features.
- Never claim a build, test, benchmark, or visual inspection happened unless it did.
- Optimize for target hardware, not only a powerful development machine.
- Use original or properly licensed assets and audio.

## License
MIT. See [LICENSE](LICENSE).
