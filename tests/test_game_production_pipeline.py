from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

from game_production_pipeline import (
    ProductionPipelineError,
    build_task_graph,
    create_production_package,
    slugify,
    validate_brief,
)


def sample(engine: str = "web-threejs", title: str = "Rally Horizon") -> dict:
    return {
        "title": title,
        "concept": "A mobile-first 3D arcade driving game across varied landscapes.",
        "genre": "racing",
        "engine": engine,
        "core_loop": "Drive through a course, avoid obstacles, collect route tokens and reach the finish.",
        "target_platforms": ["android-mobile", "desktop"],
        "target_devices": ["Galaxy A12 class Android phone", "Windows desktop"],
        "camera": "Third-person chase camera",
        "visual_direction": "Stylized 3D rally environments with readable silhouettes.",
        "features": ["Touch steering", "Keyboard steering", "Checkpoints", "Pause and restart"],
        "constraints": ["Mobile-first performance", "No paid external services"],
    }


class GameProductionPipelineTests(unittest.TestCase):
    def test_slugify_ascii_and_non_ascii_titles(self):
        self.assertEqual(slugify("Rally Horizon"), "rally-horizon")
        self.assertRegex(slugify("بازی سه بعدی"), r"^game-[0-9a-f]{8}$")

    def test_brief_validation_and_defaults(self):
        brief = validate_brief(sample())
        self.assertEqual(brief["engine"], "web-threejs")
        self.assertEqual(brief["target_platforms"], ["android-mobile", "desktop"])
        self.assertEqual(brief["slug"], "rally-horizon")

    def test_invalid_engine_and_genre_are_rejected(self):
        bad = sample()
        bad["engine"] = "unknown-engine"
        with self.assertRaisesRegex(ProductionPipelineError, "engine must be one of"):
            validate_brief(bad)
        bad = sample()
        bad["genre"] = "unknown-genre"
        with self.assertRaisesRegex(ProductionPipelineError, "genre must be one of"):
            validate_brief(bad)

    def test_invalid_platform_and_oversized_feature_list_are_rejected(self):
        bad = sample()
        bad["target_platforms"] = ["android-mobile", "quantum-console"]
        with self.assertRaisesRegex(ProductionPipelineError, "target_platforms"):
            validate_brief(bad)
        bad = sample()
        bad["features"] = [f"Feature {i}" for i in range(13)]
        with self.assertRaisesRegex(ProductionPipelineError, "features"):
            validate_brief(bad)

    def test_task_graph_has_dependencies_and_named_specialists(self):
        brief = validate_brief(sample())
        graph = build_task_graph(brief)
        task_ids = {item["id"] for item in graph["tasks"]}
        self.assertEqual(len(task_ids), 9)
        self.assertIn("igs-game-designer", {item["agent"] for item in graph["tasks"]})
        self.assertIn("igs-physics-engineer", {item["agent"] for item in graph["tasks"]})
        self.assertIn("igs-qa-performance-engineer", {item["agent"] for item in graph["tasks"]})
        for item in graph["tasks"]:
            self.assertTrue(set(item["depends_on"]).issubset(task_ids))

    def test_web_package_contains_qa_and_provenance_scaffolding(self):
        with tempfile.TemporaryDirectory() as tmp:
            report = create_production_package(sample(), Path(tmp) / "games")
            destination = Path(report["destination"])
            self.assertEqual(report["status"], "prototype-integrated")
            self.assertEqual(report["implementation_status"], "playable-template-integrated")
            self.assertIn("index.html", report["integrated_example_files"])
            self.assertIn("js/game.js", report["integrated_example_files"])
            self.assertNotIn("game-implementation", report["pending_stages"])
            self.assertTrue((destination / "project" / "index.html").is_file())
            self.assertTrue((destination / "project" / "js" / "game.js").is_file())
            self.assertTrue((destination / "project" / "css" / "style.css").is_file())
            self.assertTrue((destination / "project" / "igs.webqa.json").is_file())
            self.assertTrue((destination / "project" / "package.json").is_file())
            self.assertTrue((destination / "project" / "assets" / "asset-manifest.json").is_file())
            self.assertTrue((destination / "production" / "COPILOT_BUILD_TASK.md").is_file())
            config = json.loads((destination / "project" / "igs.webqa.json").read_text(encoding="utf-8"))
            self.assertTrue(config["requireCanvas"])
            self.assertIn("#igs-start", config["requiredSelectors"])

    def test_godot_package_has_project_main_scene_and_ci_config(self):
        with tempfile.TemporaryDirectory() as tmp:
            report = create_production_package(sample("godot"), Path(tmp))
            project = Path(report["destination"]) / "project"
            self.assertTrue((project / "project.godot").is_file())
            self.assertTrue((project / "scenes" / "main.tscn").is_file())
            self.assertTrue((project / "scripts" / "main.gd").is_file())
            self.assertTrue((project / "igs.godot.json").is_file())
            scene = (project / "scenes" / "main.tscn").read_text(encoding="utf-8")
            self.assertIn("res://scripts/main.gd", scene)

    def test_unity_package_has_detectable_project_markers(self):
        with tempfile.TemporaryDirectory() as tmp:
            report = create_production_package(sample("unity"), Path(tmp))
            project = Path(report["destination"]) / "project"
            self.assertTrue((project / "ProjectSettings" / "ProjectVersion.txt").is_file())
            self.assertTrue((project / "Assets" / "Scripts" / "IGSGameBootstrap.cs").is_file())
            self.assertTrue((project / "Packages" / "manifest.json").is_file())
            self.assertTrue((project / "igs.unity.json").is_file())

    def test_unreal_package_has_descriptor_and_source_module(self):
        with tempfile.TemporaryDirectory() as tmp:
            report = create_production_package(sample("unreal"), Path(tmp))
            project = Path(report["destination"]) / "project"
            descriptor = next(project.glob("*.uproject"))
            data = json.loads(descriptor.read_text(encoding="utf-8"))
            module = data["Modules"][0]["Name"]
            self.assertTrue((project / "Source" / module / (module + ".Build.cs")).is_file())
            self.assertTrue((project / "Source" / (module + ".Target.cs")).is_file())
            self.assertTrue((project / "Source" / module / (module + ".cpp")).is_file())
            self.assertTrue((project / "Source" / (module + ".Target.cs")).is_file())
            self.assertTrue((project / "Source" / (module + "Editor.Target.cs")).is_file())

    def test_existing_destination_is_never_overwritten(self):
        with tempfile.TemporaryDirectory() as tmp:
            workspace = Path(tmp)
            destination = workspace / "rally-horizon"
            destination.mkdir()
            sentinel = destination / "keep.txt"
            sentinel.write_text("keep", encoding="utf-8")
            with self.assertRaisesRegex(ProductionPipelineError, "refusing to overwrite"):
                create_production_package(sample(), workspace)
            self.assertEqual(sentinel.read_text(encoding="utf-8"), "keep")

    def test_generic_scaffold_does_not_claim_gameplay_or_qa_is_complete(self):
        with tempfile.TemporaryDirectory() as tmp:
            report = create_production_package(sample(title="Generic Prototype"), Path(tmp))
            self.assertEqual(report["status"], "prepared")
            self.assertEqual(report["implementation_status"], "pending-copilot-agent")
            self.assertIn("game-implementation", report["pending_stages"])
            package_readme = (Path(report["destination"]) / "README.md").read_text(encoding="utf-8")
            self.assertIn("not yet a completed or playable game", package_readme)
            acceptance = json.loads((Path(report["destination"]) / "production" / "acceptance-checklist.json").read_text(encoding="utf-8"))
            self.assertTrue(all(item["status"] == "pending" for item in acceptance["checks"]))


if __name__ == "__main__":
    unittest.main()
