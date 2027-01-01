# External-model Agent Execution Runtime

Version 1.31.0 adds a bounded, provider-configurable agent loop.

## Capabilities
- Calls one configured external model through an OpenAI-compatible Chat Completions endpoint with tool calling.
- Routes context from 49 specialist profiles and 75 skill recipes. These are not 49 separate model processes.
- Supports up to 10 model/tool rounds.
- Exposes four allow-listed tools: list files, read bounded UTF-8 files, run existing static QA, and write bounded UTF-8 files.
- Workspace-scoped paths; traversal, absolute paths, vendor folders, binary reads and oversized files are blocked.
- File writes are disabled by default; --apply is required.
- No arbitrary shell execution, agent browsing, or automatic Git pushes.

## Provider configuration
The adapter requires an OpenAI-compatible /chat/completions endpoint with tool calling:
- IGS_API_BASE_URL: HTTPS base URL; defaults to https://api.openai.com/v1
- IGS_API_KEY: provider key; never commit this value
- IGS_MODEL: exact model identifier

This is a provider-neutral adapter, not proof that an account or key has been connected. Provider compatibility, quotas, eligibility and costs are external requirements. CI uses offline tests and makes no live API calls.

## Run
Read-only dry run:
    python tools/agent_runtime.py run --project /path/to/game --task "Audit the player controller" --engine web

Allow bounded text-file writes:
    python tools/agent_runtime.py run --project /path/to/game --task "Implement the agreed pause-menu fix" --engine web --apply

Save an execution trace:
    python tools/agent_runtime.py run --project . --task "Review this project" --output artifacts/agent-run.json

## Trust and quality boundaries
Model output and project files are untrusted. Tool and path restrictions reduce risk, but generated code can still be incorrect. Review diffs before use. Static QA does not prove gameplay correctness, visual/audio quality, FPS or device compatibility.
