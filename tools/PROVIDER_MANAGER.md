# AI Provider Manager (1.33.0)

The provider manager selects one provider preset from `studio/free-llm-providers.json`, emits non-secret environment settings, and can send a minimal live chat-completion health check.

## Commands

```bash
python tools/provider_manager.py list
python tools/provider_manager.py configure --provider groq --model YOUR_CURRENT_MODEL_ID
python tools/provider_manager.py check --provider groq --model YOUR_CURRENT_MODEL_ID
```

The configure command prints shell exports for `IGS_API_BASE_URL` and `IGS_MODEL`. Set `IGS_API_KEY` separately in a private local environment or an appropriately protected secret store. Never paste keys into chat, source files, command history, logs, or Git commits.

The check command reads `IGS_API_KEY` from the environment and sends a short request to the provider's OpenAI-compatible `/chat/completions` endpoint. It reports `reachable` only after receiving a valid completion response. Other statuses distinguish missing configuration, authentication failure, rate limiting, provider errors, and unavailable endpoints. A successful health check does **not** prove that the selected model supports tool calling; the Agent Runtime requires that capability.

## Security and limitations

- Provider IDs and HTTPS base URLs come only from the reviewed local catalog; arbitrary endpoint overrides are not accepted.
- API keys are never printed or persisted by this tool.
- The live check has a 15-second timeout and does not run in CI.
- The upstream directory's free-tier labels are not guarantees of current price, quota, card requirements, geographic eligibility, or age eligibility. Review each provider's current terms. Do not bypass age or account requirements.
- A provider can be reachable while the configured model is unavailable for tool calling or exhausted by quota.
