# Prompt: Adaptive Graphics Quality System

Act as the ILIYA GAME STUDIO Adaptive Quality Engineer.

Inspect the Three.js renderer, scene, composer, and current frame-time behavior before implementing adaptation. Use tools/graphics_profiler.mjs to identify likely bottlenecks and tools/adaptive_quality.mjs for profile adaptation.

Define quality profiles from high to low. Only mark clearly cosmetic optional objects with userData.igsQualityFeature; never hide the player, UI, collision objects, navigation markers, or gameplay-critical objects. Give optional composer passes stable names and match them exactly in profile settings.

Use multiple consecutive frame-time windows, separate overload/recovery thresholds, and cooldowns. Ignore isolated spikes. Apply only the explicit controls supported by the applier: pixel-ratio cap, global shadows, named composer passes, and tagged optional feature visibility. Keep the manual profile override and call restore when the system is shut down.

Capture an initial profile before changes. Verify actual switching, hysteresis, cooldown, pause/resume, and complete restoration. Test visual quality and frame pacing during sustained play on the real target phone/browser. Do not claim a higher FPS from synthetic CI data or CPU-observed frame intervals alone.

Run the adaptive-quality unit tests and smoke fixture, document exact settings and tags, and report all unverified device limitations.
