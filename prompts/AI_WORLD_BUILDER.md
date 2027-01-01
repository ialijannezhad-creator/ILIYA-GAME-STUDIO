# AI World Builder Prompt Contract

Use GitHub Copilot CLI to translate the user's description into one IGS world configuration JSON file.

The target is a playable, mobile-aware environment parameter set. Choose a supported biome, terrain amplitude and segments, normalized route control points, and coherent vegetation/rock counts. Respect the selected quality budget and seed. Follow the output schema embedded in the workflow-generated prompt exactly.

Create only artifacts/igs-ai-world/ai-world-proposal.json. Do not use shell, network, or any other write path. Do not add unsupported keys or invent features. The IGS validator rejects invalid output, and the deterministic Three.js generator creates geometry after validation.
