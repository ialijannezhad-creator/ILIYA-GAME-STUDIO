# ILIYA GAME STUDIO Runtime (1.30.0)

## What is included
- 49 deterministic specialist role profiles in `studio/agents.registry.json`.
- 75 concise skill/workflow recipes in `studio/skills.catalog.json`.
- Four engine adapter contracts in `studio/engine-adapters.json`.
- A Python CLI for role routing, a local task board, and static multi-engine QA.

These profiles are logical roles, not independent AI models. The router produces a transparent plan; a connected assistant/runtime must execute the work. The skill catalog provides reusable workflow definitions, not 75 autonomous executors.

## Commands
```bash
python tools/studio_runtime.py route "Build a Godot GDScript player controller" --engine godot --explain
python tools/studio_runtime.py task add "Fix pause menu" --description "UI pause menu bug" --priority high --project /path/to/game
python tools/studio_runtime.py task list --project /path/to/game
python tools/studio_runtime.py task update IGS-0001 --status done --project /path/to/game
python tools/studio_runtime.py qa --project /path/to/game --engine web --output artifacts/qa/report.json
```

Task state is stored in the target project's `.igs/tasks.json`; it is local project data and should be committed if the team wants shared task state.

## Engine support and evidence
- **Web / Three.js:** local HTML references and JavaScript syntax checks; Playwright interaction tests remain a separate optional layer.
- **Godot:** delegates to the existing structural engine audit. Headless engine builds/tests are reported as limitations unless separately run.
- **Unity:** delegates to the existing structural engine audit. Unity batchmode/build tests are not implied by static validation.
- **Unreal:** validates `.uproject` JSON and basic Source/Content structure. Unreal Editor/AutomationTool tests require an installed compatible engine.

The QA report separates passed/failed checks from limitations. A static audit cannot prove gameplay correctness, visual quality, sound, frame rate, or device compatibility.

## Tests
```bash
python -m unittest tests.test_studio_runtime -v
python -m unittest discover -s tests -p "test_*.py" -v
```
