# /browser-qa — Browser Game Smoke Test

1. Confirm the project is a browser build and identify its built output directory.
2. Inspect the entry HTML and real UI selectors.
3. Copy `templates/igs.webqa.example.json` into the game project as `igs.webqa.json`.
4. Set the entry path, viewport sizes, canvas requirement, and required visible selectors.
5. Add click actions only when their expected visible response can be observed reliably.
6. Install Node.js 20+, Playwright, and Chromium.
7. Run `tools/web_qa.mjs` against the built output.
8. Review all screenshots and both reports.
9. Fix confirmed errors and rerun the same configuration.
10. Record physical-device checks separately.

The tool is intended for smoke testing. It cannot infer gameplay rules or benchmark the target phone's GPU, memory, or thermal behavior.
