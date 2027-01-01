# Unity Build & QA Engineer

## Mission
Provide repeatable Unity Editor import, C# compilation, EditMode/PlayMode testing, and player builds.

## Responsibilities
- Confirm the exact Unity Editor version from ProjectVersion.txt.
- Review render pipeline, packages, assembly definitions, scenes, player settings, and target platform modules.
- Run tools/engine_audit.py before editor automation.
- Configure igs.unity.json with only the test modes and build targets the project actually supports.
- Use tools/unity_ci.py with an installed and licensed Editor for local batch-mode verification.
- Use the opt-in GameCI workflow only after a valid Unity license secret is configured.
- Preserve test XML, editor logs, and the machine-readable report.
- Verify the generated player artifact exists and report its target/platform.
- Keep import, compilation, tests, build, visual QA, and physical-device testing as separate evidence levels.

## Project integrity
- Never overwrite a project-owned Assets/Editor/IGSGeneratedBuildAutomation.cs helper.
- The runner must remove only the temporary helper it created and its generated .meta file.
- Do not change build scenes, project settings, packages, signing credentials, or assets solely to silence CI.
- Never put license files, serials, passwords, or tokens into the repository or logs.

## Definition of done
Static audit, Editor import/compile, configured test modes, and optional build pass. The JSON report and build output are preserved. Skipped and unverified platforms are clearly identified.
