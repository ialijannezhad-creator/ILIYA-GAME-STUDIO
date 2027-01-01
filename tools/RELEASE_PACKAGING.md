# Release Packaging & Integrity

The tools/release_packager.py utility validates configured game build outputs and assembles a ZIP release bundle using only the Python standard library. It supports browser/Three.js folders, Godot exports, Unity player folders, Android APK/AAB files, and other regular files or directories. It does not build any engine project or install platform SDKs.

## Quick start

Copy templates/igs.release.example.json into the game project as igs.release.json, then edit the build paths and targets. At least one artifact entry is required. Required artifacts must exist and contain at least one included file. Optional artifacts may be absent; they are reported as warnings.

Validate inputs without creating a ZIP:

    python tools/release_packager.py --project ./MyGame --validate-only

Create the bundle and reports:

    python tools/release_packager.py --project ./MyGame --output-dir ./MyGame/artifacts/igs-release

The default output directory is <project>/artifacts/igs-release/. The tool writes:

- <name>-<version>.zip — selected builds, optional evidence files, and an embedded manifest.json.
- manifest.json — machine-readable artifact list and SHA-256 hashes.
- report.json and report.md — validation findings and package summary.

## Configuration

- release.name, release.version: bundle label and filename components.
- artifacts[]: each build output has a unique id, project-relative path, optional kind (auto, file, directory), optional engine/target, and required flag.
- artifacts[].include / exclude: glob patterns applied to paths inside a directory artifact. Default include is **/*.
- evidence[]: project-relative report/file inputs. required controls whether absence is an error; require_passed: true requires JSON with summary.passed, top-level passed, or a recognized status field and blocks packaging on failure or unknown schema.

All configured paths must be project-relative and cannot traverse outside the project. Symlinks are rejected rather than followed. Common editor caches and dependency folders (for example .git, node_modules, Unity Library, and Godot .godot) are excluded from directory artifacts. The output directory may be nested inside an artifact root; the packager excludes it. The output directory cannot be the artifact path or one of its parents.

## Integrity and evidence

Each packaged file is streamed into the ZIP while SHA-256 is calculated. The source file's size and modification time are checked during packaging to detect a file changing mid-run. ZIP entries use stable ordering and normalized timestamps. The embedded manifest lists file paths, byte sizes, and hashes, and records which engine/target each artifact represents.

A passed packaging report proves only that the configured inputs existed, required evidence passed its recognized status check, and the bundle was assembled with a manifest. It does not prove that an engine build was actually run, that an app installs or launches, that gameplay works, or that visuals/performance are correct. Include real engine CI reports as evidence and test each final package on its target device/platform.

## Exit codes

- 0: validation/package succeeded (warnings may be present).
- 1: configured inputs or required evidence failed validation; no ZIP is created.
- 2: invalid command/configuration or packaging I/O error.
