# Godot Native Build & QA Integration

The tools/godot_ci.py runner invokes the installed Godot editor in headless mode. It uses only Python's standard library and does not bundle or download Godot.

## Requirements

- Godot 4.x editor executable on PATH, or pass --godot-bin /path/to/godot.
- Python 3.10+.
- A project directory containing project.godot.

The CI fixture is configured for Godot 4.8 and uses GDScript, not C#/.NET.

## Run the pipeline

    python tools/godot_ci.py --project ./MyGodotGame

By default, the runner reads igs.godot.json from the project folder when present. Otherwise it uses safe defaults. A JSON evidence report is written with:

    python tools/godot_ci.py --project ./MyGodotGame --godot-bin godot --output artifacts/godot-ci/report.json

## Pipeline stages

1. Read and validate the Godot executable version.
2. Run the editor's headless --import pass when enabled.
3. Parse-check each project .gd script with --check-only --script (or only the explicit scripts list).
4. Run an optional project-owned test_script, expected to be a Godot SceneTree script that exits non-zero on failure.
5. Start the configured main scene (or smoke_scene) headlessly and stop after quit_after_frames iterations.
6. Optionally export through a named preset when export templates and a matching preset are installed.

The runner records each command, its exit status, output, and duration. On POSIX systems, if a setup action exposes Godot through a shell wrapper without an executable-format header, the runner retries that command through Bash and records the fallback launcher. It fails a stage on a non-zero process exit or a Godot ERROR: / SCRIPT ERROR: line (configurable). It stops subsequent stages after the first failure, preventing misleading downstream success.

## Configuration

Copy templates/igs.godot.example.json to the game project's igs.godot.json and customize it.

- minimum_version: minimum Godot version, e.g. 4.2.
- import: run resource import before checks.
- check_scripts: parse-check project GDScript files.
- scripts: optional array of exact res:// GDScript paths; null discovers .gd files outside generated/cache folders.
- test_script: optional res:// script path. Keep assertions in the game project's test runner; call quit(1) on failure and quit(0) when complete.
- run_main_scene: run a headless smoke launch after tests.
- smoke_scene: optional res:// scene override.
- quit_after_frames: stop the smoke launch after this many engine iterations.
- fail_on_error_output: treat Godot ERROR: and SCRIPT ERROR: output as a failed stage even if the process exits zero.
- export: optional object with enabled, kind (debug or release), preset, and output. The output's parent directory is created. The preset must exist in export_presets.cfg, and matching export templates must be installed.

Paths supplied for scripts and scenes must be project-contained res:// paths. Shell expansion is not used; each Godot argument is passed as a separate process argument.

## Example GitHub Actions

See .github/workflows/godot-native-validation.yml. It installs Godot 4.8 on a Linux runner, runs the native fixture, and uploads the machine-readable report. The setup action is third-party; pin or review the action version according to your repository's supply-chain policy.

## Limits and evidence

- Headless import, script parsing, a test script, and a scene smoke launch are engine-native checks, not full interactive gameplay QA.
- A smoke launch does not inspect rendering quality, touch controls, audio perception, or gameplay balance.
- This runner does not install export templates. Optional export succeeds only when the selected preset and matching templates are already available.
- The fixture proves the pipeline executes in CI, not that an unrelated game project is correct.
- Godot .NET/C# projects need the matching .NET-enabled editor and .NET SDK; this GDScript-focused pipeline does not run a C# solution build.
- The runner does not benchmark a phone or emulate a GPU/thermal profile.

Always review the JSON report and validate the exported/game build on the actual target platform.
