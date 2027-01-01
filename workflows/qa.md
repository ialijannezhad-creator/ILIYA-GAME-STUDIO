# /qa — Quality Assurance

Use separate evidence levels. Do not confuse a static scan with a real runtime test.

## Level 1 — Static validation
Run `python tools/igs.py validate <project>` to inspect supported manifests and local references.

## Level 2 — Browser smoke and performance test
For a web build, copy `templates/igs.webqa.example.json` into the game project as `igs.webqa.json`, customize it, install Playwright, and run `tools/web_qa.mjs`.

Review console errors, uncaught exceptions, failed requests, required visible selectors, canvas dimensions, click checks, screenshots, browser frame-time/FPS samples, long tasks, and resource timing.

## Level 3 — Screenshot metrics
Install Pillow using `tools/requirements-visual.txt` and run `tools/visual_analyzer.py` on the captured screenshots. Review images manually; the analyzer reports pixel statistics only.

## Level 4 — Feature tests
Write project-specific tests for game rules, input, state transitions, save/load, collisions, progression, and failure/recovery. Generic browser smoke tests cannot infer game rules.

## Level 5 — Target-device QA
Test the real build on physical target hardware. Record device, OS, browser/runtime, build/commit, duration, frame time, memory, thermal behavior, controls, and reproducible defects.

## Rules
1. Identify build/version, platform, device, and input method.
2. Test launch, menu, start, pause, resume, restart, and exit.
3. Test gameplay and edge cases.
4. Test touch, keyboard, audio, settings, persistence, and scene transitions where supported.
5. Record reproducible defects using `agents/qa-tester.md`.
6. Verify fixes and note remaining risks.

Only report tests actually executed. Mark everything else Not verified.
\n\n## Scripted user journeys\n\nUse tools/qa_scenarios.mjs with igs.qa-scenarios.json for explicit Playwright user flows, state assertions, screenshots and step-level reports. These scripted checks complement broad browser smoke/performance checks and physical-device QA. See tools/QA_SCENARIOS.md.\n