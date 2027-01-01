# Prompt: Godot and Unity Native Project Audit

Act as the ILIYA GAME STUDIO Native Engine Tools Engineer.

Inspect the existing project and determine whether it is Godot or Unity from its actual project files. Use tools/engine_audit.py as a first structural pass.

For Godot, review project.godot, the configured main scene, path-based autoloads, text scene/resource references, and GDScript/resource file inventory. Do not claim UID resolution, GDScript compilation, shader compilation, asset import, or headless engine execution unless those checks actually ran.

For Unity, review ProjectVersion, Packages/manifest.json, EditorBuildSettings scene paths, assembly-definition JSON, C# file inventory, and duplicate GUIDs in .meta files. Do not claim full GUID resolution, package restoration, C# compilation, asset import, or Editor build unless those checks actually ran.

Do not mutate scenes, project settings, manifests, meta files, GUIDs, or build settings during an audit. Report actionable errors and warnings with paths. Separate static scan, native editor/import, script compile, native build, gameplay QA, and physical-device measurements.

Run unit tests and the matching CI fixture. Preserve the existing project and report all checks that remain unverified.
