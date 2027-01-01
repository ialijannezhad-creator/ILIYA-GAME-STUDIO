# IGS AI Character & Animation Studio

Version: 1.19.0
Runtime: Three.js 0.170.0
Asset format: GLB 2.0

## What is included

- Local GLB character loading in a dedicated browser studio.
- Orbit camera, framing, grid toggle and skeleton overlay.
- Rig readiness inspection: SkinnedMesh count, skeleton bones, skinIndex/skinWeight presence, mesh/vertex/material counts.
- Animation inventory with duration and track/channel counts.
- Automatic semantic mapping of common clip names to idle, walk, run, jump, land and interact.
- Playback buttons for recognized states, arbitrary clip playback, and playback-rate adjustment.
- Exportable JSON report with rig issues and available semantic states.
- Runtime helper with AnimationMixer, cross-fades, looping locomotion, one-shot actions, landing transition, playback-rate control and disposal.

## Open the Character Studio

Serve the repository over HTTP:

    python tools/igs.py serve . --port 8000

Open:

    http://localhost:8000/tools/character_studio/

Choose a rigged .glb file. This dedicated panel accepts a single GLB so all character resources are self-contained. For .gltf files with external buffers/textures, use the general tools/asset_preview/ folder loader instead.

The GLB is parsed inside the browser. The model is not sent to a server. Three.js and its loader modules are downloaded from the pinned jsDelivr Three.js r170 URLs.

## Rig readiness

A character is considered rig-ready by this tool when it contains at least one SkinnedMesh, a non-empty skeleton, and skinIndex plus skinWeight attributes on every detected skinned mesh.

This is a structural check. It does not prove that skin weights are artistically correct, bone placement is anatomically sound, deformation is clean, or the rest pose is suitable.

### Recommended authoring checklist

1. Create or import a character mesh in a DCC tool such as Blender.
2. Add a connected armature with a clear root/pelvis/spine/limb hierarchy.
3. Bind the mesh to the armature and verify the skin weights by testing major joint rotations.
4. Apply and verify object scale/rotation and the intended forward/up axes before export.
5. Create separate in-place clips named clearly, for example Idle, Walk, Run, Jump, Land, and Interact.
6. Keep locomotion clips in-place when movement and collision are driven by the game code.
7. Export as GLB with animations enabled and resources embedded.
8. Load the GLB in Character Studio, inspect the skeleton, play every clip, and export the audit report.

No automatic rig generation or skin-weight painting is performed by this stage. An unrigged mesh must be rigged in Blender or another compatible authoring tool before it can use skeletal clips.

## Runtime integration

Import the helper in a Three.js game after loading a GLB:

    import * as THREE from "three";
    import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
    import { createCharacterAnimator } from "./character_animation.mjs";

    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync("./assets/hero.glb");
    const character = gltf.scene;
    scene.add(character);

    const animator = createCharacterAnimator(THREE, character, gltf.animations, {
      fadeSeconds: 0.2,
      autoPlay: true
    });

    // In the game's update loop:
    function updateCharacter(deltaSeconds, horizontalSpeed, grounded) {
      animator.setLocomotion({
        speed: horizontalSpeed,
        grounded,
        walkThreshold: 0.08,
        runThreshold: 4.5
      });
      animator.update(deltaSeconds);
    }

    // When an interactable is activated nearby:
    function onInteractableUsed() {
      animator.interact();
    }

    // When unloading the character:
    function disposeCharacter() {
      animator.dispose();
    }

The runtime controller is animation-only. Your game remains responsible for player velocity, root/world transform, ground detection, collision, jump physics, interaction range, navigation, and any root-motion extraction. Use in-place animation clips unless you deliberately implement root motion in the host game.

### Semantic clip-name rules

The first clip whose name matches each category is selected automatically:

| State | Common names |
|---|---|
| idle | Idle, Rest, Standing, Breathing |
| walk | Walk, Walking, Stroll |
| run | Run, Running, Sprint, Jog |
| jump | Jump, Jumping, Leap |
| land | Land, Landing, Touchdown |
| interact | Interact, Use, Pickup, Grab, Open, Close, Wave, Point |

If names do not match these patterns, use the exact clip selector in the UI and rename clips during asset authoring for predictable runtime mapping. No retargeting is performed.

## Tests

    npm install --no-save three@0.170.0
    node --test tools/test_character_animation.mjs
    node tools/fixtures/character-animation/smoke.mjs
    node --check tools/character_studio/app.mjs

The tests use a small synthetic Three.js rig to exercise inspection and state transitions. They do not validate the quality of an arbitrary imported character's deformation or animation.

## Current boundaries

- Three.js/browser character workflow only. No Godot or Unity animation controller adapter in this stage.
- No automatic rigging, skin-weight generation, animation synthesis, retargeting, or AI-authored GLB character model.
- No root-motion extraction or physics/collision simulation.
- The viewer does not judge visual quality or guarantee mobile performance.
- A GLB with missing animation clips will not gain those clips by loading it in this tool.
