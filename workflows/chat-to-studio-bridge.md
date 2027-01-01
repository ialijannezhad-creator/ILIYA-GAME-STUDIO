# Chat-to-Studio Bridge — Workflow

## Intake
Capture the game goal, engine, platform, genre, camera, feature list, constraints and non-goals. Use the CLI schema and validate the result.

## Inspect and route
Inspect existing source, assets, entry points, dependencies and QA configuration. Resolve auto-engine ambiguity before editing. Route only to workflows supported by the selected engine.

## Plan and delegate
Use the generated task graph. Creative Director locks scope; Technical Director approves architecture; engineering implements the vertical slice; art/audio/animation integrate after gameplay contracts exist; Performance Engineer profiles; QA validates regressions; Producer packages evidence.

## Build and verify
Make incremental changes with review checkpoints. Use configured CI runners for actual engine builds. Do not infer native runtime availability from the presence of a workflow file.

## Fix loop
Classify failures as source defect, test defect, environment limitation or unverified. Fix the smallest root cause, rerun the relevant tests, then regression checks.

## Release gate
Require explicit approval. Attach actual reports, hashes and CI links. Mark physical-device installation, touch feel, thermal behavior and frame pacing Not verified unless tested on the target device.
