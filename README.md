# ILIYA GAME STUDIO

**Framework version: 1.4.0**

A free, multi-engine game-development framework for AI-assisted production. It organizes work like a small professional studio: concept, design, engineering, art, audio, performance, automation, and QA.

**Supported engines:** Three.js (browser), Godot, and Unity.  
**Workflow:** plan → build → inspect → test → improve.  
**Designed for:** AI chat workflows, GitHub-based projects, and mobile-first development.

> This repository contains reusable instructions, role definitions, checklists, templates, and developer tools. It is not a game engine or hosted build service. Slash-style workflow names are conventions you can type to an AI assistant; they are not executable commands unless your environment implements them.

## Quick start

1. Open `prompts/BOOTSTRAP.md`.
2. Copy its contents into your AI assistant.
3. Tell the assistant which project/repository to work on and which engine to use.
4. Use `/start` for a new game or `/audit` before major changes.
5. Inspect the existing project before editing and report only tests actually run.

## Developer tools

The `tools/igs.py` CLI performs static checks with Python's standard library:

```bash
python tools/igs.py doctor /path/to/game
python tools/igs.py validate /path/to/game
python tools/igs.py report /path/to/game --output igs-report.md
python -m unittest discover -s tools -p "test_*.py" -v
```

### Browser QA for web games

The Playwright-based `tools/web_qa.mjs` runner opens HTML/Three.js builds at configured viewport sizes, checks browser console errors and uncaught exceptions, detects HTTP/network failures, checks required selectors and optional canvas dimensions/actions, and creates screenshots plus JSON/Markdown reports.

Install Node.js 20+, Playwright, and Chromium:

```bash
npm install --no-save playwright
npx playwright install chromium
```

Copy `templates/igs.webqa.example.json` into the game project as `igs.webqa.json`, customize its entry and selectors, then run:

```bash
node /path/to/ILIYA-GAME-STUDIO/tools/web_qa.mjs --project . --config igs.webqa.json
```

The report is written to `artifacts/igs-web-qa/`. See [tools/WEB_QA.md](tools/WEB_QA.md) for configuration and limitations.

This is a browser smoke test, not proof of correct gameplay, visual quality, or real Android performance. Godot and Unity native builds need separate engine-specific adapters.

## GitHub Actions

This repository runs Python and Node.js utility tests on pushes and pull requests. CI also launches a small HTML test fixture in Chromium to verify the browser runner end-to-end and uploads its screenshots/reports as an artifact.

Game repositories can call the reusable validation workflow:

```yaml
name: IGS Validation
on:
  push:
  pull_request:

jobs:
  validate:
    uses: ialijannezhad-creator/ILIYA-GAME-STUDIO/.github/workflows/igs-reusable.yml@main
```

The reusable workflow always runs static validation. It also runs browser QA when the game repository contains `igs.webqa.json`, then uploads screenshots and reports as a workflow artifact.

## Production toolkit

- `prompts/` — project audit, feature implementation, graphics, mobile performance, release review.
- `agents/` — specialist studio roles, including QA and automation.
- `workflows/` — start, prototype, build, graphics, physics, optimize, assets, automation, QA, release.
- `engines/` — Three.js, Godot, and Unity guidance.
- `standards/` — coding, mobile performance, and asset pipeline.
- `templates/` — game brief, feature spec, milestone plan, QA/release checklists, and browser QA config.
- `tools/` — local CLI, browser QA runner, fixture, documentation, and unit tests.
- `.github/` — issue/PR templates and CI workflows.

## Engine selection

Choose one engine per game: **Three.js** for browser/WebGL games, **Godot** for a dedicated game-engine workflow and native exports, or **Unity** for projects needing its ecosystem. "Multi" means the studio supports all three; it does not mean one game should mix them.

## Working rules

- Inspect before editing and preserve working features.
- Prefer complete, playable systems over decorative mockups.
- Separate static checks, unit tests, browser smoke tests, feature tests, visual inspection, and device performance measurements.
- Never claim a build, test, benchmark, or visual inspection happened unless it did.
- Optimize for actual target hardware.
- Use original or properly licensed assets and audio.

## License
MIT. See [LICENSE](LICENSE).
