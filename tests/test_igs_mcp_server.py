import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import igs_mcp_server as server


class IGSMCPServerTests(unittest.TestCase):
    def test_server_advertises_only_allowlisted_tools(self):
        names = {tool["name"] for tool in server.TOOL_SCHEMAS}
        self.assertEqual(names, set(server.HANDLERS))
        self.assertIn("igs_plan_game_production", names)
        self.assertNotIn("execute_shell", names)
        self.assertNotIn("run_python", names)
        self.assertNotIn("fetch_url", names)

    def test_initialize_negotiates_protocol_and_tools_capability(self):
        response = server.handle_message({
            "jsonrpc": "2.0",
            "id": 7,
            "method": "initialize",
            "params": {"protocolVersion": "2025-03-26"},
        })
        self.assertEqual(response["id"], 7)
        self.assertEqual(response["result"]["protocolVersion"], "2025-03-26")
        self.assertIn("tools", response["result"]["capabilities"])

    def test_tools_list_returns_expected_schemas(self):
        response = server.handle_message({"jsonrpc": "2.0", "id": 8, "method": "tools/list"})
        advertised = {tool["name"] for tool in response["result"]["tools"]}
        self.assertEqual(advertised, set(server.HANDLERS))

    def test_notifications_do_not_receive_responses(self):
        self.assertIsNone(server.handle_message({
            "jsonrpc": "2.0", "method": "notifications/initialized"
        }))

    def test_unknown_tool_is_an_mcp_tool_error(self):
        response = server.handle_message({
            "jsonrpc": "2.0", "id": 9, "method": "tools/call",
            "params": {"name": "not-a-tool", "arguments": {}},
        })
        self.assertTrue(response["result"]["isError"])

    def test_repository_relative_path_rejects_absolute_and_parent_traversal(self):
        with self.assertRaises(server.ToolError):
            server._safe_path(ROOT, "../outside", "test path")
        with self.assertRaises(server.ToolError):
            server._safe_path(ROOT, str(ROOT / "README.md"), "test path")

    def test_repository_relative_path_accepts_current_root(self):
        self.assertEqual(server._safe_path(ROOT, ".", "project path"), ROOT.resolve())

    def test_timeout_is_bounded(self):
        self.assertEqual(server._bounded_timeout(None, 60, 10, 120), 60)
        with self.assertRaises(server.ToolError):
            server._bounded_timeout(9999, 60, 10, 120)
        with self.assertRaises(server.ToolError):
            server._bounded_timeout(True, 60, 10, 120)

    def test_child_environment_does_not_forward_arbitrary_secrets(self):
        with mock.patch.dict(os.environ, {"IGS_TEST_SECRET": "do-not-forward", "PATH": os.environ.get("PATH", "")}, clear=True):
            env = server._child_env()
        self.assertNotIn("IGS_TEST_SECRET", env)
        self.assertIn("PATH", env)
        self.assertEqual(env["PYTHONNOUSERSITE"], "1")

    def test_production_planning_tool_creates_package_inside_workspace(self):
        with tempfile.TemporaryDirectory() as tmp:
            workspace = Path(tmp)
            brief = {
                "title": "MCP Test Game",
                "concept": "A small exploratory 3D game.",
                "genre": "exploration",
                "engine": "web-threejs",
                "core_loop": "Explore landmarks and reach the objective.",
                "features": ["Touch controls", "Clear objective"],
            }
            with mock.patch.object(server, "_project", return_value=workspace):
                result = server._plan_game_production({"project_path": ".", **brief})
            destination = workspace / result["destination_relative"]
            self.assertEqual(result["status"], "prepared")
            self.assertEqual(result["implementation_status"], "pending-copilot-agent")
            self.assertTrue((destination / "production" / "COPILOT_BUILD_TASK.md").is_file())
            self.assertTrue((destination / "project" / "igs.webqa.json").is_file())

    def test_production_planning_tool_refuses_existing_project(self):
        with tempfile.TemporaryDirectory() as tmp:
            workspace = Path(tmp)
            existing = workspace / "games" / "mcp-test-game"
            existing.mkdir(parents=True)
            with mock.patch.object(server, "_project", return_value=workspace):
                with self.assertRaises(server.ToolError):
                    server._plan_game_production({
                        "project_path": ".",
                        "title": "MCP Test Game",
                        "concept": "An exploratory 3D game.",
                        "genre": "exploration",
                        "engine": "web-threejs",
                        "core_loop": "Explore and complete the objective.",
                    })

    def test_tool_call_returns_structured_text(self):
        with mock.patch.object(server, "_toolchain_status", return_value={"status": "ok", "tools": {}}):
            response = server.handle_message({
                "jsonrpc": "2.0", "id": 10, "method": "tools/call",
                "params": {"name": "igs_toolchain_status", "arguments": {}},
            })
        self.assertFalse(response["result"]["isError"])
        self.assertEqual(response["result"]["content"][0]["type"], "text")
        self.assertIn('"status": "ok"', response["result"]["content"][0]["text"])


if __name__ == "__main__":
    unittest.main()
