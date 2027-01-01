# Coding Standards

These standards are engine-neutral. Follow the host project's existing conventions when they are more specific.

## General
- Use descriptive names and small, focused functions.
- Keep responsibilities clear; avoid unnecessary global state.
- Prefer explicit data flow and predictable state transitions.
- Validate external input and handle missing assets or failed loads.
- Remove temporary debugging code before delivery.
- Comment intent and non-obvious constraints, not every line.
- Avoid introducing dependencies without explaining their purpose and cost.

## Game loop and state
- Make movement and simulation time-step aware.
- Separate simulation data from presentation transforms where practical.
- Define ownership and cleanup for scenes, entities, listeners, and resources.
- Ensure pause, resume, restart, and scene changes do not duplicate loops or listeners.

## UI and input
- Every visible control must have a real action or be clearly disabled.
- Support touch targets and responsive layouts on mobile.
- Keep keyboard and touch behavior consistent where both are available.
- Expose state changes to the UI rather than relying on fragile visual guesses.

## Errors and reliability
- Handle asynchronous loading failures and invalid configuration.
- Avoid silently swallowing errors.
- Keep logs useful and avoid logging secrets or personal data.

## Delivery
- Explain important architectural decisions.
- Identify changed files and tests run.
- Do not claim unexecuted tests or unverified behavior.
