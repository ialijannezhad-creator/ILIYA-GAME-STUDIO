# Unity Native Build & QA

ILIYA GAME STUDIO includes a standard-library Python orchestrator for a locally installed Unity Editor and an opt-in GameCI workflow for licensed GitHub Actions runners.

## Requirements and licensing

- A Unity project containing ProjectSettings/ProjectVersion.txt and Assets/.
- A matching Unity Editor version installed locally.
- A valid Unity Editor license for batch-mode use.
- Python 3.10+.
- The Unity Test Framework package and test assemblies when EditMode/PlayMode tests are enabled.

The tool does not download Unity, acquire a license, store credentials, or bypass Unity licensing. GitHub-hosted execution is opt-in because the repository owner must configure a valid license secret first.

## Local run

Copy templates/igs.unity.example.json into the project as igs.unity.json and adjust the test modes/build target:

    python tools/unity_ci.py --project ./MyUnityGame --editor Unity --output-dir artifacts/unity-ci --output artifacts/unity-ci/report.json

The runner performs a static Unity audit, runs Editor batch-mode import/compilation, optionally runs EditMode and/or PlayMode tests, and optionally creates a player build. It records commands, exit codes, captured logs, test result summaries, artifact paths, and durations.

## Optional build

Set build.enabled to true and choose a Unity BuildTarget enum string, for example StandaloneLinux64, StandaloneWindows64, Android, or WebGL. The runner temporarily copies tools/unity/IGSUnityBuildAutomation.cs into Assets/Editor, invokes its explicit BuildPlayer method, verifies the output exists, and removes only the temporary helper and its generated .meta file. If the destination helper already exists, the runner refuses to overwrite it.

Build platform modules must be installed in the selected Unity Editor. Android builds need the Android Build Support modules and their SDK/NDK/OpenJDK setup. The script does not install platform modules or configure signing credentials.

## Automated GitHub Actions

The dedicated .github/workflows/unity-native-validation.yml workflow is disabled by default. Enable it by adding the repository Actions variable IGS_UNITY_CI_ENABLED=true and a repository Actions secret named UNITY_LICENSE containing the Unity license file. The workflow runs GameCI's Unity Test Runner and Unity Builder against tools/fixtures/unity-native, and uploads test/build evidence.

GameCI's personal-license setup requires a license file that has been activated in advance. The workflow intentionally does not ask for, store, or print Unity account passwords. See https://game.ci/docs/github/getting-started/, https://game.ci/docs/github/test-runner/, and https://game.ci/docs/github/builder/.

## Configuration

- minimum_version: optional numeric Unity version floor, for example 2022.3.0f1.
- run_import: run the Editor in batch mode for project asset import and script compilation.
- test_modes: zero or more values from EditMode and PlayMode. Each selected mode must generate a valid non-empty Unity test XML report.
- fail_on_compile_errors: treat C# compiler errors and Unity build-failure log signatures as failures even if the process exits with code zero.
- build.enabled: turn on a real player build.
- build.target: UnityEditor BuildTarget name.
- build.output: non-empty relative output path within the project; parent directories are created.
- build.development: enable BuildOptions.Development.

## Evidence and limits

- Static Unity audit is not a substitute for Unity Editor import or C# compilation.
- Batch import/compile is not proof that game behavior is correct.
- Passing EditMode tests does not imply PlayMode coverage; configure both when needed.
- A successful Linux build does not prove Android or Windows output works.
- Android build success does not prove Play Store signing or physical-device compatibility.
- Build output existence and Unity's BuildReport status are both checked by the temporary build helper.
- Visual rendering, input/touch behavior, audio, and performance must be tested separately on the intended device.
