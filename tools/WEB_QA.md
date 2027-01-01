# IGS Browser QA

The browser QA runner opens a web game in Chromium through Playwright. It captures screenshots at configured viewport sizes and records browser console errors, uncaught exceptions, HTTP failures, missing required UI selectors, and optional canvas/action checks.

This is a **browser smoke test**, not a full game test suite. It does not prove correct gameplay, visual quality, frame rate on a physical phone, memory use, or thermal stability.

## Requirements

- Node.js 20 or newer.
- Playwright and its Chromium browser.
- A built web-game folder containing the configured entry file.

Install Playwright in the project or tool environment:

```bash
npm install --no-save playwright
npx playwright install chromium
```

On Linux CI runners, use `npx playwright install --with-deps chromium`.

## Configure

Copy `templates/igs.webqa.example.json` to `igs.webqa.json` in the game project and edit the selectors to match the actual game.

```bash
node /path/to/ILIYA-GAME-STUDIO/tools/web_qa.mjs --project . --config igs.webqa.json
```

The runner starts a local static server bound to `127.0.0.1`, serves the selected project folder, visits the configured entry, and saves screenshots plus `report.json` and `report.md` under `artifacts/igs-web-qa/`.

To test an already-running or deployed URL:

```bash
node tools/web_qa.mjs --project . --config igs.webqa.json --url http://127.0.0.1:4173/
```

The URL must point to the directory root that contains the configured relative entry path.

## Configuration fields

- `entry`: relative entry HTML file, default `index.html`.
- `expectedTitleContains`: optional expected substring in the document title.
- `requireCanvas`: require a visible-size canvas element and non-zero backing dimensions.
- `requiredSelectors`: CSS selectors that must be visible at every viewport.
- `viewports`: named width/height pairs; optional `deviceScaleFactor`, `isMobile`, and `hasTouch`.
- `settleMs`: wait after DOM content loads, allowing startup code to run.
- `pageLoadTimeoutMs`: page navigation and default locator timeout.
- `actions`: optional click smoke tests with a selector and optional `expectVisible` selector.
- `ignoredConsolePatterns` / `ignoredRequestPatterns`: regular-expression strings for known benign messages.
- `failOnRequestFailure`: make failed network requests errors instead of warnings.
- `capturePerformance`: sample requestAnimationFrame timing and browser performance entries; enabled by default.
- `performanceSampleMs`: duration of each frame-time sample, from 500 to 30000 ms.
- `performanceWarningFps`: add a warning below this browser-observed FPS threshold; this is not a physical-device pass/fail target.

Use CSS selectors that are stable and specific. A button click is not proof that the full game feature works; the optional expected selector only checks a visible UI response.

## Browser performance sample

When enabled, the report includes average observed FPS, mean/p95/maximum frame interval, counts of frames over 50 ms and 100 ms, long-task count/duration where supported, resource count/transfer bytes, and basic Navigation Timing. The sample runs in each emulated viewport after startup settling.

These figures describe the current browser session only. Headless Chromium, desktop hardware, and mobile viewport emulation do not reproduce a specific Android phone's GPU, power management, browser build, thermal state, or input latency. Resource transfer byte counts may be zero for cached or cross-origin resources.

## Exit codes

- `0`: no error-level findings.
- `1`: one or more browser QA errors.
- `2`: configuration, setup, or tool error.

## Reports

- PNG screenshots: one per configured viewport.
- `report.json`: machine-readable findings for later analysis.
- `report.md`: human-readable summary.

Screenshots can contain user data if the game displays it. Review them before sharing or uploading as CI artifacts.

## Current limitations

- This adapter targets browser games, including Three.js and HTML/WebGL builds.
- It does not emulate a Galaxy A12 GPU or reproduce Android browser performance.
- It does not understand game rules without project-specific selectors and action checks.
- Remote resources may fail due to network or CORS policy; add narrow ignore patterns only for known benign cases.
- Godot and Unity native projects require engine-specific test adapters.
