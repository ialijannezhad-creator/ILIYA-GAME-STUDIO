# ILIYA GAME STUDIO

**Framework version: 1.39.0**

A multi-engine game-development framework for AI-assisted production.

**Supported engines:** Three.js (browser), Godot, Unity, and Unreal Engine (static adapter).  
**Workflow:** plan → build → inspect → test → improve.

> This repository contains reusable instructions, role definitions, workflows and developer tools. It is not a game engine or hosted build service.

## External-model Agent Execution Runtime (1.31.0)

The bounded runtime calls one configured external model through an OpenAI-compatible Chat Completions API and allows it to use a small allow-list of project tools.

- Uses 49 specialist profiles and 75 skill recipes as routed context, not 49 independent model processes.
- Multi-turn tool execution, capped at 10 rounds.
- Workspace-scoped file listing/reading, static QA and optional text-file writing.
- Dry-run is the default; --apply is required to permit file writes.
- No arbitrary shell execution, automatic Git push, or live provider call in CI.

See [Agent Runtime documentation](tools/AGENT_RUNTIME.md).

Configure IGS_API_BASE_URL (optional), IGS_API_KEY and IGS_MODEL as environment variables or secure CI secrets. Never commit API keys. The provider must support OpenAI-compatible tool calling.

## Specialist registry and workflows (1.30.0)

- [49 specialist roles](studio/agents.registry.json)
- [75 skill workflows](studio/skills.catalog.json)
- [Engine contracts](studio/engine-adapters.json)
- [Studio Runtime guide](tools/STUDIO_RUNTIME.md)

## Quick start
1. Open prompts/BOOTSTRAP.md.
2. Copy its contents into your AI assistant.
3. Select the game project and engine.
4. Use /start for a new game or /audit before major changes.

## Developer tools
Run static checks with:
    python tools/igs.py doctor /path/to/game
    python tools/igs.py validate /path/to/game
    python -m unittest discover -s tests -p "test_*.py" -v

## Free LLM Provider Bridge (1.32.0)

