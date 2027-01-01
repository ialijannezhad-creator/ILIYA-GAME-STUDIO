# Mobile Performance Budgets

These are initial planning guardrails, not guarantees. Measure on the actual target device and adjust to the project's visual goals.

## Frame-time targets
| Target | Frame time | Approximate FPS |
|---|---:|---:|
| Preferred | 16.7 ms | 60 |
| Minimum smooth target | 33.3 ms | 30 |

A stable frame time is more useful than a high but inconsistent peak FPS. Thermal behavior must be checked during longer sessions.

## Initial guardrails
- Avoid unbounded object creation in the main loop.
- Reuse or pool frequently spawned effects and gameplay objects.
- Keep texture dimensions appropriate to screen size and memory.
- Limit simultaneous shadow-casting lights and shadow-map resolution.
- Use instancing or batching for repeated objects when appropriate.
- Keep transparent overdraw and full-screen post effects under control.
- Provide quality levels or fallbacks for expensive visual effects.
- Load large assets asynchronously and show useful loading feedback.

## Evidence to record
Device model, OS, build/commit, renderer/quality settings, test scene, duration, average and worst observed frame time, memory if available, and thermal state.

Do not treat these planning values as measured results or universal device limits.
