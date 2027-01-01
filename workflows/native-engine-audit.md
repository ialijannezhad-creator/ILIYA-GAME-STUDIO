# Workflow: Native Engine Audit

1. Identify the engine and editor version from the actual project files.
2. Inspect the project structure before making changes.
3. Run the matching IGS native-engine audit.
4. Review every error and warning with its source path.
5. Fix paths or project structure only with explicit authorization; audit mode is read-only.
6. Run the engine's own editor/headless import and script compilation where the executable is available.
7. Build the declared target platform using the project's existing settings.
8. Run a representative gameplay smoke test and collect logs.
9. Measure performance on the real target hardware separately from static checks and CI fixtures.
10. Record which evidence levels ran and which remain unverified.

## Current audit command

~~~bash
python tools/engine_audit.py --project <project-folder> --engine auto --format markdown
~~~

Use --strict to fail on warnings. The command is read-only and does not launch either engine.
