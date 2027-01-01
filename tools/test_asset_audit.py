import json
import struct
import tempfile
import unittest
from pathlib import Path

from asset_audit import inspect_asset, main


class AssetAuditTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def write_gltf(self, payload, name="sample.gltf"):
        path = self.root / name
        path.write_text(json.dumps(payload), encoding="utf-8")
        return path

    def base_document(self):
        return {
            "asset": {"version": "2.0", "generator": "IGS tests"},
            "accessors": [
                {"componentType": 5126, "count": 4, "type": "VEC3"},
                {"componentType": 5123, "count": 6, "type": "SCALAR"}
            ],
            "meshes": [{"name": "Quad", "primitives": [
                {"attributes": {"POSITION": 0}, "indices": 1, "mode": 4}
            ]}],
            "nodes": [{"mesh": 0}],
            "scenes": [{"nodes": [0]}],
            "scene": 0,
            "materials": [],
            "textures": [],
            "images": [],
            "animations": [],
            "skins": []
        }

    def test_gltf_triangle_counts(self):
        report = inspect_asset(self.write_gltf(self.base_document()), {})
        self.assertEqual(report["summary"]["meshes"], 1)
        self.assertEqual(report["summary"]["vertices_estimated"], 4)
        self.assertEqual(report["summary"]["triangles_estimated"], 2)
        self.assertEqual(report["issues"], [])

    def test_glb_container_json_chunk(self):
        document = self.base_document()
        raw_json = json.dumps(document, separators=(",", ":")).encode("utf-8")
        raw_json += b" " * ((4 - len(raw_json) % 4) % 4)
        total = 12 + 8 + len(raw_json)
        glb = struct.pack("<4sII", b"glTF", 2, total)
        glb += struct.pack("<II", len(raw_json), 0x4E4F534A) + raw_json
        path = self.root / "sample.glb"
        path.write_bytes(glb)
        report = inspect_asset(path, {})
        self.assertEqual(report["asset_version"], "2.0")
        self.assertEqual(report["summary"]["triangles_estimated"], 2)
        self.assertFalse([x for x in report["issues"] if x["severity"] == "error"])

    def test_missing_external_image_is_error(self):
        document = self.base_document()
        document.update({
            "images": [{"uri": "textures/missing.png"}],
            "textures": [{"source": 0}],
            "materials": [{"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}}],
            "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "material": 0}]}]
        })
        report = inspect_asset(self.write_gltf(document), {})
        self.assertIn("RESOURCE_MISSING", [x["code"] for x in report["issues"]])

    def test_path_traversal_is_rejected(self):
        document = self.base_document()
        document["images"] = [{"uri": "../outside.png"}]
        report = inspect_asset(self.write_gltf(document), {})
        self.assertIn("RESOURCE_PATH_ESCAPE", [x["code"] for x in report["issues"]])

    def test_animation_channels_and_skin_budget(self):
        document = self.base_document()
        document["animations"] = [{
            "name": "Walk", "samplers": [{"input": 0, "output": 1}],
            "channels": [{"sampler": 0, "target": {"node": 0, "path": "translation"}}]
        }]
        document["skins"] = [{"joints": [0, 0, 0, 0, 0]}]
        report = inspect_asset(self.write_gltf(document), {"max_joints": 4})
        self.assertEqual(report["summary"]["animations"], 1)
        self.assertEqual(report["summary"]["animation_channels"], 1)
        self.assertEqual(report["summary"]["max_joints_per_skin"], 5)
        self.assertIn("BUDGET_EXCEEDED", [x["code"] for x in report["issues"]])

    def test_malformed_animation_channel_does_not_crash(self):
        document = self.base_document()
        document["animations"] = [{"name": "Broken", "samplers": [], "channels": [None]}]
        report = inspect_asset(self.write_gltf(document), {})
        self.assertIn("ANIMATION_REFERENCE_INVALID", [x["code"] for x in report["issues"]])

    def test_invalid_json_is_reported(self):
        path = self.root / "broken.gltf"
        path.write_text("{not json", encoding="utf-8")
        report = inspect_asset(path, {})
        self.assertIn("GLTF_INVALID_JSON", [x["code"] for x in report["issues"]])


if __name__ == "__main__":
    unittest.main()
