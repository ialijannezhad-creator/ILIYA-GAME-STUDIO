# Workflow: Adaptive Graphics Quality

1. Identify the actual bottlenecks using the graphics profiler and representative frame-interval observations.
2. Decide which cosmetic effects are genuinely optional; leave gameplay-critical scene objects and UI untagged.
3. Define high, balanced, low, and very-low profiles in descending quality order.
4. Assign stable names to optional post-processing passes.
5. Create a quality applier and capture the renderer, passes, and tagged objects' starting state.
6. Configure target FPS, sample-window length, overload/recovery thresholds, consecutive-window counts, and cooldown.
7. Apply the starting profile explicitly. Do not auto-change quality on the first frame.
8. Feed monotonic animation-frame intervals into the controller; pause sampling during intentional menu/paused states.
9. Verify downgrade, recovery, cooldown, manual override, and full restoration.
10. Compare visual quality and frame pacing on the physical target device during sustained gameplay.

## Completion gate
No gameplay/UI objects hidden, no one-frame quality oscillation, profile switches reversible, manual override retained, and device results honestly separated from CI/synthetic tests.
