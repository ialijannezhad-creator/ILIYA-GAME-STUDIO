# IGS Production MCP Toolchain

ILIYA GAME STUDIO exposes a small set of repository-owned MCP tools to GitHub Copilot custom agents. The server uses only Python's standard library and the existing IGS scripts; it does not need an API key or third-party MCP package.

## What is connected

| MCP tool | Capability | What it does not prove |
|---|---|---|
| `igs_toolchain_status` | Detect Blender, Godot, Unity, Unreal, Node and Playwright | Detection is not a successful build |
| `igs_project_audit` | Static Godot/Unity project audit | Does not launch or compile the engine |
| `igs_asset_audit` | Inspect GLB/glTF structure and estimated mesh budgets | Does not render or judge appearance |
| `igs_generate_demo_vehicle` | Run a fixed Blender Python generator for a .blend, .glb and preview PNG | Requires Blender to be installed in the agent environment |
| `igs_web_qa` | Run the existing Playwright browser smoke test | Browser emulation is not a physical-phone GPU test |
| `igs_godot_validate` | Headless Godot import, script checks, configured tests and main-scene smoke | Requires matching Godot editor and project configuration |
| `igs_unity_validate` | Unity batch import/compile and configured tests | Requires matching licensed Unity Editor; configured builds may require extra modules |
| `igs_unreal_automation_test` | Run one restricted Unreal automation-test filter | Requires an installed Unreal Editor; the generated report still needs review |

## Agent access

The following custom agents include the IGS MCP server configuration in their YAML frontmatter:

- `igs-producer-director`: all bounded production tools.
- `igs-3d-art-pipeline`: toolchain status, procedural vehicle generation and asset audit.
- `igs-rendering-specialist`: toolchain status, asset audit and browser QA.
- `igs-qa-performance-engineer`: project/asset audits and the engine/browser validation tools.

The server is started as a local stdio MCP process with:

```yaml
mcp-servers:
  igs-production-toolchain:
    type: local
    command: python3
    args: ["tools/igs_mcp_server.py"]
    tools: ["igs_toolchain_status", "igs_project_audit", "igs_asset_audit"]
```

Each agent has a narrower allow-list. There is intentionally no generic shell, arbitrary Python, script-path execution, network-fetch, or secret-inspection MCP tool. Child processes receive a filtered environment that does not forward arbitrary provider/agent secrets.

## Use from GitHub

1. Merge the PR into the repository's default branch.
2. Open the GitHub Copilot Agents experience and select this repository.
3. Start a task using `igs-producer-director`, describing the game, engine, target devices, constraints and acceptance criteria.
4. The director should call `igs_toolchain_status` first, then delegate focused work and use only tools relevant to the selected engine.
5. Review the resulting branch, test reports, screenshots and assets before merging.

GitHub documents MCP servers in custom-agent profiles and repository settings. MCP-enabled tools may be called autonomously without a separate approval prompt, so this project keeps the exposed operations narrow and allow-listed. The IGS MCP server is configured only for the named custom agents; it is not a global server for every repository session.

## Prepare a game production package

The production director can call `igs_plan_game_production` with a title, concept, genre, engine, core loop, platforms, target devices and features. It creates a new folder under the selected workspace's `games/<slug>/` directory with:

- `production/game-brief.json` and `game-brief.md` — validated production brief.
- `production/task-graph.json` — dependency-aware tasks assigned to the IGS specialist agents.
- `production/acceptance-checklist.json` — observable checks, initially marked pending.
- `production/COPILOT_BUILD_TASK.md` — task contract for the Producer Director to implement the actual game.
- `project/` — the selected engine's starter structure and CI configuration.
- `project/assets/asset-manifest.json` — provenance registry for imported/generated assets.

The tool refuses to overwrite an existing project folder. It marks the package as `prepared`; game implementation, asset production, integration, engine validation, QA, packaging and device review remain pending. The Producer Director must read the generated build task and then delegate actual implementation.

A deterministic CLI example:

```bash
python tools/game_production_pipeline.py --brief examples/game-production-rally.json --workspace games
```

The CI example runs this pipeline and uploads the package without claiming a finished game: see `.github/workflows/igs-game-production-pipeline.yml`.

## Generate a real 3D artifact from GitHub Actions

The workflow `.github/workflows/igs-3d-asset-pipeline.yml` installs Blender on an ephemeral Ubuntu runner, executes the fixed generator, audits the exported GLB and uploads:

- `rally_vehicle.glb` — portable glTF 2.0 binary model.
- `rally_vehicle.blend` — editable Blender scene.
- `rally_vehicle_preview.png` — CPU-rasterized, geometry-derived preview with depth buffering and simplified material lighting. It avoids a dependency on a hosted GPU/EGL render device; it is not a full EEVEE/Cycles render.
- `asset-audit.json` and `asset-audit.md` — structural audit.

To run manually, open **Actions → IGS 3D Asset Pipeline → Run workflow** and choose the branch containing this workflow. Download the `igs-rally-vehicle-3d-assets` artifact from the completed run.

The generated rally vehicle is a starter procedural asset demonstrating the pipeline, not a finished hero asset for a commercial game. The PNG is a deterministic CPU projection of the exported mesh, not a full GPU render; open the `.blend` locally for full Blender viewport/render review and adapt the asset to the selected game's art direction.

## Current engine reality

- **Three.js/Web:** the repository already includes `web_qa.mjs`, `graphics_profiler.mjs`, and a browser workflow. GitHub Copilot cloud agent has a built-in Playwright MCP server scoped to localhost.
- **Godot:** the repository already includes `godot_ci.py` and a Godot 4.x headless CI workflow.
- **Unity:** the repository already includes `unity_ci.py`; CI integration is opt-in and requires a valid Unity license and required platform modules.
- **Unreal:** the MCP tool can call an already-installed editor's command-line automation runner. This repository does not install Unreal Engine, and a GitHub-hosted runner should not be assumed to contain it.

An engine adapter or MCP tool does not install a proprietary editor, acquire a license, grant a GPU, or make an unavailable engine executable available. The status tool reports what the current environment actually has.

## Manual validation

```bash
python -m py_compile tools/igs_mcp_server.py tools/blender/generate_rally_vehicle.py tools/game_production_pipeline.py
python -m unittest discover -s tests -p "test_igs_mcp_server.py" -v
python -m unittest discover -s tests -p "test_game_production_pipeline.py" -v
python tools/igs_mcp_server.py
```

The last command starts the stdio server and waits for MCP JSON-RPC messages; it is not intended as a normal interactive CLI.

## Safety and evidence

- MCP actions are autonomous once enabled by the Copilot runtime. Review the agent's tool allow-list before use.
- The tools only operate inside the checked-out repository/project folders, and generated output is placed under project-local `artifacts/igs-mcp/`.
- External credentials are not read or forwarded to child processes.
- No provider API, third-party model generator, remote asset marketplace, paid service, or remote MCP server is configured.
- Blender generation is procedural and original. Imported project assets still require their own provenance and license metadata.
- A CI screenshot is not proof of Android device performance. Re-test on the actual target phone before release.
