# IGS Developer Tools

ILIYA GAME STUDIO provides a Python static inspector and a Playwright browser smoke-test runner.

## 1. Python project inspector

`tools/igs.py` uses only the Python standard library. Python 3.10+ is recommended.

```bash
python tools/igs.py doctor /path/to/game
python tools/igs.py validate /path/to/game
python tools/igs.py validate /path/to/game --json
python tools/igs.py report /path/to/game --output igs-report.md
python tools/igs.py serve /path/to/game --port 8000
python -m unittest discover -s tools -p "test_*.py" -v
```

It checks supported project markers, JSON manifests, local HTML references, relative JavaScript module references, a configured Godot main scene, and Python syntax. It does not execute gameplay or build native projects.

Exit codes: `0` no errors, `1` validation errors (or warnings in strict mode), `2` invalid arguments or project path.

## 2. Browser QA runner

`tools/web_qa.mjs` uses Playwright to smoke-test browser games, including Three.js and HTML/WebGL projects.

### Requirements
- Node.js 20 or newer.
- Playwright and the Chromium browser.

Install:

```bash
npm install --no-save playwright
npx playwright install chromium
```

On GitHub's Ubuntu runner, install system dependencies too:

```bash
npx playwright install --with-deps chromium
```

### Run
Copy `templates/igs.webqa.example.json` to `igs.webqa.json` in your game directory and customize it.

```bash
node /path/to/ILIYA-GAME-STUDIO/tools/web_qa.mjs --project . --config igs.webqa.json
```

To use an already running server:

```bash
node tools/web_qa.mjs --project . --config igs.webqa.json --url http://127.0.0.1:4173/
```

Reports and viewport screenshots are saved under `artifacts/igs-web-qa/`. Configuration includes entry path, expected title, canvas requirement, visible selectors, viewport definitions, settle/load timeouts, optional click checks, ignore patterns, and whether failed requests should fail the run.

The runner returns exit code `0` when no error-level findings exist, `1` when browser QA finds errors, and `2` for setup/configuration errors.

## 3. GitHub Actions

The IGS repository CI checks Python tools and Node.js browser-runner utilities. A game repository using the reusable workflow gets static validation by default. Add `igs.webqa.json` to opt into browser QA and screenshot/report artifacts.

Example workflow caller:

```yaml
name: IGS Validation
on:
  push:
  pull_request:

jobs:
  validate:
    uses: ialijannezhad-creator/ILIYA-GAME-STUDIO/.github/workflows/igs-reusable.yml@main
```

## Evidence and limitations

- Static validation is not runtime validation.
- Browser smoke tests are not a full game test suite.
- A canvas element can exist while the rendered game is broken.
- Desktop Chromium does not emulate a particular Android phone GPU, thermals, browser, or touch latency.
- Native Godot and Unity builds require engine-specific test adapters.
- Review screenshots before sharing them; they may show user data.
