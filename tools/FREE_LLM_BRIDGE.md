# Free LLM Provider Bridge

ILIYA GAME STUDIO 1.32.0 adds a provider-preset bridge based on the public
[freellms/awesome-freellm-apis](https://github.com/freellms/awesome-freellm-apis)
directory.

## What is connected

- The studio contains a small provider-preset catalog for Groq, Google Gemini,
  Cerebras, and Z AI.
- The bridge prints the non-secret environment settings expected by the existing
  Agent Runtime (base URL and exact model ID).
- The Agent Runtime remains the executor; this does not install Claude Code or
  automatically create provider accounts or API keys.
- The upstream directory is the source for free-tier and payment-card indicators.
  Those details can change and must be checked against current provider terms.

## Important compatibility distinction

The IGS Agent Runtime uses an OpenAI-compatible Chat Completions request with
function/tool calling. A provider having an OpenAI-compatible URL does not
guarantee that every model supports tool calling or the exact request schema.
Check the selected model's current documentation before use. The runtime reports
provider errors; CI does not make live API calls.

Claude Code is a separate client and expects an Anthropic-compatible API. The
upstream FreeLLMs README's Claude Code example uses OpenRouter and explicitly
notes a USD 10 top-up for Anthropic models. That route should not be described
as a zero-cost Claude Code setup. The free OpenAI-compatible presets in this
catalog are intended for the IGS Agent Runtime, not as a drop-in Claude Code
backend.

## Commands

List presets:

    python tools/free_llm_bridge.py list

Print non-secret settings (replace MODEL_ID with a current model ID from the
provider's official model documentation):

    python tools/free_llm_bridge.py configure --provider groq --model MODEL_ID

The command prints IGS_API_BASE_URL and IGS_MODEL. Set IGS_API_KEY privately
in the shell or an approved secret manager. Never put API keys in source code,
command history, screenshots, chat messages, or a public GitHub repository.
Do not commit .env files.

Then run the existing agent runtime:

    python tools/agent_runtime.py run --project /path/to/game --task "Review the project" --engine web

Writes remain disabled unless --apply is explicitly supplied. Review every
change before using it.

## Provider preset fields

See studio/free-llm-providers.json. The catalog intentionally does not store
API keys or assume a default model ID.
