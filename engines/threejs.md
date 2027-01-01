# Three.js Guide

Best for browser-based 3D games, standalone HTML/WebGL projects, and static hosting.

Separate scene setup, gameplay, input, audio, UI, and asset loading. Use delta-time-aware movement, instance repeated objects where useful, dispose resources when unloading scenes, and use appropriately sized textures.

Set color management and tone mapping intentionally. Use plausible materials and deliberate lighting. Treat shadows as a budget; provide lower-cost reflection and post-processing fallbacks. Use LODs and visibility management for large worlds.

For mobile, support touch and responsive UI, limit transparent overdraw, test on actual devices, and handle resize and WebGL context loss.
