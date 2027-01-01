import json
import tempfile
import unittest
from pathlib import Path

from tools.asset_pipeline import process_library, safe_asset_path


class AssetPipelineTests(unittest.TestCase):
    def test_rejects_path_escape(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "library"
            root.mkdir()
            self.assertIsNone(safe_asset_path(root, "../outside.glb"))

    def test_empty_library_is_a_valid_empty_state(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "library"
            root.mkdir()
            manifest = root / "asset-manifest.json"
            manifest.write_text(json.dumps({"schema_version": 1, "assets": []}), encoding="utf-8")
            report = process_library(root, manifest, {})
            self.assertEqual(report["status"], "empty-library")
            self.assertEqual(report["errors"], 0)

    def test_unregistered_model_is_blocked(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "library"
            root.mkdir()
            (root / "orphan.glb").write_bytes(b"not-a-real-glb")
            manifest = root / "asset-manifest.json"
            manifest.write_text(json.dumps({"schema_version": 1, "assets": []}), encoding="utf-8")
            report = process_library(root, manifest, {})
            self.assertEqual(report["status"], "blocked")
            self.assertIn("ASSET_UNREGISTERED", {item["code"] for item in report["issues"]})

    def test_requires_explicit_redistribution_approval(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "library"
            root.mkdir()
            # A malformed model is sufficient here: metadata policy is checked before the structural audit.
            model = root / "model.glb"
            model.write_bytes(b"bad")
            manifest = root / "asset-manifest.json"
            manifest.write_text(json.dumps({
                "schema_version": 1,
                "assets": [{
                    "path": "model.glb", "creator": "Example", "source_url": "https://example.invalid/model",
                    "license": "Unknown", "intended_role": "test prop", "redistribution_approved": False
                }]
            }), encoding="utf-8")
            report = process_library(root, manifest, {})
            self.assertIn("REDISTRIBUTION_NOT_APPROVED", {item["code"] for item in report["issues"]})


if __name__ == "__main__":
    unittest.main()
