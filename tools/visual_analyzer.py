#!/usr/bin/env python3
"""Measure basic screenshot properties; does not judge artistic quality."""

from __future__ import annotations
import argparse
import json
import math
import sys
from pathlib import Path
from typing import Any

try:
    from PIL import Image, ImageFilter, ImageStat
except ImportError:
    Image = None
    ImageFilter = None
    ImageStat = None

SUPPORTED = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}


def require_pillow() -> None:
    if Image is None:
        raise RuntimeError(
            "Pillow is required for screenshot analysis. "
            "Install it with: python -m pip install -r tools/requirements-visual.txt"
        )


def entropy_from_image(image: Any) -> float:
    quantized = image.quantize(colors=128, method=Image.Quantize.MEDIANCUT)
    colors = quantized.getcolors(maxcolors=129) or []
    total = sum(count for count, _index in colors)
    if total <= 0:
        return 0.0
    return -sum(
        (count / total) * math.log2(count / total)
        for count, _index in colors
        if count
    )


def analyze_image(image_path: Path, max_side: int = 512) -> dict[str, Any]:
    require_pillow()
    path = Path(image_path)
    with Image.open(path) as opened:
        original_width, original_height = opened.size
        if original_width < 1 or original_height < 1:
            raise ValueError("Image has invalid dimensions.")
        image = opened.convert("RGB")
        image.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)

    sample_width, sample_height = image.size
    pixels = sample_width * sample_height
    gray = image.convert("L")
    gray_stats = ImageStat.Stat(gray)
    brightness = float(gray_stats.mean[0])
    contrast = float(gray_stats.stddev[0])
    gray_histogram = gray.histogram()
    dark_ratio = sum(gray_histogram[:11]) / pixels
    bright_ratio = sum(gray_histogram[245:]) / pixels

    hsv = image.convert("HSV")
    saturation = float(ImageStat.Stat(hsv).mean[1]) / 255.0

    edges = gray.filter(ImageFilter.FIND_EDGES)
    edge_histogram = edges.histogram()
    edge_ratio = sum(edge_histogram[32:]) / pixels
    color_entropy = entropy_from_image(image)

    findings: list[dict[str, str]] = []
    if dark_ratio >= 0.80:
        findings.append({
            "level": "warning",
            "code": "MOSTLY_DARK",
            "message": "At least 80% of sampled pixels are near-black; verify this is an intentional scene or loading state."
        })
    if bright_ratio >= 0.80:
        findings.append({
            "level": "warning",
            "code": "MOSTLY_BRIGHT",
            "message": "At least 80% of sampled pixels are near-white; verify this is an intentional scene or flash."
        })
    if contrast < 8.0:
        findings.append({
            "level": "warning",
            "code": "LOW_GRAYSCALE_CONTRAST",
            "message": "Grayscale standard deviation is below 8; the image has very little luminance variation."
        })

    return {
        "file": path.as_posix(),
        "dimensions": {"width": original_width, "height": original_height},
        "sampled_dimensions": {"width": sample_width, "height": sample_height},
        "sampled_pixels": pixels,
        "file_size_bytes": path.stat().st_size,
        "metrics": {
            "mean_brightness_0_255": round(brightness, 3),
            "grayscale_contrast_stddev_0_255": round(contrast, 3),
            "near_black_pixel_ratio": round(dark_ratio, 5),
            "near_white_pixel_ratio": round(bright_ratio, 5),
            "mean_hsv_saturation_0_1": round(saturation, 5),
            "edge_pixel_ratio_threshold_32": round(edge_ratio, 5),
            "quantized_color_entropy_bits": round(color_entropy, 4)
        },
        "findings": findings
    }


def collect_images(source: Path) -> list[Path]:
    if source.is_file():
        if source.suffix.lower() not in SUPPORTED:
            raise ValueError("Input file is not a supported image.")
        return [source]
    if not source.is_dir():
        raise FileNotFoundError("Input path does not exist or is not a directory.")
    return sorted(
        item for item in source.rglob("*")
        if item.is_file() and item.suffix.lower() in SUPPORTED
    )


