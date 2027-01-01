# IGS Developer Tools

The `igs.py` command-line utility performs lightweight, static project checks. It uses only the Python standard library; no pip packages are required.

## Requirements
- Python 3.10 or newer.
- Optional tools such as Node.js, Git, Godot, or Unity are detected by `doctor` when available on PATH.

## Commands

Run these from the root of this repository, replacing the project path with your game folder.

```bash
python tools/igs.py doctor /path/to/game
python tools/igs.py validate /path/to/game
python tools/igs.py validate /path/to/game --json
python tools/igs.py report /path/to/game --output igs-report.md
python tools/igs.py serve /path/to/game --port 8000
```

### doctor
Shows engine markers and whether common development tools are available on PATH. It does not build or launch the project.

### validate
Checks project structure, JSON manifests, local HTML asset references, relative JavaScript module references, the configured Godot main scene, and Python syntax. It does not execute gameplay code.

Exit codes:
- `0` — no errors found.
- `1` — validation errors found, or warnings found when `--strict` is used.
- `2` — invalid command arguments or project path.

### report
Creates a Markdown version of the static validation report. A generated report is evidence of the scan only, not proof that the game works.

### serve
Starts a local preview server bound to `127.0.0.1` only. This is intentionally not exposed to the local network. Stop it with Ctrl+C.

## Run the test suite

```bash
python -m unittest discover -s tools -p "test_*.py" -v
```

## Current limitations
- Checks are static and heuristic; dynamic asset paths and runtime loading may not be detected.
- Bare package imports such as `three` are intentionally not treated as local files.
- Unity and Godot builds are not executed by this utility.
- Visual quality, controls, frame rate, memory, and thermal behavior still require runtime testing on target devices.
