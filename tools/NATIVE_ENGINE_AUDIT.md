# Native Engine Project Audit

ILIYA GAME STUDIO includes tools/engine_audit.py for structural inspection of Godot and Unity project folders. It uses only the Python standard library.

## Run

Auto-detect a native engine:

~~~bash
python tools/engine_audit.py --project /path/to/game
~~~

Choose a specific engine or produce Markdown:

~~~bash
python tools/engine_audit.py --project /path/to/godot-project --engine godot --format markdown --output artifacts/godot-audit.md
python tools/engine_audit.py --project /path/to/unity-project --engine unity --output artifacts/unity-audit.json
~~~

The command exits non-zero when errors are found. Add --strict to also fail on warnings.

## Godot checks

- Detects a root project.godot.
- Checks that application/run/main_scene is configured and its res:// resource exists.
- Checks path-based autoload entries in the [autoload] section.
- Scans text .tscn, .tres, .gd, .shader, and .gdshader files for literal res:// references and validates local paths.
- Reports counts of scene/resource files, GDScript files, and checked references.

UID-only references (uid://) are not resolved by this static scanner. Binary resources, imported assets, editor plugins, script parsing/type-checking, shader compilation, and engine import are not executed.

## Unity checks

- Detects a project from ProjectSettings/ProjectVersion.txt and Assets/.
- Validates the editor version marker.
- Parses Packages/manifest.json and counts package dependencies.
- Reads scene paths from ProjectSettings/EditorBuildSettings.asset and checks their existence.
- Parses .asmdef JSON structure and the optional references array.
- Detects duplicate 32-character GUID declarations across .meta files.
- Reports build-scene, package, assembly-definition, C# script, and GUID counts.

This does not resolve every Unity GUID reference, validate package availability, compile C#, parse all Unity YAML variants, inspect prefabs/materials, run asset imports, or perform an Editor build.

## Reports and evidence

JSON is the default output; Markdown is available for human review. Each report includes an explicit static-only scope statement. A clean report means only that the implemented structural checks passed. It is not proof that the project opens in the editor, scripts compile, a native build succeeds, gameplay works, or Android performance is acceptable.

CI smoke fixtures are intentionally tiny synthetic project structures. Run the engine's own headless/editor build and target-device tests for full validation.
