import tempfile
import unittest
from pathlib import Path
from tools.agent_runtime import workspace_path, write_file, read_file, execute_tool

class AgentRuntimeSafetyTests(unittest.TestCase):
 def setUp(self): self.tmp=tempfile.TemporaryDirectory(); self.root=Path(self.tmp.name)
 def tearDown(self): self.tmp.cleanup()
 def test_rejects_parent_traversal(self):
  with self.assertRaises(ValueError): workspace_path(self.root,"../outside.txt")
 def test_rejects_absolute_path(self):
  with self.assertRaises(ValueError): workspace_path(self.root,str((self.root/"x").resolve()))
 def test_blocks_vendor_folders(self):
  with self.assertRaises(ValueError): workspace_path(self.root,"node_modules/pkg/index.js")
 def test_write_and_read_utf8(self):
  self.assertTrue(write_file(self.root,"src/demo.txt","سلام")["written"])
  self.assertEqual(read_file(self.root,"src/demo.txt")["content"],"سلام")
 def test_write_is_blocked_in_dry_run(self):
  result=execute_tool("write_file",{"path":"x.txt","content":"x"},self.root,False,None)
  self.assertFalse(result["written"]); self.assertFalse((self.root/"x.txt").exists())
 def test_unknown_tool_is_rejected(self):
  with self.assertRaises(ValueError): execute_tool("run_shell",{},self.root,True,None)
if __name__=="__main__": unittest.main()
