# /game-director — Coordinate a game project

1. Run `node tools/game_director.mjs --project /path/to/game --goal "the requested outcome"`.
2. Review director-plan.md and director-plan.json. These are proposals, not commands.
3. Confirm engine, project entry point, target devices and existing constraints.
4. Choose the highest-priority task whose dependencies are satisfied.
5. Delegate to the matching agent card; keep edits scoped and preserve existing behavior.
6. Run the relevant static, unit, browser, native and device checks.
7. Record evidence, risks and unverified checks; regenerate the plan after meaningful changes.

The local planner is deterministic and does not call an LLM or modify game source. For AI reasoning, provide the report and prompt in prompts/AI_GAME_DIRECTOR.md to the connected AI assistant.
