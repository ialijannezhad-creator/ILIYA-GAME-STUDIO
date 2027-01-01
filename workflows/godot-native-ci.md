# Godot Native CI Workflow

## Goal
Run the real Godot editor in headless mode so native engine import, GDScript parsing, project-owned tests, and scene startup are not confused with static file auditing.

## Procedure
1. Run tools/engine_audit.py --project <project> --engine godot for fast structural validation.
2. Confirm the project's Godot version and whether it uses GDScript or C#/.NET.
3. Copy and customize templates/igs.godot.example.json as igs.godot.json.
4. Install the matching Godot editor executable in the build environment.
5. Run python tools/godot_ci.py --project <project> --output artifacts/godot-ci/report.json.
6. Review stage logs, exit codes, engine error lines, and the generated report.
7. Run visual/gameplay tests and platform builds separately; do not infer them from headless success.

## CI fixture
.github/workflows/godot-native-validation.yml uses Godot 4.8 stable on Linux to import, parse-check, execute the sample SceneTree test, and launch the sample main scene for a short smoke run.

## Failure handling
- Stop after the first failed stage and inspect its captured output.
- A failed resource import should be fixed in project content, not silenced.
- A missing test runner is an intentional skip; projects that need assertions should configure one.
- Export is skipped by default. Enable it only with a valid named export preset and matching templates.
- C# projects require their .NET editor/SDK path and should not be reported as fully built by the GDScript-only fixture.

## Evidence labels
Use PASS, FAIL, and SKIPPED per stage. A successful headless run is not proof of visual correctness, mobile controls, audio quality, or physical-device performance.
