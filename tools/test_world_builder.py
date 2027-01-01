from __future__ import annotations
import json
import tempfile
import unittest
from pathlib import Path
from world_builder import WorldConfigError, generate_world, normalize_config

class WorldBuilderTests(unittest.TestCase):
    def test_defaults_and_supported_values(self):
        config=normalize_config({"name":"  Test Forest  ","biome":"forest"})
        self.assertEqual(config["name"],"Test Forest")
        self.assertEqual(config["seed"],41721)
        self.assertEqual(config["terrain"]["segments"],72)
        self.assertTrue(config["route"]["enabled"])
    def test_rejects_unknown_fields(self):
        with self.assertRaisesRegex(WorldConfigError,"Unknown config field"):
            normalize_config({"biom":"desert"})
    def test_rejects_unknown_biome(self):
        with self.assertRaisesRegex(WorldConfigError,"biome must be one of"):
            normalize_config({"biome":"volcano"})
    def test_rejects_out_of_range_geometry(self):
        with self.assertRaisesRegex(WorldConfigError,"terrain.segments"):
            normalize_config({"terrain":{"segments":999}})
    def test_rejects_invalid_route_points(self):
        with self.assertRaisesRegex(WorldConfigError,"route.points"):
            normalize_config({"route":{"points":[[0.2,0.3]]}})
    def test_rejects_non_boolean_water_flag(self):
        with self.assertRaisesRegex(WorldConfigError,"water.enabled"):
            normalize_config({"water":{"enabled":"yes"}})
    def test_generates_runtime_descriptor_preview_and_reports(self):
        with tempfile.TemporaryDirectory() as temporary:
            root=Path(temporary)
            config_file=root/"igs.world.json"
            config_file.write_text(json.dumps({"name":"Canyon QA","biome":"canyon"}),encoding="utf-8")
            output=root/"generated"
            report=generate_world(config_file,output)
            self.assertEqual(report["status"],"passed")
            for filename in ("world.generated.mjs","world.generated.json","preview.html","report.json","report.md"):
                self.assertTrue((output/filename).is_file(),filename)
            module=(output/"world.generated.mjs").read_text(encoding="utf-8")
            for token in ("export function createWorld","InstancedMesh","CatmullRomCurve3","computeVertexNormals"):
                self.assertIn(token,module)
            descriptor=json.loads((output/"world.generated.json").read_text(encoding="utf-8"))
            self.assertEqual(descriptor["schema"],"igs.world.v1")
            self.assertEqual(descriptor["configuration"]["biome"],"canyon")
            preview=(output/"preview.html").read_text(encoding="utf-8")
            self.assertIn("OrbitControls",preview)
            self.assertIn("world.generated.mjs",preview)
    def test_same_seed_generates_identical_runtime_source(self):
        with tempfile.TemporaryDirectory() as temporary:
            root=Path(temporary)
            config_file=root/"igs.world.json"
            config_file.write_text(json.dumps({"seed":991,"biome":"alpine"}),encoding="utf-8")
            first,second=root/"a",root/"b"
            generate_world(config_file,first)
            generate_world(config_file,second)
            self.assertEqual((first/"world.generated.mjs").read_bytes(),(second/"world.generated.mjs").read_bytes())
            self.assertEqual((first/"world.generated.json").read_bytes(),(second/"world.generated.json").read_bytes())

if __name__=="__main__":
    unittest.main()
