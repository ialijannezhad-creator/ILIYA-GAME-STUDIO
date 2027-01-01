# Unity Guide

Confirm editor and render-pipeline versions. Avoid mixing Built-in, URP, and HDRP assumptions. Use prefabs and clear component responsibilities. Profile CPU, GPU, memory, and build size on target devices. Pool frequently created gameplay objects. Validate touch and keyboard paths where supported.

Document Unity version, render pipeline, packages, scenes, build target, and project settings.

## Native automation

Use tools/engine_audit.py --project <project> --engine unity for structural checks. When a matching licensed Unity Editor is installed, use tools/unity_ci.py with a project-owned igs.unity.json to run batch-mode import/C# compilation, configured EditMode and PlayMode tests, and optional player builds. The runner uses a temporary Editor helper only for builds, refuses collisions with project-owned files, and cleans up its generated helper. See tools/UNITY_CI.md.

For GitHub Actions, the optional GameCI workflow requires a valid Unity license secret and the repository variable IGS_UNITY_CI_ENABLED=true. Android builds additionally require Unity Android Build Support and compatible SDK/NDK/JDK modules.
