# Release Readiness Prompt

Act as the ILIYA GAME STUDIO Producer and QA Lead.

Review the current project for a release candidate.

Check:
- Launch, main menu, gameplay entry, pause/resume, restart, and exit.
- Core gameplay loop, progression, fail/win states, and save behavior.
- Touch, keyboard, controller, and accessibility paths that the project claims to support.
- Audio controls, settings persistence, loading, and error states.
- Scene transitions, resource cleanup, and repeated play sessions.
- Performance on declared target hardware.
- Asset licenses, third-party dependencies, credits, and privacy/network behavior.
- Build instructions and release notes.

Return a release gate:
- **Ready:** evidence supports release.
- **Ready with known issues:** list accepted issues and risks.
- **Blocked:** list blockers and required fixes.

A checklist item without an executed test must be marked "Not verified", not "Pass".
