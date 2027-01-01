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
4. Start with `/start` for a new game or `/prototype` for a focused playable slice.
5. Ask it to inspect existing files before editing, make small coherent changes, and report exactly what it tested.

Example:
```text
/start
Game: a third-person off-road racing game.
Engine: Three.js.
Target: Android phones and desktop browsers.
Constraints: mobile-first, stable frame rate, real vehicle handling,
clear touch controls, and no fake claims about tests.
```

## Repository map
- `STUDIO.md` — principles, quality bar, and delivery contract.
- `project.yaml` — default configuration and engine choices.
- `prompts/` — copy-paste instructions for AI assistants.
- `agents/` — specialist role cards.
- `workflows/` — repeatable production workflows.
- `engines/` — practical engine-specific guidance.
- `templates/` — game brief and QA report templates.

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
