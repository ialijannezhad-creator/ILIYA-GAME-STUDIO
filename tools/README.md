# IGS Developer Tools

ILIYA GAME STUDIO provides a Python static inspector, a Playwright browser QA runner, and a screenshot pixel-metrics analyzer.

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

## 2. Browser QA and performance runner

`tools/web_qa.mjs` uses Playwright to smoke-test browser games, including Three.js and HTML/WebGL projects.

Requirements: Node.js 20+, Playwright, and Chromium.

```bash
npm install --no-save playwright
npx playwright install chromium
node /path/to/ILIYA-GAME-STUDIO/tools/web_qa.mjs --project . --config igs.webqa.json
```

Copy `templates/igs.webqa.example.json` into the game project as `igs.webqa.json` and customize its entry/selectors.

The runner reports browser console errors, uncaught exceptions, HTTP failures, required selectors, canvas dimensions, configured click smoke tests, and screenshots. Performance sampling is configured with:

```json
{
  "capturePerformance": true,
  "performanceSampleMs": 2500,
  "performanceWarningFps": 30
}
```

It records average browser-observed FPS, mean/p95/max frame interval, long-frame counts, long tasks if supported, resource transfer estimates, and navigation timing. The numbers describe the tested browser session only.

## 3. Screenshot pixel analyzer

Install the optional dependency:

```bash
python -m pip install -r tools/requirements-visual.txt
```

Analyze a folder of screenshots:

```bash
python tools/visual_analyzer.py --input artifacts/igs-web-qa --output artifacts/igs-visual/visual-report.json
```

The tool reports dimensions, file size, brightness, grayscale contrast, near-black/near-white ratios, average saturation, edge ratio, and coarse color entropy. Its warnings are heuristics, not AI scene understanding or artistic ratings.

See [VISUAL_ANALYSIS.md](VISUAL_ANALYSIS.md) for interpretation and limitations.

## 4. GitHub Actions

The IGS repository CI checks Python tools, JavaScript syntax, Node utility tests, and a real Chromium fixture. It runs screenshot analysis and uploads the test evidence. A game repository using the reusable workflow gets static validation by default; add `igs.webqa.json` to opt into browser QA and screenshot analysis.

## Evidence and limitations

- Static validation is not runtime validation.
- Browser smoke tests are not a full game test suite.
- A canvas can exist while the rendered game is broken.
- Desktop Chromium does not emulate a particular Android phone GPU, browser, thermal state, or touch latency.
- Screenshot pixel metrics cannot determine if shadows are correct, materials are realistic, or a composition is attractive.
- Native Godot and Unity builds require engine-specific test adapters.
- Review screenshots before sharing them; they may show user data.