def build_markdown(report: dict[str, Any]) -> str:
    lines = [
        "# ILIYA GAME STUDIO — Screenshot Metrics Report",
        "",
        f"- Input: {report['input']}",
        f"- Images analyzed: {len(report['images'])}",
        f"- Warnings: {report['summary']['warnings']}",
        "",
        "> These are image measurements and simple heuristics, not an AI opinion about artistic quality, composition, or lighting correctness.",
        "",
        "## Per-image measurements"
    ]
    for image in report["images"]:
        metrics = image.get("metrics", {})
        lines.extend([
            "",
            f"### {image['file']}",
            f"- Dimensions: {image.get('dimensions', {}).get('width', 'n/a')} × {image.get('dimensions', {}).get('height', 'n/a')}"
        ])
        if metrics:
            lines.extend([
                f"- Mean brightness: {metrics['mean_brightness_0_255']}/255",
                f"- Grayscale contrast (standard deviation): {metrics['grayscale_contrast_stddev_0_255']}",
                f"- Near-black pixels: {metrics['near_black_pixel_ratio'] * 100:.1f}%",
                f"- Near-white pixels: {metrics['near_white_pixel_ratio'] * 100:.1f}%",
                f"- Mean saturation: {metrics['mean_hsv_saturation_0_1']}",
                f"- Edge pixel ratio: {metrics['edge_pixel_ratio_threshold_32'] * 100:.1f}%",
                f"- Quantized color entropy: {metrics['quantized_color_entropy_bits']} bits"
            ])
        for finding in image.get("findings", []):
            lines.append(f"- **{finding['level'].upper()} · {finding['code']}**: {finding['message']}")
        if not image.get("findings"):
            lines.append("- No threshold warnings.")
    return "\n".join(lines) + "\n"


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Measure basic screenshot brightness, contrast, saturation, edges, and color diversity."
    )
    parser.add_argument("--input", required=True, type=Path, help="Image file or directory containing screenshots.")
    parser.add_argument("--output", type=Path, default=Path("artifacts/igs-visual/visual-report.json"))
    parser.add_argument("--max-side", type=int, default=512, help="Maximum analysis dimension; default 512.")
    parser.add_argument("--allow-warnings", action="store_true", help="Return exit code 0 even when heuristic warnings are present.")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        require_pillow()
        if not 32 <= args.max_side <= 4096:
            raise ValueError("--max-side must be between 32 and 4096.")
        source = args.input.expanduser().resolve()
        images = collect_images(source)
        if not images:
            raise ValueError("No supported images were found.")
        results = []
        for image_path in images:
            try:
                results.append(analyze_image(image_path, args.max_side))
            except Exception as exc:
                results.append({
                    "file": image_path.as_posix(),
                    "error": f"{type(exc).__name__}: {exc}",
                    "findings": [{"level": "error", "code": "IMAGE_READ_FAILED", "message": str(exc)}]
                })
        warnings = sum(
            1 for item in results for finding in item.get("findings", [])
            if finding["level"] == "warning"
        )
        errors = sum(
            1 for item in results for finding in item.get("findings", [])
            if finding["level"] == "error"
        )
        report = {
            "input": source.as_posix(),
            "images": results,
            "summary": {"image_count": len(results), "warnings": warnings, "errors": errors},
            "scope": "Pixel-statistics heuristics only; no semantic or artistic judgement."
        }
        output = args.output.expanduser()
        if not output.is_absolute():
            output = Path.cwd() / output
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(report, indent=2), encoding="utf-8")
        markdown_path = output.with_suffix(".md")
        markdown_path.write_text(build_markdown(report), encoding="utf-8")
        print(f"Analyzed {len(results)} image(s). Warnings: {warnings}. Errors: {errors}.")
        print(f"JSON: {output.resolve()}")
        print(f"Markdown: {markdown_path.resolve()}")
        if errors:
            return 2
        return 0 if args.allow_warnings or warnings == 0 else 1
    except Exception as exc:
        print(f"IGS visual analyzer: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