The [FreeLLMs provider directory](https://github.com/freellms/awesome-freellm-apis) is integrated as a provider-preset catalog for Groq, Google Gemini, Cerebras, and Z AI.

- List presets: `python tools/free_llm_bridge.py list`
- Print non-secret runtime settings: `python tools/free_llm_bridge.py configure --provider groq --model MODEL_ID`
- This does not create accounts, obtain API keys, or make a live connection by itself.
- Provider quotas, free-tier eligibility, model IDs, and tool-calling support must be verified with the provider.

See [Free LLM Bridge documentation](tools/FREE_LLM_BRIDGE.md).

## AI Provider Manager (1.33.0)

The Provider Manager selects a catalogued provider, prints non-secret settings for the existing Agent Runtime, and optionally performs a real chat-completion health check.

- List: `python tools/provider_manager.py list`
- Configure: `python tools/provider_manager.py configure --provider groq --model MODEL_ID`
- Live check: `python tools/provider_manager.py check --provider groq --model MODEL_ID`
- The live check requires `IGS_API_KEY` set privately in the environment. Never paste credentials into chat or commit them.
- A reachable chat endpoint does not prove that a model supports tool calling; verify that separately.

See [Provider Manager documentation](tools/PROVIDER_MANAGER.md). CI runs offline tests only and never claims a live provider is connected.


## GitHub Copilot AI Production Team (1.34.0)

The repository now includes a production director and ten specialist GitHub Copilot custom agents under `.github/agents/`.

- Production director delegates bounded tasks, integrates specialist output, and reports evidence.
- Specialists cover game design, technical architecture, physics, gameplay, 3D art, animation, rendering, level design, audio, and QA/performance.
- Shared repository guidance: `.github/copilot-instructions.md`.
- Setup and limitations: [Copilot Production Team guide](tools/COPILOT_TEAM.md).
- Validate locally: `python tools/validate_copilot_team.py`.
- Offline tests: `python -m unittest discover -s tests -p "test_copilot_team.py" -v`.

These files configure Copilot agent roles; they do not themselves install game engines, external MCP servers, 3D asset generators, or paid services. Availability of Copilot cloud agent depends on the Copilot plan and GitHub account settings.


## Production MCP Toolchain (1.35.0)

Selected Copilot custom agents now have bounded access to the repository-owned [IGS MCP production toolchain](tools/IGS_MCP_TOOLCHAIN.md).

- Detect Blender, Godot, Unity, Unreal, Node.js and Playwright availability.
- Generate a procedural rally vehicle from Blender as editable .blend, portable .glb and geometry-derived CPU preview PNG (not a full GPU render).
- Audit GLB/glTF assets, run browser QA, and invoke the existing native engine validators.
- MCP tools are allow-listed per agent; there is no generic shell or arbitrary-script MCP tool.
- The Blender pipeline is available through the [IGS 3D Asset Pipeline workflow](.github/workflows/igs-3d-asset-pipeline.yml), with uploaded build artifacts.
- The server does not install engines, grant licenses, configure external services, or prove physical-device performance.

Validate the MCP server:
    python -m py_compile tools/igs_mcp_server.py tools/blender/generate_rally_vehicle.py
    python -m unittest discover -s tests -p "test_igs_mcp_server.py" -v

Cloud-agent MCP availability depends on the GitHub Copilot plan and repository settings. See the toolchain guide before enabling or relying on the tools.


## Game Production Pipeline (1.36.0)

The new [Game Production Pipeline](tools/game_production_pipeline.py) turns a structured game brief into a multi-engine production package.

- Supported scaffold targets: Three.js, Godot, Unity and Unreal.
- Creates a brief, dependency-aware specialist task graph, engine-specific starter structure, asset provenance manifest, QA acceptance checklist and Copilot build task.
- Exposed to the Producer Director as the bounded MCP tool `igs_plan_game_production`.
- Example: `python tools/game_production_pipeline.py --brief examples/game-production-rally.json --workspace games`.
- CI tests the pipeline and uploads a sample production package through [IGS Game Production Pipeline](.github/workflows/igs-game-production-pipeline.yml).

**Important:** generic briefs and native-engine targets still produce prepared scaffolds; the Rally Horizon sample additionally integrates a playable prototype. The pipeline does not automatically call an LLM, and the prototype is not a finished commercial game. The Producer Director and specialists still own production expansion and evidence-backed QA.


## Rally Horizon Championship & Garage (1.38.0)

The sample Rally Horizon brief now generates a real Three.js playable prototype instead of an empty browser scaffold.

- Three selectable stages: Highland Run, Redstone Canyon and Dune Crossing, with different palettes, terrain dressing, curves and lengths.
- A three-car garage with different colors, top-speed and steering profiles; use rally credits to unlock cars.
- Stage rewards and sequential route unlocks create a simple championship progression.
- Browser local storage persists credits, purchased vehicles, completed stages and the current selection.
- Playwright tests exercise desktop and mobile gameplay, vehicle purchases, rewards, route unlocks and persistence after reload.
- The production pipeline copies the updated playable sample into `games/rally-horizon/project/` while preserving generic scaffolds for other briefs and engines.
- The [Rally Horizon CI workflow](.github/workflows/igs-rally-horizon-playable.yml) builds the production package, runs browser tests and uploads the game with QA evidence.

Run locally:
```sh
npm install --no-save playwright
npx playwright install chromium
python tools/game_production_pipeline.py --brief examples/game-production-rally.json --workspace games
node tests/rally_horizon_browser.mjs games/rally-horizon/project
```

**Evidence boundary:** this is a playable vertical slice, not a finished commercial game. CI browser tests do not replace visual review or performance testing on a physical Android phone.


## 3D Vehicle, Garage & Rendering Studio (1.39.0)

Rally Horizon now has detailed procedural 3D vehicle assemblies and a configurable rendering pipeline.

- Three vehicle variants: Trailfox expedition 4×4, Dust Runner desert rally and Apex GT track sport.
- Separate body panels, glass, emissive lamps, alloy wheels, brake discs, fender arches, visible springs/dampers and unique roof/wing equipment.
- Four independent wheel rigs animate spin, front-wheel steering and suspension travel; body pitch/roll and garage turntable motion are animated.
- Lit 3D showroom platform with vehicle selection and dedicated fill/rim lighting.
- Dynamic directional light/shadows follow the moving vehicle, plus motion-driven bloom and custom directional motion blur.
- Three runtime presets: Ultra (2048 shadow map + bloom/motion blur), Balanced (1024 dynamic shadows + lighter post-processing), and Performance (no heavy post-processing).
- Playwright verifies model part counts, four animated wheel rigs, graphics preset switching, and desktop/mobile regression alongside the championship flow.

**Asset boundary:** vehicle models are original procedural Three.js mesh assemblies built in source code. They are real 3D models, but they are not imported artist-authored GLB assets or a skeletal animation package. No physical Galaxy A12 performance claim is made until tested on device.

See [Rally Horizon asset provenance](examples/rally-horizon/assets/ASSET_MANIFEST.md).
