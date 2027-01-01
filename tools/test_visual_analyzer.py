import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from visual_analyzer import analyze_image, collect_images


class VisualAnalyzerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def test_black_image_triggers_dark_and_low_contrast_warnings(self):
        path = self.root / "black.png"
        Image.new("RGB", (48, 48), (0, 0, 0)).save(path)
        report = analyze_image(path)
        codes = {item["code"] for item in report["findings"]}
        self.assertIn("MOSTLY_DARK", codes)
        self.assertIn("LOW_GRAYSCALE_CONTRAST", codes)
        self.assertEqual(report["dimensions"], {"width": 48, "height": 48})

    def test_varied_image_returns_numeric_visual_metrics(self):
        image = Image.new("RGB", (64, 64))
        pixels = image.load()
        for y in range(64):
            for x in range(64):
                pixels[x, y] = (x * 4, y * 4, ((x + y) % 64) * 4)
        path = self.root / "varied.png"
        image.save(path)
        report = analyze_image(path)
        self.assertGreater(report["metrics"]["grayscale_contrast_stddev_0_255"], 8)
        self.assertIn("mean_hsv_saturation_0_1", report["metrics"])
        self.assertIn("edge_pixel_ratio_threshold_32", report["metrics"])

    def test_collect_images_recursively(self):
        (self.root / "nested").mkdir()
        Image.new("RGB", (12, 12), (30, 40, 50)).save(self.root / "nested" / "sample.png")
        (self.root / "notes.txt").write_text("not an image", encoding="utf-8")
        images = collect_images(self.root)
        self.assertEqual(len(images), 1)
        self.assertEqual(images[0].name, "sample.png")


if __name__ == "__main__":
    unittest.main()
