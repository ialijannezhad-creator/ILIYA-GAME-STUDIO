# IGS Scenario QA Runner (v1.21.0)

Copy templates/igs.qa-scenarios.example.json into a game as igs.qa-scenarios.json and replace selectors with stable project selectors.

Run:
```bash
npm install --no-save playwright
npx playwright install chromium
node tools/qa_scenarios.mjs --project /path/to/game --config igs.qa-scenarios.json --output artifacts/qa-scenarios
```
Use --url http://127.0.0.1:4173/ to test an already-running server.

Supported actions: click(selector), fill(selector,value), press(selector,key), wait(ms up to 30000), assertVisible(selector), assertText(selector,text substring), assertUrlIncludes(value), screenshot(optional name). Failed steps are recorded and later steps continue. Console errors and uncaught page errors fail the scenario. Reports: report.json, report.md and PNG screenshots.

Use separate mobile/touch and desktop/keyboard journeys for launch, menu, pause/resume, restart, settings and scene transitions. The runner executes only this fixed action vocabulary, not arbitrary JS. It does not infer game rules, generate tests with AI, repair code, validate native Godot/Unity gameplay, or prove visual/audio quality or real-device performance. Assertions depend on the test hooks and expected states authored by the project. Complement it with tools/web_qa.mjs and physical-device QA.

Run node --test tools/test_qa_scenarios.mjs and the checked-in fixture to verify the runner.
