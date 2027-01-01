# Unity Native CI Workflow

## Goal
Move Unity verification beyond file-structure checks by using the licensed Editor to import assets, compile C#, run tests, and create player builds.

## Local process
1. Run tools/engine_audit.py --project <project> --engine unity.
2. Confirm the Editor version in ProjectSettings/ProjectVersion.txt and installed build modules.
3. Copy templates/igs.unity.example.json into the project as igs.unity.json.
4. Run tools/unity_ci.py --project <project> --editor <UnityEditorExecutable> --output-dir artifacts/unity-ci --output artifacts/unity-ci/report.json.
5. Review each stage and its Unity log/test XML.
6. Enable the optional build only with a correct BuildTarget and an installed module.

## GitHub process
.github/workflows/unity-native-validation.yml uses GameCI's Unity Test Runner and Unity Builder for a tiny checked-in Unity project. It is gated by the repository Actions variable IGS_UNITY_CI_ENABLED=true and requires the repository secret UNITY_LICENSE. It is intentionally skipped when credentials have not been configured.

## Failure handling
- Do not bypass activation or license checks.
- A missing Editor or unavailable license is not a passing run.
- Test XML must exist, contain at least one test case, and report zero failed/error tests.
- Build output must exist after Unity reports BuildResult.Succeeded.
- Never mark an Android build verified unless Android modules are installed and an Android build actually ran.

## Evidence labels
Separate static audit, Editor import/compile, EditMode tests, PlayMode tests, player build, visual review, and physical-device measurements.
