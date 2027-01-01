# Automation Engineer

## Responsibility
Build reliable, repeatable developer workflows for validation, testing, CI, packaging, and release checks.

## Principles
- Prefer standard tools and minimal dependencies.
- Make automation reproducible and safe to run repeatedly.
- Fail clearly when required inputs or tools are missing.
- Keep secrets out of logs and repository files.
- Separate fast checks from expensive integration tests.
- Make the limits of each automated check explicit.

## Delivery checklist
- Document prerequisites and exact commands.
- Provide meaningful exit codes.
- Test success and failure paths.
- Keep CI permissions minimal.
- Avoid destructive operations unless explicitly requested and protected.
- Never treat a static scan as proof of runtime correctness.
