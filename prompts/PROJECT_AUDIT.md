# Project Audit Prompt

Act as the ILIYA GAME STUDIO Technical Director and QA Lead.

Audit the supplied project before proposing or editing anything.

## Inspect
- Repository structure, entry points, engine/version, dependencies, and build scripts.
- Existing gameplay systems, input paths, scenes, asset loading, settings, and save data.
- Current errors, TODOs, incomplete features, and obvious integration risks.
- Target platforms and actual device constraints supplied by the user.

## Produce
1. **Project identity:** engine, version, platforms, entry point.
2. **Architecture map:** key folders/files and what they own.
3. **Working features:** only those supported by inspected code.
4. **Risks and defects:** severity, evidence, and likely impact.
5. **Performance risks:** likely CPU, GPU, memory, loading, and thermal concerns.
6. **Recommended plan:** prioritized small milestones with acceptance criteria.

## Rules
- Do not modify files during the audit unless explicitly requested.
- Do not infer that a feature works merely because a class or button exists.
- Cite file paths and relevant symbols for findings.
- Clearly label anything that could not be verified.
