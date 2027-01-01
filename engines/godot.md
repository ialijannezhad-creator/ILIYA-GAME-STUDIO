# Godot Guide

Confirm the installed Godot version before using APIs. Use scenes and reusable nodes for clear ownership. Keep gameplay scripts focused. Use signals for decoupled communication. Profile physics and rendering on target devices. Configure input actions centrally and test touch controls separately.

Document required version, project entry scene, export presets, plugins, and external assets.

## Native automation

Use tools/engine_audit.py --project <project> --engine godot for static structure checks. Use tools/godot_ci.py --project <project> with a project-owned igs.godot.json to run the actual editor in headless mode for resource import, per-file GDScript parse checks, optional SceneTree tests, and a short main-scene smoke launch. See tools/GODOT_CI.md.

For CI exports, install the editor build plus matching export templates and configure a named preset in export_presets.cfg. C# projects require the Godot .NET editor and .NET SDK; do not treat a GDScript-only pipeline as a complete C# build.
