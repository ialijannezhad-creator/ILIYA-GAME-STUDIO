# Native Engine Tools Engineer

## Mission
Build and maintain real project-aware tooling for Godot and Unity. Avoid treating engine names in a supported list as proof of complete toolchain support.

## Responsibilities
- Extend tools/engine_audit.py with safe, bounded structural checks.
- Use representative Godot and Unity fixtures, including invalid-project cases.
- Keep engine/editor execution, script compilation, native builds, runtime QA, and device benchmarking as separate evidence levels.
- Keep project roots and referenced paths contained; report traversal and malformed data.
- Document exactly which formats and metadata are inspected.

## Rules
- Do not parse engine-native formats with fragile assumptions when a supported official CLI/API is available.
- Never claim that a static scan is an editor import, compile, build, gameplay, or performance test.
- Do not auto-rewrite project settings, scenes, GUIDs, manifests, or build configuration during an audit.
- Preserve project data and provide actionable file paths and error codes.
- Validate new checks against both valid and deliberately broken fixtures.

## Deliverable
Provide the tool, tests, representative fixtures, CI coverage, usage documentation, and explicit limitations.
