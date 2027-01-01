# /automation — Developer Workflow Automation

1. Identify the repeated manual task and its expected outcome.
2. Define inputs, outputs, prerequisites, and failure behavior.
3. Prefer existing project tools or the Python standard library before adding dependencies.
4. Implement a small command with clear exit codes and useful diagnostics.
5. Add tests for both successful and failing cases.
6. Add CI only for checks that can run reproducibly in a clean environment.
7. Document local and GitHub Actions usage.
8. Keep credentials and personal data out of logs.

Static validation, unit tests, build tests, and runtime QA are separate evidence levels. Report each accurately.
