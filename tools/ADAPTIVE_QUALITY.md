# Adaptive Graphics Quality System

The adaptive runtime module is tools/adaptive_quality.mjs. It contains a frame-time-driven quality controller and an opt-in Three.js quality applier.

## Design goals

- Adapt only after multiple consecutive overloaded or recovered sampling windows.
- Use cooldown and separate upgrade/downgrade thresholds to avoid oscillation.
- Keep project quality profiles under developer control.
- Never inspect or infer device identity, GPU model, battery state, or thermal state.
- Restore the renderer, passes, and tagged feature visibility to their original values.
- Avoid automatically changing untagged scene objects or gameplay systems.

## Install and test

The controller/applier module itself uses no external dependency:

~~~bash
node --test tools/test_adaptive_quality.mjs
node tools/fixtures/adaptive-quality/smoke.mjs
~~~

## 1. Tag optional quality features

Only objects that are safe to hide at lower quality should be tagged:

~~~js
smokeParticles.userData.igsQualityFeature = "particles";
volumetricFogGroup.userData.igsQualityFeature = "volumetricFog";
distantAmbientProps.userData.igsQualityFeature = "ambientEffects";
~~~

Do not tag gameplay-critical objects, collision proxies, UI, player models, navigation markers, or objects whose visibility affects game logic.

Give optional composer passes a stable name. The profile's disabledPasses list matches the pass name property, or its constructor name when name is absent:

~~~js
bloomPass.name = "bloom";
ssaoPass.name = "ssao";
volumetricFogPass.name = "volumetric-fog";
~~~

## 2. Create an applier and controller

~~~js
import {
  AdaptiveQualityController,
  createQualityApplier
} from "./tools/adaptive_quality.mjs";

const qualityApplier = createQualityApplier({
  renderer,
  scene,
  composer
});

const quality = new AdaptiveQualityController({
  initialProfileId: "balanced",
  targetFps: 60,
  windowSamples: 30,
  downgradeWindows: 2,
  upgradeWindows: 6,
  cooldownMs: 8000,
  onProfileChange(profile, context) {
    const applied = qualityApplier.apply(profile);
    console.info("Graphics quality changed", context.reason, applied);
  }
});

// Explicitly apply the starting profile once:
qualityApplier.apply(quality.currentProfile);
~~~

Record observed frame intervals from the animation loop:

~~~js
let previousFrameTime = null;

function animate(now) {
  requestAnimationFrame(animate);

  if (previousFrameTime !== null) {
    quality.recordFrame(now - previousFrameTime, now);
  }
  previousFrameTime = now;

  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
~~~

Use the frame timestamp from a single monotonic clock (for example, the now value passed to requestAnimationFrame). Do not mix wall-clock timestamps with animation-frame timestamps. The controller samples complete windows and acts only after the configured number of consecutive windows.

## 3. Profiles

Default quality levels are ordered highest to lowest:

- high: higher pixel ratio, shadows and all optional tagged features.
- balanced: lower pixel ratio and disables optional volumetric fog.
- low: lower pixel ratio, disables selected expensive passes and particle features.
- very-low: lowest pixel ratio, disables renderer shadows and optional visual features.

These are editable starting examples. Tune them for the actual game. The JSON example lives at templates/adaptive-quality-profiles.example.json.

The default controller starts at balanced, but it does not apply anything on its own. Create an applier and explicitly apply the initial profile, or pass an onProfileChange callback to apply future profiles.

## 4. Safe restoration

The applier captures the initial renderer pixel ratio, global shadow state, composer pass enabled states, and visibility of objects tagged with userData.igsQualityFeature.

Call qualityApplier.restore() when leaving the game/quality system or before tearing down the renderer. It restores these captured values and prevents further profile application on that applier instance.

Applying a profile:
- Caps pixel ratio relative to the original renderer pixel ratio; it never raises it above the original.
- Disables global shadows only when a profile explicitly sets shadows: false. A profile with shadows: true restores the original global shadow state and will not turn shadows on if they were initially off.
- Disables only composer passes whose names appear in disabledPasses; all other passes return to their original enabled states.
- Changes visibility only for tagged objects and only for feature names declared in the profile. It restores each object's initially captured visibility when a feature is enabled.

The applier does not change renderer antialiasing, tone mapping, material maps, shadow-map resolution, geometry, animation speed, physics, game simulation, or UI layout.

## 5. Controller behavior

The controller evaluates mean and P95 frame intervals in each full sample window. A downgrade requires multiple consecutive overloaded windows; an upgrade requires more consecutive recovery windows. A cooldown blocks immediate subsequent changes. Values are configurable:

- targetFps
- windowSamples
- downgradeWindows / upgradeWindows
- cooldownMs
- overloadAverageRatio / overloadP95Ratio
- recoveryAverageRatio / recoveryP95Ratio

Use pause() when the game is paused or menus intentionally change render load. Call resume() to start with a clean sample window. setProfile(id) provides a manual override. Inspect getSnapshot() for current profile, window counts, cooldown, and last decision.

Frame intervals measure observed time between submitted animation frames, not isolated GPU execution time. CPU workload, browser scheduling, loading, garbage collection, refresh rate, thermal behavior, and GPU bottlenecks may all affect them. Calibrate on the real device and consider a manual quality override in settings.

## Validation checklist

1. Verify only safe cosmetic objects have quality feature tags.
2. Confirm composer pass names exactly match the profile entries.
3. Verify the low and very-low profiles remain visually acceptable.
4. Check profile switching while animations and gameplay are active.
5. Confirm restoring returns the original renderer/pass/visibility state.
6. Test sustained gameplay and menus on the actual target hardware.
7. Compare frame pacing and user-perceived quality; do not promise an FPS improvement from this controller alone.
