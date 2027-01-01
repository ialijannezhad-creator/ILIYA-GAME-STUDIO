#!/usr/bin/env python3
"""Select an upstream free-LLM provider preset for ILIYA GAME STUDIO."""
from __future__ import annotations
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "studio" / "free-llm-providers.json"


def load_catalog():
    data = json.loads(CATALOG.read_text(encoding="utf-8"))
    return {item["id"]: item for item in data["providers"]}


def list_providers():
    for item in load_catalog().values():
        card = "card status: verify" if item["payment_card_listed_upstream"] else "upstream lists no card"
        print(f'{item["id"]:10} {item["name"]:20} {card}; tool calling: {item["tool_calling"]}')


def configure(provider_id: str, model: str) -> str:
    providers = load_catalog()
    if provider_id not in providers:
        raise ValueError(f"Unknown provider: {provider_id}. Run list to see available presets.")
    if not model.strip():
        raise ValueError("A current model ID from the provider's official model list is required.")
    item = providers[provider_id]
    # Emit only non-secret settings. The user supplies IGS_API_KEY privately.
    return (
        f'export IGS_API_BASE_URL="{item["base_url"]}"\n'
        f'export IGS_MODEL="{model.strip()}"\n'
        '# Set IGS_API_KEY privately; never paste it into source files or GitHub.\n'
        f'# Verify tool-calling support for this exact model: {item["models_url"]}\n'
    )


def main():
    parser = argparse.ArgumentParser(description="Free LLM provider presets for ILIYA GAME STUDIO")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("list", help="List provider presets")
    show = sub.add_parser("configure", help="Print non-secret environment settings")
    show.add_argument("--provider", required=True)
    show.add_argument("--model", required=True)
    args = parser.parse_args()
    if args.command == "list":
        list_providers()
    else:
        print(configure(args.provider, args.model), end="")


if __name__ == "__main__":
    main()
