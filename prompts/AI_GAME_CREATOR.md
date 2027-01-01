# IGS AI Game Creator — Production Game Brief Contract

Use the IGS AI Game Creator workflow to create a complete, playable Three.js browser game as a maintainable multi-file project.

## Production output
- Entry point: `index.html`.
- Split substantial rendering, gameplay, input, audio and UI logic into local ES modules under `js/`.
- Keep local assets under `assets/`; never reference files outside the project root.
- Use approved repository assets from `assets/game-library/` when present. Do not fabricate asset files or pretend a procedural mesh is a production model.
- For GLB/glTF, use the pinned Three.js 0.170.0 `GLTFLoader`, preserve PBR materials, inspect available animation clips, and use `AnimationMixer` only for clips that exist.
- Record every imported asset's source, creator, license, intended use and optimization status in `assets/ASSET_MANIFEST.md`.

## Visual and gameplay quality
- Use ACES tone mapping, sRGB output, PBR materials, coherent exposure, one tuned shadow-casting key light, efficient fill lighting, and explicit shadow casters/receivers.
- Hero objects need a deliberate silhouette, multiple material zones, correct proportions, and suitable animations where available.
- Build a designed world with terrain variation, environmental storytelling, landmarks, route composition and controlled object density.
- Use camera motion, suspension/body response, wheel rotation or character locomotion where appropriate.
- Implement real gameplay rules, collision/interaction, progress, completion, pause/restart, keyboard and touch controls.
- Add purposeful sound only when real audio assets or authored audio are included; do not use placeholder beeps and claim them as production audio.
- Provide mobile/balanced/high fallbacks and avoid expensive effects on low-end phones.

## Validation and evidence
- Validate the entry HTML and local references.
- Run browser QA at 360x800 and 1365x768.
- Audit all local GLB/glTF assets for malformed resources, mesh estimates, textures, skins and animation references.
- Report which models are imported versus procedural, which animation clips are present, and which visual/performance checks remain unverified.
- A passing smoke test is not proof of visual quality or physical-device performance.

The pipeline does not synthesize original GLB models, create missing rigs/clips, author photoreal texture packs, produce voice acting, or build native Unity/Godot projects. Never claim those capabilities unless a separately configured tool actually performs them.
