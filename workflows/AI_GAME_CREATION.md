# IGS AI Game Generation

The GitHub Actions workflow .github/workflows/igs-ai-game-creator.yml invokes GitHub Copilot CLI with automatic model selection and the built-in Actions GITHUB_TOKEN.

The model writes exactly one self-contained game HTML file. Python validates the HTML and creates project metadata and a Playwright configuration. The existing browser QA runner checks mobile and desktop layouts. The workflow produces a ZIP only when browser QA has no error-level findings and uploads the result as an artifact.

This workflow generates Three.js browser games only. It does not push the output to the source branch.
