import unittest
from pathlib import Path

from tools.lod_processor import build_command, output_name, parse_ratios


class LODProcessorTests(unittest.TestCase):
    def test_ratios_are_sorted_high_to_low(self):
        self.assertEqual(parse_ratios("0.25, 0.5"), [0.5, 0.25])

    def test_rejects_invalid_and_duplicate_ratios(self):
        for value in ("", "1.0", "0", "-0.2", "0.5,0.5", "abc"):
            with self.subTest(value=value):
                with self.assertRaises(Exception):
                    parse_ratios(value)

    def test_output_names_are_stable(self):
        self.assertEqual(output_name(Path("vehicle.glb"), 0.25), "vehicle_LOD25.glb")

    def test_command_invokes_blender_worker(self):
        command = build_command("blender", Path("worker.py"), Path("car.glb"), Path("out"), [0.5, 0.25])
        self.assertEqual(command[:3], ["blender", "--background", "--factory-startup"])
        self.assertIn("worker.py", command)
        self.assertIn("--ratios", command)
        self.assertIn("0.5,0.25", command)


if __name__ == "__main__":
    unittest.main()
