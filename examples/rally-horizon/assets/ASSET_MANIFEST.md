# Rally Horizon asset provenance

| Asset | Implementation | Source / license | Status |
|---|---|---|---|
| Trailfox / Dust Runner / Apex GT | Detailed procedural Three.js mesh assemblies, separate wheel rigs, brake discs, fender arches and spring/damper elements authored in `js/game.js` | Original project code | Included |
| Vehicle animation | Wheel spin, front steering, suspension travel, chassis pitch/roll and showroom turntable motion | Original project code | Included |
| Dynamic lighting and shadows | Moving directional key light, hemisphere fill, shadow-map quality presets and garage point lights | Original project code | Included |
| Post-processing | UnrealBloomPass and custom speed-driven directional blur shader | Three.js 0.170.0 addons | Included |
| Highland road and terrain | Procedural Three.js geometry | Original project code | Included |
| Trees, ridge shapes, rocks and route tokens | Procedural Three.js geometry and instancing | Original project code | Included |
| Audio | No audio asset included | Not applicable | Deferred |
| Skeletal animation / imported GLB | None included | Not applicable | Deferred |

No external GLB model, texture pack, music track, voice recording or skeletal animation clip is bundled or represented as a finished asset. The vehicle meshes and procedural animation are authored directly in the game source. The only runtime dependency is the pinned Three.js 0.170.0 module loaded from jsDelivr.
