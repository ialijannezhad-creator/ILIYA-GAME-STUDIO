import json
import tempfile
import unittest
from pathlib import Path

from tools.asset_optimizer import PROFILES, analyze, recommend


class AssetOptimizerTests(unittest.TestCase):
    def make_model(self, root: Path) -> Path:
        path = root / "sample.gltf"
        document = {
            "asset": {"version": "2.0", "generator": "IGS test"},
            "accessors": [{"count": 30000}, {"count": 90000}],
            "meshes": [{"name": "Dense prop", "primitives": [{"attributes": {"POSITION": 0}, "indices": 1}]}],
            "materials": [], "textures": [], "images": [], "nodes": [], "scenes": [],
            "skins": [], "animations": [], "buffers": [], "bufferViews": []
        }
        path.write_text(json.dumps(document), encoding="utf-8")
        return path

    def test_profiles_exist_and_mobile_low_is_strictest(self):
        self.assertLess(PROFILES["mobile-low"]["triangles"], PROFILES["mobile-mid"]["triangles"])
        self.assertLess(PROFILES["mobile-mid"]["triangles"], PROFILES["desktop"]["triangles"])

    def test_analyzer_flags_dense_mesh_without_modifying_source(self):
        with tempfile.TemporaryDirectory() as temp:
            path = self.make_model(Path(temp))
            original = path.read_bytes()
            report = analyze([path], "mobile-low")
            codes = {item["code"] for item in report["assets"][0]["recommendations"]}
            self.assertIn("TRIANGLE_BUDGET", codes)
            self.assertEqual(path.read_bytes(), original)
            self.assertIn("never modified", " ".join(report["limitations"]))

    def test_within_budget_returns_info_recommendation(self):
        asset = {"summary": {"triangles_estimated": 10, "primitives": 1, "materials": 1},
                 "texture_dimensions": [], "materials": []}
        result = recommend(asset, PROFILES["mobile-low"], "mobile-low")
        self.assertEqual(result[0]["code"], "WITHIN_STATIC_BUDGETS")


if __name__ == "__main__":
    unittest.main()
