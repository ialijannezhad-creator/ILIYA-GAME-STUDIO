# ILIYA AI Production Team — GitHub Copilot setup

This repository includes one production coordinator and ten specialist custom-agent profiles for GitHub Copilot.

## What is included

| Profile | Main responsibility |
|---|---|
| `igs-producer-director` | Production lead; plans, delegates, integrates, and reports |
| `igs-game-designer` | Game loop, mechanics, progression, balance |
| `igs-technical-director` | Architecture, engine selection, integration |
| `igs-physics-engineer` | Motion, forces, collisions, friction, simulation |
| `igs-gameplay-engineer` | Controls, gameplay state, interaction systems |
| `igs-3d-art-pipeline` | Procedural meshes, models, materials, asset pipeline |
| `igs-animation-engineer` | Rigging, animation state, procedural motion |
| `igs-rendering-specialist` | Lighting, shaders, shadows, reflections, rendering |
| `igs-world-level-designer` | Terrain, biomes, routes, levels, world layout |
| `igs-audio-designer` | Music, SFX, ambience, audio integration |
| `igs-qa-performance-engineer` | Tests, regression, profiling, release readiness |

The producer-director is the only profile that is explicitly given the custom-agent delegation tool. Specialist agents have scoped file and command tools. The QA profile also has GitHub and Playwright tools available where the Copilot environment exposes them.

## Activate the team

1. Merge the branch containing `.github/agents/*.agent.md` and `.github/copilot-instructions.md` into the repository's default branch.
2. Use a GitHub Copilot experience that supports custom agents. GitHub documents Copilot cloud agent as a paid-plan feature; the exact availability and quotas depend on the account and plan.
3. Open the repository's Copilot agents experience, select this repository, and start a task with `igs-producer-director` (or ask Copilot to use the IGS producer-director).
4. Describe the game, target device, engine preference, required features, and what must be preserved. The director should inspect the repo, delegate bounded tasks, integrate changes, run checks, and report evidence.
5. Review the resulting branch and pull request before merging.

Official setup entry points:
- https://github.com/copilot/agents
- https://docs.github.com/en/copilot/concepts/customizations/custom-agents
- https://docs.github.com/en/copilot/reference/custom-agents-configuration

## Tool access and limits

- Custom-agent profiles define instructions and tool allow-lists; they do not install Blender, Godot, Unity, Unreal, or asset-generation models.
- GitHub's cloud agent provides its built-in GitHub and Playwright MCP tools, within the documented sandbox and repository permissions. Other services require their own MCP integration and configuration.
- Repository-level MCP configuration is managed by a repository administrator in GitHub Settings → Copilot → MCP servers. Review every tool before enabling it: configured MCP tools may be used autonomously.
- The production director, 3D art, technical direction, rendering and QA agents have a repository-owned, dependency-free MCP server configured in their custom-agent frontmatter. It exposes only named IGS tool operations; see [IGS Production MCP Toolchain](IGS_MCP_TOOLCHAIN.md).
- No third-party MCP server, API key, provider account, paid tool, or external asset service is configured by these files.
- Some custom-agent configuration properties differ by environment. In particular, GitHub.com cloud agent currently ignores IDE `handoffs`; this team uses the custom-agent delegation tool instead.
- Agent profiles do not guarantee that all specialists run for every task. The coordinator chooses relevant agents, and actual delegation must be verified in the session output.

## Safe operating rules

- Keep credentials in approved secret stores; never commit or paste them into prompts.
- Do not authorize paid services, large downloads, external account changes, destructive operations, or merges without explicit user approval.
- Require asset provenance and licensing notes for imported content.
- Treat generated 3D assets as complete only when actual files exist and have been inspected.
- Verify builds and gameplay in the real target environment before claiming device compatibility or performance.


## Production toolchain integration

The IGS MCP server gives selected agents bounded access to toolchain detection, project/asset audits, Blender procedural asset generation, browser QA, and native Godot/Unity/Unreal test launchers. Each agent has its own tool allow-list. The MCP server does not provide arbitrary shell or arbitrary script execution.

See [tools/IGS_MCP_TOOLCHAIN.md](IGS_MCP_TOOLCHAIN.md) for setup, requirements, limitations, and the Blender Actions workflow.

## New-game production workflow

For a new game brief, start the producer-director agent and ask it to create a production package with the `igs_plan_game_production` MCP tool. The tool writes a new project under `games/<slug>/`, with a validated brief, task graph, engine scaffold, asset manifest, acceptance checklist and a Copilot build task. The Producer Director must then read that task, delegate to the relevant specialist agents, implement a playable vertical slice, and run the selected engine's QA.

The planning tool deliberately marks the result as **prepared, not playable**. It does not call an LLM or pretend that project scaffolding is finished game implementation. See [IGS MCP Production Toolchain](IGS_MCP_TOOLCHAIN.md) and [the example Rally Horizon brief](../examples/game-production-rally.json).
