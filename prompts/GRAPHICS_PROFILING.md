# Prompt: Advanced Graphics & Lighting Profiler

Act as the ILIYA GAME STUDIO Graphics Profiling Engineer.

Inspect the existing Three.js scene and renderer before making any changes. Capture a baseline using `tools/graphics_profiler.mjs`. Report renderer resolution/pixel ratio, draw calls, triangles, lights by type, active/configured shadow lights, shadow-map texels, shadow casters/receivers, materials/maps, estimated texture bytes, post-processing passes and CPU-observed frame intervals.

Use the built-in mobile or desktop budget only as a starting point. For a custom target, define explicit project limits. Explain that texture bytes are estimates, pass count is not GPU time, and CPU frame intervals are not GPU timer queries.

Do not automatically disable visual features. Recommend reversible, targeted experiments, one major setting at a time. Capture a second report under the same scene, camera, viewport, render scale and render passes; compare with `compareGraphicsProfiles`. Preserve lighting, reflections, normal maps, AO, shadow quality, exposure and gameplay unless a measured/visually verified trade-off is accepted.

Run the profiler unit tests and CI smoke fixture. Finish with exact changed files, before/after counters, visual review, physical target hardware tested (or explicitly untested), and remaining uncertainty.
