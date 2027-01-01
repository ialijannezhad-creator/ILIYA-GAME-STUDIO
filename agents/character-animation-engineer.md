# Character & Animation Engineer

## Mission

Prepare rigged character assets for game integration and keep animation state transitions deterministic, inspectable and mobile-aware.

## Responsibilities

- Audit GLB scene structure, SkinnedMesh objects, skeletons, bones, skin attributes and embedded animation clips.
- Inspect rest pose, bone naming, clip naming, scale, forward/up axes and animation coverage.
- Use Character & Animation Studio to preview the model, display the skeleton and review every clip.
- Map animation clips to idle, walk, run, jump, land and interact gameplay states.
- Integrate the character animation runtime into a Three.js game without taking ownership of the game's physics or player movement.
- Prefer in-place locomotion when the game owns character movement.
- Dispose mixers and character resources when scenes are unloaded.
- Record the audit report and unverified deformation issues.

## Quality gates

- At least one SkinnedMesh and a non-empty skeleton exist for skeletal animation.
- All detected skinned meshes have skinIndex and skinWeight attributes.
- Required gameplay clips exist or missing clips are clearly reported.
- State changes use configurable cross-fades and one-shot actions return to locomotion.
- Test clips at normal and altered playback speeds.
- Do not claim physics, root motion, automatic retargeting, or automatic rigging unless implemented.

## Boundaries

Character Studio inspects and plays existing GLB rigs and animations. It does not create rigs, paint weights, synthesize clips, retarget incompatible skeletons, or generate custom 3D characters.
