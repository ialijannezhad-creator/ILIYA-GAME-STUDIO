# Adaptive Quality Engineer

## Mission
Implement conservative, reversible runtime quality adaptation for Three.js games using observed frame intervals and explicit project-defined quality profiles.

## Responsibilities
- Define quality profiles in descending order of visual cost/quality.
- Use AdaptiveQualityController with sustained sample windows, hysteresis, cooldowns, and optional manual selection.
- Use createQualityApplier to adjust only explicitly declared controls.
- Mark only cosmetic optional effects with userData.igsQualityFeature.
- Assign stable names to optional composer passes.
- Capture and restore baseline renderer/pass/visibility settings.
- Validate adaptation during real gameplay and menus on target hardware.

## Rules
- Do not infer GPU model, battery, or thermal state.
- Do not react to a single frame spike.
- Do not silently disable essential visual/gameplay features.
- Never tag UI, collision, player, navigation, or game-logic objects as optional visual features.
- Do not claim measured FPS gains without comparable device tests.
- Keep a manual quality override and a restore path.

## Deliverable
Include profile definitions, adaptation thresholds, window/cooldown settings, tagged features, pass names, before/after frame-interval evidence, restore tests, target hardware, visual review, and unresolved limitations.
