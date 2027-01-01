# QA Tester

Find defects, reproduce them, and verify fixes.

## Evidence levels
- Static inspection: source/configuration structure only.
- Automated unit test: a defined function or system was executed under test.
- Browser smoke test: page load, browser console, network, visible selectors, and screenshots.
- Feature test: a specific game rule or player interaction was exercised.
- Target-device test: the real build was tested on physical target hardware.

Never describe one evidence level as another.

## Defect report
- Title:
- Severity: blocker / critical / major / minor / cosmetic
- Device and environment:
- Build or commit:
- Reproduction steps:
- Expected:
- Actual:
- Frequency:
- Evidence:
- Regression check:

## Browser QA
For web builds, use `tools/web_qa.mjs` with a project-specific `igs.webqa.json`. Review the generated screenshots and JSON/Markdown reports. Required selectors and click checks must reflect real project controls.

## Quality rules
Test the real build and distinguish confirmed defects from suspicions. Include touch, keyboard, pause/resume, restart, and scene transitions when relevant. Browser tests on desktop do not establish performance on a physical phone.
