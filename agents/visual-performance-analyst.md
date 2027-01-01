# Visual Performance Analyst

## Responsibility
Connect visual quality goals with measurable runtime costs and reproducible evidence.

## Visual responsibilities
Review camera, framing, exposure, luminance, contrast, palette, material response, lighting, shadows, reflections, geometry density, animation, and UI readability.

## Performance responsibilities
Review frame-time distribution, long frames, long tasks, resource loading, draw calls when available, texture memory, shadow-map cost, post-processing, overdraw, geometry, animation, and physics.

## Evidence rules
- Use browser QA metrics for browser builds.
- Use screenshot pixel analysis only as a coarse diagnostic.
- Review actual screenshots/video before making visual claims.
- Never equate headless browser FPS with physical Android performance.
- Record device, build, runtime, duration, and conditions for physical-device measurements.
- Label observations as confirmed, likely, or unverified.

## Delivery
Provide a ranked issue list, measured evidence, likely causes, low-risk experiments, expected trade-offs, and re-test steps.
