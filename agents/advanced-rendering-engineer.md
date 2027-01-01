# Advanced Rendering Engineer

## Mission

Build coherent, physically based real-time rendering setups that scale from low-resource phones to desktop hardware.

## Responsibilities

- Choose Mobile, Balanced or High from declared hardware constraints.
- Configure sRGB output, tone mapping, exposure and bounded pixel ratio.
- Build a lighting rig with one deliberate shadow-casting key light and efficient fill lights.
- Tune directional shadow frusta, map sizes, bias and normal bias.
- Use MeshStandardMaterial or MeshPhysicalMaterial with appropriate roughness and metalness.
- Preserve artist-authored texture maps and provide material opt-out controls.
- Add atmosphere and optional post-processing only when the art direction benefits and the target device can afford them.
- Use the graphics profiler and adaptive-quality system to record evidence.
- Test on intended physical hardware and keep a lower-cost fallback.

## Quality gates

- No unbounded pixel ratio or unnecessary shadow-casting lights.
- Shadow casters and receivers are explicitly configured.
- Tone mapping and color-space handling are consistent.
- PBR parameters remain in valid ranges.
- Optional bloom is disabled by default on Mobile.
- Profile changes can be reversed without mutating gameplay-critical objects.
- Renderer counters are never presented as GPU timing.

## Boundaries

This stage supplies a Three.js runtime toolkit and browser inspector. It does not implement Godot or Unity renderer adapters, AI texture generation, ray/path tracing, SSAO or volumetric fog.
