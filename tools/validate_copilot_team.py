#!/usr/bin/env python3
"""Validate ILIYA GAME STUDIO's GitHub Copilot custom-agent team."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

REQUIRED_MCP_TOOLS = {
    "igs-producer-director": {
        "igs_toolchain_status", "igs_project_audit", "igs_asset_audit",
        "igs_generate_demo_vehicle", "igs_plan_game_production", "igs_web_qa", "igs_godot_validate",
        "igs_unity_validate", "igs_unreal_automation_test",
    },
    "igs-3d-art-pipeline": {"igs_toolchain_status", "igs_asset_audit", "igs_generate_demo_vehicle"},
    "igs-technical-director": {"igs_toolchain_status", "igs_project_audit"},
    "igs-rendering-specialist": {"igs_toolchain_status", "igs_asset_audit", "igs_web_qa"},
    "igs-qa-performance-engineer": {
        "igs_toolchain_status", "igs_project_audit", "igs_asset_audit",
        "igs_web_qa", "igs_godot_validate", "igs_unity_validate",
        "igs_unreal_automation_test",
    },
}

EXPECTED_AGENTS = {
    "igs-producer-director",
    "igs-game-designer",
    "igs-technical-director",
    "igs-physics-engineer",
    "igs-gameplay-engineer",
    "igs-3d-art-pipeline",
    "igs-animation-engineer",
    "igs-rendering-specialist",
    "igs-world-level-designer",
    "igs-audio-designer",
    "igs-qa-performance-engineer",
}


def parse_agent(path: Path) -> tuple[dict[str, object], str]:
    text = path.read_text(encoding="utf-8")
    if not text.startswith("---\n"):
        raise ValueError(f"{path}: YAML frontmatter must start the file")
    parts = text.split("---", 2)
    if len(parts) != 3:
        raise ValueError(f"{path}: malformed YAML frontmatter")
    frontmatter, body = parts[1], parts[2].strip()
    fields: dict[str, object] = {}
    for key in ("name", "description", "target"):
        match = re.search(rf"^{key}:\s*(.+)$", frontmatter, re.MULTILINE)
        if not match:
            raise ValueError(f"{path}: missing {key}")
        fields[key] = match.group(1).strip().strip('"').strip("'")
    tools_match = re.search(r"^tools:\s*(\[.*\])\s*$", frontmatter, re.MULTILINE)
    if not tools_match:
        raise ValueError(f"{path}: tools must be a JSON-compatible YAML list")
    try:
        tools = json.loads(tools_match.group(1))
    except json.JSONDecodeError as exc:
        raise ValueError(f"{path}: invalid tools list: {exc}") from exc
    if not isinstance(tools, list) or not all(isinstance(item, str) for item in tools):
        raise ValueError(f"{path}: tools must be a list of strings")
    fields["tools"] = tools
    if len(body) < 200:
        raise ValueError(f"{path}: agent instructions are unexpectedly short")
    return fields, body


def validate_repo(root: Path) -> list[str]:
    errors: list[str] = []
    agent_dir = root / ".github" / "agents"
    if not agent_dir.is_dir():
        return ["missing .github/agents directory"]
    files = sorted(agent_dir.glob("*.agent.md"))
    ids = {path.name.removesuffix(".agent.md") for path in files}
    if ids != EXPECTED_AGENTS:
        errors.append(
            "agent profile set mismatch: "
            f"expected {sorted(EXPECTED_AGENTS)}, found {sorted(ids)}"
        )
    names: set[str] = set()
    for path in files:
        try:
            fields, _ = parse_agent(path)
            agent_id = path.name.removesuffix(".agent.md")
            if fields["target"] != "github-copilot":
                errors.append(f"{path}: target must be github-copilot")
            if fields["name"] in names:
                errors.append(f"{path}: duplicate agent name {fields['name']}")
            names.add(str(fields["name"]))
            tools = set(fields["tools"])
            if not {"read", "search", "edit", "execute"}.issubset(tools):
                errors.append(f"{path}: missing one or more core tool aliases")
            if agent_id == "igs-producer-director" and "agent" not in tools:
                errors.append(f"{path}: producer-director must have agent delegation")
            if agent_id != "igs-producer-director" and "agent" in tools:
                errors.append(f"{path}: only producer-director may delegate")
            if agent_id in REQUIRED_MCP_TOOLS:
                required_names = {
                    f"igs-production-toolchain/{name}"
                    for name in REQUIRED_MCP_TOOLS[agent_id]
                }
                missing_tools = required_names - tools
                if missing_tools:
                    errors.append(f"{path}: missing MCP tools {sorted(missing_tools)}")
                source = path.read_text(encoding="utf-8").split("---", 2)[1]
                for required_text in (
                    "mcp-servers:",
                    "igs-production-toolchain:",
                    "type: local",
                    "command: python3",
                    'args: ["tools/igs_mcp_server.py"]',
                ):
                    if required_text not in source:
                        errors.append(f"{path}: missing MCP configuration item {required_text!r}")
        except (OSError, ValueError) as exc:
            errors.append(str(exc))
    instructions = root / ".github" / "copilot-instructions.md"
    if not instructions.is_file():
        errors.append("missing .github/copilot-instructions.md")
    guide = root / "tools" / "COPILOT_TEAM.md"
    if not guide.is_file():
        errors.append("missing tools/COPILOT_TEAM.md")
    for required_file in (
        root / "tools" / "igs_mcp_server.py",
        root / "tools" / "IGS_MCP_TOOLCHAIN.md",
        root / "tools" / "blender" / "generate_rally_vehicle.py",
        root / "tests" / "test_igs_mcp_server.py",
        root / ".github" / "workflows" / "igs-3d-asset-pipeline.yml",
        root / "tools" / "game_production_pipeline.py",
        root / "tests" / "test_game_production_pipeline.py",
        root / "tests" / "test_igs_mcp_server.py",
        root / ".github" / "workflows" / "igs-game-production-pipeline.yml",
    ):
        if not required_file.is_file():
            errors.append(f"missing production toolchain file: {required_file.relative_to(root)}")
    return errors


def main() -> int:
    root = Path(__file__).resolve().parents[1]
    errors = validate_repo(root)
    if errors:
        for error in errors:
            print(f"ERROR: {error}")
        return 1
    print(f"OK: {len(EXPECTED_AGENTS)} Copilot custom-agent profiles validated.")
    print("OK: producer delegation boundary and repository instructions validated.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
