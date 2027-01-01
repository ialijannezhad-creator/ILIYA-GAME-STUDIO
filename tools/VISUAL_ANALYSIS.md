# IGS Visual Metrics and Browser Performance

IGS has two complementary analysis layers:

1. Browser performance sampling in `tools/web_qa.mjs`.
2. Screenshot pixel metrics in `tools/visual_analyzer.py`.

Neither is an AI art critic. Metrics are evidence to help a developer investigate, not automatic proof that a scene is good or bad.

## 1. Browser performance sampling

Browser QA samples requestAnimationFrame intervals after the page settles. Each configured viewport receives:
- Average observed browser FPS during the sample.
- Mean, 95th-percentile, and maximum frame interval.
- Counts of frames taking more than 50 ms and 100 ms.
- Long-task count and total duration when the browser supports the Long Tasks API.
- Resource count and browser-reported transfer bytes.
- Basic Navigation Timing values.

Configure these fields in `igs.webqa.json`:

```json
{
  "capturePerformance": true,
  "performanceSampleMs": 2500,
  "performanceWarningFps": 30
}
```

The FPS threshold produces a warning, not a claim about a physical phone. Headless Chromium and mobile viewport emulation do not reproduce the GPU, browser, power management, thermals, or touch latency of a specific Android device. Cached and cross-origin resources may report zero transfer bytes.

Run the browser smoke test as documented in [WEB_QA.md](WEB_QA.md). Performance samples are included in report.json and report.md.

## 2. Screenshot pixel metrics

Install the optional Pillow dependency:

```bash
python -m pip install -r tools/requirements-visual.txt
```

Analyze the screenshots produced by browser QA:

```bash
python tools/visual_analyzer.py --input artifacts/igs-web-qa --output artifacts/igs-visual/visual-report.json
```

The analyzer reports:
- Image dimensions and file size.
- Mean luminance/brightness and grayscale contrast.
- Proportion of near-black and near-white pixels.
- Average HSV saturation.
- Edge-pixel ratio at a documented threshold.
- Quantized color entropy as a coarse measure of color diversity.

It raises simple warnings for extremely dark, extremely bright, or very low-contrast images. Those states may be intentional, for example a night scene, a loading screen, or a white menu. Review the screenshot before acting on a warning.

Exit codes: 0 when no warnings are found (or when `--allow-warnings` is used), 1 when heuristic warnings exist, and 2 for input/dependency/image errors.

## Interpretation

These metrics cannot identify whether a shadow is physically correct, whether a material looks realistic, whether a composition is attractive, or whether an animation is smooth by human judgement. Pixel metrics can point to an empty/flat/overexposed capture, but scene-specific visual review remains necessary.

## Evidence levels

- Browser FPS = desktop/headless browser sampling unless explicitly measured elsewhere.
- Screenshot metrics = pixel statistics, not semantic understanding.
- Physical-device performance = measure on the actual device and document the test conditions.
- Artistic judgement = review actual screenshots/video against the visual brief.
