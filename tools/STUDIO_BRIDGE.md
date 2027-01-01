# Chat-to-Studio Bridge (v1.23.0)

## Purpose
A structured hand-off protocol between a human/AI assistant and ILIYA GAME STUDIO. It converts a game brief into a validated intake, engine-specific workflow route, specialist task graph, acceptance criteria, warnings and approval gates.

## Run
```bash
node tools/studio_bridge.mjs --project /path/to/game --goal "Build a polished mobile 3D racing game" --engine web-threejs --platform android-mobile --genre racing --perspective third-person --feature "garage and upgrades" --constraint "keep stable mobile frame time"
```
Repeat `--feature` and `--constraint` as needed. Outputs are `studio-bridge-plan.json` and `studio-bridge-plan.md` under `artifacts/igs-studio-bridge/` by default. Output must remain inside the selected project.

## Engine routing
- `web-threejs`: browser/mobile web build, rendering, character animation, runtime optimization, browser and scenario QA.
- `godot`: native-engine audit and Godot CI; actual build requires a matching Godot executable and export templates.
- `unity`: native-engine audit and Unity CI; actual build requires a licensed Unity Editor and configured license secret.

## How the bridge works
1. The assistant gathers a brief and selects/ confirms an engine and platform.
2. This CLI validates the brief and emits JSON/Markdown plans.
3. The assistant uses the route and task graph to make reviewed, incremental repository changes.
4. Explicitly authorized GitHub Actions or configured local runners perform tests/builds.
5. Actual logs, artifacts and device measurements are attached as evidence; failures feed the next fix cycle.

## Important boundary
This is an assistant-operated planning and hand-off protocol, not a live ChatGPT socket, hosted agent, LLM, remote engine controller or automatic source editor. It does not connect this repository to the model in the current chat, call any AI API, dispatch workflows, run user project code or claim builds succeeded. The current assistant may separately operate repository tools when available. Secrets, destructive edits, dependency changes and releases require explicit human approval.

## Tests
```bash
node --check tools/studio_bridge.mjs
node --test tools/test_studio_bridge.mjs
node tools/studio_bridge.mjs --project tools/fixtures/studio-bridge/threejs --goal "Build a mobile 3D racing vertical slice" --engine web-threejs --platform android-mobile --feature "touch controls"
```
