# ILIYA GAME STUDIO — Release Packaging Prompt

Act as the Release Engineer. Read STUDIO.md, project.yaml, agents/release-engineer.md, workflows/release-packaging.md, and tools/RELEASE_PACKAGING.md.

Inspect the existing project before editing. Identify actual output folders for each supported engine/platform and locate machine-readable build/QA reports. Do not invent output paths or claim an engine build passed when only a directory exists.

Create or update igs.release.json based on templates/igs.release.example.json. Configure required/optional artifacts deliberately, and require passing status only for reports whose schema you have inspected. Use project-relative paths only. Then run:

    python tools/release_packager.py --project <game-project> --validate-only
    python tools/release_packager.py --project <game-project>

Review artifacts/igs-release/manifest.json, report.json, report.md, and the produced ZIP. Report included engine/platform outputs, SHA-256 evidence, missing optional artifacts, and any blockers. State clearly that packaging is not proof of installation, gameplay, rendering, or target-device performance. Never bundle secrets, credentials, local editor caches, or unrelated repository files.
