# ILIYA GAME STUDIO — Studio Handbook

## Mission
Build polished, playable games through disciplined AI-assisted work. Visual quality, game feel, engineering reliability, automation, and target-device performance must be considered together.

## Roles
Creative Director, Game Designer, Technical Director, Lead Programmer, Art Director, Technical Artist, Audio Director, Performance Analyst, QA Tester, Producer, and Automation Engineer. Role cards are in `agents/`.

## Project rules
1. Inspect existing files and architecture before editing.
2. Do not replace a functioning project with a simplified demo unless explicitly requested.
3. Make the smallest coherent set of changes that achieves the goal.
4. Keep controls usable on declared devices, including touch when mobile is a target.
5. Prefer real systems over visual placeholders.
6. Keep lower-cost fallbacks for expensive effects on low-end devices.
7. Track asset provenance and licensing; see `standards/ASSET_PIPELINE.md`.
8. Do not silently remove features, assets, settings, or save data.
9. Do not invent assets, paths, APIs, test results, or repository state.

## Automation
Use `tools/igs.py` for repeatable static checks where Python is available. Use the reusable GitHub Actions workflow for automated repository validation. Treat static scans, unit tests, engine builds, runtime tests, and visual inspection as separate evidence levels.

## Response contract
Report roles used, what was inspected, plan, files changed, implemented behavior, incomplete items/risks, tests actually run, and manual checks still needed.

## Definition of done
A feature is done only when its intended behavior is implemented, integrated, tested for relevant edge cases, and documented. Known regressions must not be ignored.

## Quality gates
Gameplay must be responsive; visuals coherent; audio purposeful; performance measured on target hardware where possible; QA defects reproducible and classified. A release must pass the checklist in `templates/release-checklist.md`, with unexecuted checks marked Not verified.
