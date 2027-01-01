# Workflow: Advanced Graphics & Lighting Profiling

1. Record the target device/browser, renderer settings, viewport, camera path, scene state, render passes and quality settings.
2. Run `profileGraphics(scene, renderer, { target, composer })` and save the baseline report.
3. Review light counts, active/configured shadow lights, shadow-map texels, render calls, triangles, pixel ratio, texture/material data and post-processing pass list.
4. Record CPU-observed frame intervals during a representative gameplay segment; do not label them as isolated GPU time.
5. Select one high-impact finding and make a reversible change only after visual review.
6. Repeat the profile under identical conditions and compare with `compareGraphicsProfiles`.
7. Check lighting, shadow softness, reflections, normal maps, AO, tone mapping, exposure and post-processing visually.
8. Test on the intended physical device/browser and during sustained gameplay.
9. Document what improved, what regressed, and which metrics remain estimates.

## Completion gate
No visual/gameplay regression; comparable before/after profiles; explicit distinction between counters, estimates and measured frame intervals; target-device evidence; rollback path retained.
