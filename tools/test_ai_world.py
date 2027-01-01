from __future__ import annotations
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from ai_world import WorldConfigError,build_prompt,finalize_proposal,write_prompt

class AIWorldTests(unittest.TestCase):
 def test_prompt_contract_and_file_path(self):
  prompt=build_prompt("Misty alpine valley with a winding route","alpine","mobile",1234)
  self.assertIn("Misty alpine valley",prompt)
  self.assertIn("artifacts/igs-ai-world/ai-world-proposal.json",prompt)
  self.assertIn("Use exactly this biome: alpine",prompt)
  self.assertIn("Do not run shell commands",prompt)
 def test_prompt_rejects_oversized_brief(self):
  with self.assertRaises(WorldConfigError): build_prompt("x"*4001,"auto","mobile",1)
 def test_environment_prompt_writer(self):
  with tempfile.TemporaryDirectory() as tmp:
   output=Path(tmp)/"nested"/"prompt.md"
   env={"IGS_WORLD_BRIEF":"Coastal forest with cliffs","IGS_WORLD_BIOME":"forest","IGS_WORLD_QUALITY":"balanced","IGS_WORLD_SEED":"88"}
   with patch.dict(os.environ,env,clear=False): result=write_prompt(output)
   self.assertEqual(result["status"],"passed")
   self.assertTrue(output.is_file())
   self.assertIn("Coastal forest with cliffs",output.read_text(encoding="utf-8"))
 def test_finalize_overrides_user_choices_and_enforces_mobile_budget(self):
  proposal={"schema_version":1,"name":"Skyline Ridge","seed":999,"biome":"desert","quality":"high",
   "size":{"width":180,"depth":180},"terrain":{"segments":160,"amplitude":12},
   "route":{"enabled":True,"width":7,"points":[[.05,.9],[.3,.7],[.6,.45],[.9,.1]]},
   "vegetation":{"count":900},"rocks":{"count":400},"water":{"enabled":False}}
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);path=root/"proposal.json";path.write_text(json.dumps(proposal),encoding="utf-8")
   report=finalize_proposal(path,root/"out","forest","mobile",77)
   config=json.loads((root/"out"/"igs.world.json").read_text(encoding="utf-8"))
   self.assertEqual((config["biome"],config["quality"],config["seed"]),("forest","mobile",77))
   self.assertEqual(config["terrain"]["segments"],96)
   self.assertEqual(config["vegetation"]["count"],600)
   self.assertEqual(config["rocks"]["count"],250)
   self.assertEqual(len(report["warnings"]),3)
   self.assertTrue((root/"out"/"generated"/"preview.html").is_file())
   self.assertTrue((root/"out"/"ai-world-report.json").is_file())
   self.assertEqual(report["provider"],"GitHub Copilot CLI")
   self.assertEqual(report["model_selection"],"auto")
 def test_auto_biome_keeps_ai_choice(self):
  proposal={"name":"Frozen Lake","biome":"alpine","quality":"high","seed":17,
   "size":{"width":160,"depth":160},"terrain":{"segments":64,"amplitude":8},
   "route":{"enabled":False,"width":7,"points":[[.1,.9],[.4,.5],[.9,.1]]},
   "vegetation":{"count":20},"rocks":{"count":35},"water":{"enabled":True}}
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);path=root/"proposal.json";path.write_text(json.dumps(proposal),encoding="utf-8")
   report=finalize_proposal(path,root/"out","auto","high",123)
   self.assertEqual(report["biome"],"alpine");self.assertEqual(report["seed"],123)
 def test_unknown_keys_are_rejected(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp);path=root/"proposal.json";path.write_text('{"name":"bad","unexpected":true}',encoding="utf-8")
   with self.assertRaisesRegex(WorldConfigError,"Unknown config field"):
    finalize_proposal(path,root/"out","auto","mobile",1)
 def test_missing_and_invalid_json_fail_cleanly(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp)
   with self.assertRaisesRegex(WorldConfigError,"did not create"): finalize_proposal(root/"missing.json",root/"out","auto","mobile",1)
   broken=root/"broken.json";broken.write_text("{invalid",encoding="utf-8")
   with self.assertRaisesRegex(WorldConfigError,"not valid JSON"): finalize_proposal(broken,root/"out","auto","mobile",1)

if __name__=="__main__": unittest.main()
