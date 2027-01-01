# ILIYA GAME STUDIO

A free, multi-engine game-development framework for AI-assisted production. It organizes work like a small professional studio: concept, design, engineering, art, audio, performance, and QA.

**Supported engines:** Three.js (browser), Godot, and Unity.  
**Workflow:** plan → build → inspect → test → improve.  
**Designed for:** AI chat workflows, GitHub-based projects, and mobile-first development.

> This repository contains reusable instructions, role definitions, checklists, and templates. It is not a game engine, hosted build service, or autonomous agent. Slash-style workflow names are conventions you can type to an AI assistant; they are not executable commands unless your environment implements them.

## Quick start

1. Open `prompts/BOOTSTRAP.md`.
2. Copy its contents into your AI assistant.
3. Tell the assistant which project/repository to work on and which engine to use.
4. Run `/start` for a new game or `/prototype` for a focused playable slice.
5. For an existing project, run `/audit` before requesting major edits.
6. Ask the assistant to inspect existing files, make small coherent changes, and report exactly what it tested.

Example:
```text
/start
Game: a third-person off-road racing game.
Engine: Three.js.
Target: Android phones and desktop browsers.
Constraints: mobile-first, stable frame time, real vehicle handling,
clear touch controls, and no fake claims about tests.
```

## Production toolkit

### Copy-paste prompts
- `prompts/PROJECT_AUDIT.md` — inspect an existing game before editing.
- `prompts/FEATURE_IMPLEMENTATION.md` — implement a complete feature in an existing project.
- `prompts/GRAPHICS_REVIEW.md` — review and improve the rendered scene.
- `prompts/MOBILE_PERFORMANCE.md` — investigate mobile performance with evidence.
- `prompts/RELEASE_CHECK.md` — review release readiness.

### Standards and workflows
- `standards/CODING_STANDARDS.md` — practical engineering rules.
- `standards/MOBILE_BUDGETS.md` — initial performance guardrails, not device guarantees.
- `standards/ASSET_PIPELINE.md` — asset tracking, import, and licensing.
- `workflows/` — start, prototype, build, graphics, physics, optimize, QA, assets, and release.

### GitHub collaboration
Issue templates for bug reports and feature requests are in `.github/ISSUE_TEMPLATE/`. Pull requests use `.github/PULL_REQUEST_TEMPLATE.md`.

## Repository map
- `STUDIO.md` — principles, quality bar, and delivery contract.
- `project.yaml` — default configuration and supported workflows.
- `prompts/` — copy-paste instructions for AI assistants.
- `agents/` — specialist role cards.
- `workflows/` — repeatable production workflows.
- `engines/` — Three.js, Godot, and Unity guidance.
- `standards/` — engineering, mobile performance, and asset rules.
- `templates/` — briefs, feature specifications, milestones, QA, and release checklists.
- `.github/` — issue and pull-request templates.

## Engine selection
- **Three.js** — standalone HTML/WebGL games and browser distribution.
- **Godot** — dedicated game-engine workflow and native exports.
- **Unity** — projects needing its ecosystem, tooling, or platform pipeline.

Choose one engine per project. "Multi" means the studio supports all three, not that one game should mix them.

## Working rules
- Inspect the existing project before changing it.
- Preserve working features unless explicitly asked otherwise.
- Prefer complete, playable systems over decorative mockups.
- Distinguish implemented, partial, and planned features.
- Never claim a build, test, benchmark, or visual inspection happened unless it did.
- Optimize for target hardware, not only a powerful development machine.
- Use original or properly licensed assets and audio.

## License
MIT. See [LICENSE](LICENSE).
