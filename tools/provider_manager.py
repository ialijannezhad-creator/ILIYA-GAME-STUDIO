#!/usr/bin/env python3
"""Secure provider selection and live health checks for ILIYA GAME STUDIO."""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "studio" / "free-llm-providers.json"
TIMEOUT_SECONDS = 15


def load_providers() -> dict[str, dict[str, Any]]:
    data = json.loads(CATALOG.read_text(encoding="utf-8"))
    providers = data.get("providers")
    if not isinstance(providers, list):
        raise ValueError("Provider catalog has an invalid schema.")
    result: dict[str, dict[str, Any]] = {}
    for item in providers:
        if not isinstance(item, dict) or not isinstance(item.get("id"), str):
            raise ValueError("Provider catalog contains an invalid entry.")
        base = item.get("base_url", "")
        if not isinstance(base, str) or not base.startswith("https://"):
            raise ValueError(f"Provider {item['id']} has a non-HTTPS endpoint.")
        if item["id"] in result:
            raise ValueError("Provider catalog contains duplicate IDs.")
        result[item["id"]] = item
    return result


def select_provider(provider_id: str) -> dict[str, Any]:
    providers = load_providers()
    if provider_id not in providers:
        raise ValueError(f"Unknown provider '{provider_id}'. Use the list command.")
    return providers[provider_id]


def configuration(provider_id: str, model: str) -> str:
    item = select_provider(provider_id)
    model = model.strip()
    if not model or len(model) > 200 or any(ord(c) < 32 for c in model):
        raise ValueError("Provide a valid model ID (1–200 printable characters).")
    return (
        f'export IGS_API_BASE_URL="{item["base_url"]}"\n'
        f'export IGS_MODEL="{model}"\n'
        "# Set IGS_API_KEY privately in your local environment. Never commit it.\n"
        f'# Model documentation: {item.get("models_url", "")}\n'
    )


def check_provider(provider_id: str, model: str, api_key: str | None = None) -> dict[str, Any]:
    item = select_provider(provider_id)
    model = model.strip()
    if not model:
        return {"status": "missing_model", "provider": provider_id,
                "message": "A model ID is required; no network request was made."}
    key = (api_key if api_key is not None else os.environ.get("IGS_API_KEY", "")).strip()
    if not key:
        return {"status": "missing_api_key", "provider": provider_id,
                "message": "IGS_API_KEY is not set; no network request was made."}

    url = item["base_url"].rstrip("/") + "/chat/completions"
    payload = {
        "model": model,
        "messages": [{"role": "user", "content": "Reply with OK."}],
        "max_tokens": 8,
        "temperature": 0,
    }
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + key},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            body = json.loads(response.read(65536).decode("utf-8"))
        if isinstance(body, dict) and isinstance(body.get("choices"), list) and body["choices"]:
            return {"status": "reachable", "provider": provider_id,
                    "model": model, "message": "Valid chat-completion response received."}
        return {"status": "invalid_response", "provider": provider_id,
                "message": "The endpoint responded, but the payload was not a valid chat completion."}
    except urllib.error.HTTPError as exc:
        if exc.code == 401 or exc.code == 403:
            status = "auth_failed"
        elif exc.code == 429:
            status = "rate_limited"
        else:
            status = "provider_error" if exc.code < 500 else "unavailable"
        return {"status": status, "provider": provider_id,
                "http_status": exc.code, "message": "Provider rejected the health-check request."}
    except (urllib.error.URLError, TimeoutError, OSError):
        return {"status": "unavailable", "provider": provider_id,
                "message": "Could not reach the provider within the health-check timeout."}
    except (UnicodeDecodeError, json.JSONDecodeError, ValueError):
        return {"status": "invalid_response", "provider": provider_id,
                "message": "Provider returned an unreadable response."}


def list_providers() -> None:
    for item in load_providers().values():
        tier = "free tier listed upstream; verify current terms" if item.get("free_tier_listed_upstream") else "pricing not verified"
        print(f'{item["id"]:10} {item.get("name", item["id"]):22} {tier}')


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="ILIYA GAME STUDIO AI Provider Manager")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("list", help="List catalogued provider presets")
    configure_cmd = commands.add_parser("configure", help="Print non-secret runtime environment settings")
    configure_cmd.add_argument("--provider", required=True)
    configure_cmd.add_argument("--model", required=True)
    check_cmd = commands.add_parser("check", help="Send a minimal live chat-completion health check")
    check_cmd.add_argument("--provider", required=True)
    check_cmd.add_argument("--model", required=True)
    args = parser.parse_args(argv)
    try:
        if args.command == "list":
            list_providers()
            return 0
        if args.command == "configure":
            print(configuration(args.provider, args.model), end="")
            return 0
        result = check_provider(args.provider, args.model)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0 if result["status"] == "reachable" else 1
    except (ValueError, OSError, json.JSONDecodeError) as exc:
        print(json.dumps({"status": "error", "message": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
