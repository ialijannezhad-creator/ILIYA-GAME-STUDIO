import json, sys, tempfile, unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"tools"))
import studio_runtime as runtime

class StudioRuntimeTests(unittest.TestCase):
    def test_exact_catalog_sizes_and_unique_ids(self):
        roles=runtime.load(runtime.REGISTRY)["roles"]
        skills=runtime.load(runtime.SKILLS)["skills"]
        self.assertEqual(len(roles),49)
        self.assertEqual(len({r["id"] for r in roles}),49)
        self.assertEqual(len(skills),75)
        self.assertEqual(len({s["id"] for s in skills}),75)
    def test_four_engine_adapters_are_defined(self):
        engines=runtime.load(runtime.ENGINES)["engines"]
        self.assertEqual({e["id"] for e in engines},{"web","godot","unity","unreal"})
    def test_router_is_deterministic_and_engine_aware(self):
        a=runtime.route_task("Godot GDScript specialist scene scripting", "godot")
        b=runtime.route_task("Godot GDScript specialist scene scripting", "godot")
        self.assertEqual(a,b)
        registry={r["id"]:r for r in runtime.load(runtime.REGISTRY)["roles"]}\n        self.assertTrue(all("godot" in registry[x["role_id"]]["engines"] for x in a))
    def test_unknown_task_falls_back_to_producer(self):
        result=runtime.route_task("xyzzy qqqv zzz")
        self.assertEqual(result[0]["role_id"],"producer")
    def test_task_board_add_and_update(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            item=runtime.add_task(root,"Fix controller","gameplay player controller", "high")
            self.assertEqual(item["status"],"todo")
            tasks=runtime.read_tasks(root); tasks[0]["status"]="done"; runtime.write_tasks(root,tasks)
            self.assertEqual(runtime.read_tasks(root)[0]["status"],"done")
    def test_web_audit_finds_missing_reference(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); (root/"index.html").write_text('<script src="./missing.js"></script>')
            result=runtime.html_audit(root)
            self.assertEqual(result["findings"][0]["code"],"WEB_ASSET_MISSING")

if __name__=="__main__": unittest.main()
