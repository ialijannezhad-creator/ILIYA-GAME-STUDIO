# ChatGPT Game Code Studio — Agent Architecture

This is the provider-neutral adaptation layer for the role-based production model documented by [Claude Code Game Studios](https://github.com/Donchitos/Claude-Code-Game-Studios). ILIYA GAME STUDIO keeps its existing tools and adds an assistant-facing orchestration contract.

## Important distinction

The roles below are **logical specialist roles**, not 49 independently running AI processes. A chat assistant may adopt one role at a time, delegate only when its environment supports subagents, or simulate a review panel sequentially. No live ChatGPT API/socket or autonomous agent runtime is implied.

## Orchestration pipeline

1. **Intake** — clarify the game goal, target platform, engine, constraints, and what must not change.
2. **Project reconnaissance** — inspect the repository, identify entry points, dependencies, current behavior, tests, and risks before editing.
3. **Brief and architecture** — write a concise design brief, technical plan, file impact list, and acceptance criteria.
4. **Approval gate** — ask before destructive, broad, costly, or externally visible actions. Routine scoped edits can follow the user's explicit task.
5. **Implementation** — use the smallest relevant specialist set; preserve working features and existing conventions.
6. **Verification** — run relevant static checks, unit/integration tests, browser or engine smoke tests, and report unavailable checks.
7. **Handover** — summarize changed files, commit, test evidence, known limitations, and the next useful step.

## Specialist role catalog

| Role | Responsibility |
|---|---|
| Creative Director | Core fantasy, player experience, scope, and quality bar |
| Game Designer | Rules, progression, challenge, balance, and game loop |
| Technical Director | Engine choice, architecture, risk, and integration boundaries |
| Gameplay Engineer | Input, movement, combat/racing, state, and gameplay systems |
| 3D/Rendering Engineer | Scene composition, materials, lighting, shadows, shaders, and rendering |
| Character/Animation Engineer | Rigging readiness, animation state, blending, and interaction |
| World/Level Designer | Terrain, routes, biomes, encounters, and navigation |
| Audio Designer | Music/SFX requirements, mixing, spatial audio, and asset licensing |
| UI/UX Designer | HUD, menus, touch ergonomics, accessibility, and responsive layout |
| Performance Engineer | Frame-time, memory, draw calls, LOD, batching, and low-end profiles |
| Build/Tools Engineer | Import pipelines, exporters, CLI tools, reproducible builds |
| QA Engineer | Test plans, regression coverage, smoke tests, and defect reproduction |
| Release Engineer | Packaging, versioning, artifact integrity, and release checklist |
| Security/Privacy Reviewer | Secrets, unsafe automation, dependency and data handling |

Existing detailed role files in `agents/` remain authoritative for their domains. This catalog is an orchestration map, not a replacement for them.

## Review panel

For significant features, conduct a sequential review from relevant perspectives:
- Design: does it satisfy the player-facing goal?
- Engineering: is it maintainable and compatible with the selected engine?
- Performance: is the cost acceptable on the target hardware?
- QA: can the behavior be verified and regression-tested?
- Release: are dependencies, assets, and packaging documented?

Do not claim that multiple agents ran in parallel unless the host actually launched them.

## Task contract

Every implementation task should state:
- Goal and non-goals
- Repository, branch, and files inspected
- Constraints and compatibility targets
- Planned changes
- Acceptance criteria
- Tests to run
- Risks and rollback approach

## Evidence policy

Label results accurately as:
- **Implemented** — source changes exist.
- **Unit-tested** — automated unit tests passed.
- **Integration-tested** — connected components were exercised.
- **Browser/engine-smoke-tested** — application launched in the stated environment.
- **Device-tested** — tested on named physical hardware.
- **Not verified** — evidence is unavailable.

A passing CI job is not proof of visual quality, real-device FPS, or gameplay fun.
