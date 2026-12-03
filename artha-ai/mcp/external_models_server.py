"""Antigravity MCP Server exposing external LLM providers (AgentRouter, Groq, Gemini, Inception, OpenRouter, Cloudflare).

Reads API keys dynamically from environment variables or `artha-ai/.env` at runtime
so no secrets are stored in this file or `mcp_config.json`.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import urllib.error
import urllib.request

from mcp.server.mcpserver import MCPServer

mcp = MCPServer(
    name="external-models",
    instructions=(
        "Call external LLM providers (AgentRouter gpt-6.2-sol and deepseek-v4.1-flash, "
        "Groq, InceptionLabs, Google Gemini, OpenRouter, Cloudflare Workers AI) "
        "alongside Antigravity's active Gemini model."
    ),
)

_PROJECT_ENV = Path(__file__).resolve().parents[1] / ".env"
_AGENTROUTER_HEADERS = {
    "X-Title": "Bullseye",
    "User-Agent": "Claude-Desktop/1.0.0",
    "Content-Type": "application/json",
}


def _load_env_map() -> dict[str, str]:
    merged: dict[str, str] = {}
    if _PROJECT_ENV.is_file():
        for raw in _PROJECT_ENV.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k and v:
                merged[k] = v
    # Process environment overrides .env
    for k, v in os.environ.items():
        if v:
            merged[k] = v
    return merged


def _usable(val: str | None) -> bool:
    return bool(val and val.strip() and not val.strip().startswith("your-"))


def _split_keys(*values: str | None) -> list[str]:
    out: list[str] = []
    for val in values:
        if not val:
            continue
        for part in val.split(","):
            s = part.strip()
            if _usable(s) and s not in out:
                out.append(s)
    return out


def _http_json(url: str, payload: dict, headers: dict[str, str], timeout: int = 60) -> dict:
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:500]
        raise RuntimeError(f"HTTP {exc.code} from {url}: {detail}") from exc


def _extract_responses_text(data: dict) -> str:
    if data.get("output_text"):
        return str(data["output_text"]).strip()
    parts: list[str] = []
    for item in data.get("output") or []:
        if not isinstance(item, dict):
            continue
        for block in item.get("content") or []:
            if isinstance(block, dict) and block.get("text"):
                parts.append(str(block["text"]))
    return "\n".join(parts).strip()


def _call_agentrouter(
    prompt: str,
    model: str,
    system_prompt: str = "",
    temperature: float = 0.2,
    max_tokens: int = 2048,
    reasoning_effort: str = "",
) -> str:
    env = _load_env_map()
    keys = _split_keys(env.get("AGENTROUTER_API_KEY"), env.get("AGENTROUTER_BACKUP_KEYS"))
    if not keys:
        raise RuntimeError("No AGENTROUTER_API_KEY configured in environment or artha-ai/.env")
    base = (env.get("AGENTROUTER_BASE_URL") or "https://agentrouter.org/v1").rstrip("/")
    chosen = (model or env.get("AGENTROUTER_MODEL") or "deepseek-v4.1-flash").strip()

    use_responses = "sol" in chosen.lower() or chosen.lower().startswith("gpt-6")
    last_err: Exception | None = None
    for key in keys:
        headers = {**_AGENTROUTER_HEADERS, "Authorization": f"Bearer {key}"}
        try:
            if use_responses:
                payload: dict = {"model": chosen, "input": prompt, "max_output_tokens": max_tokens}
                if system_prompt:
                    payload["instructions"] = system_prompt
                if reasoning_effort:
                    payload["reasoning"] = {"effort": reasoning_effort}
                data = _http_json(f"{base}/responses", payload, headers, timeout=90)
                text = _extract_responses_text(data)
                if not text:
                    raise RuntimeError(f"Empty /v1/responses output from {chosen}")
                return text

            msgs = []
            if system_prompt:
                msgs.append({"role": "system", "content": system_prompt})
            msgs.append({"role": "user", "content": prompt})
            payload = {
                "model": chosen,
                "messages": msgs,
                "temperature": temperature,
                "max_tokens": max_tokens,
            }
            data = _http_json(f"{base}/chat/completions", payload, headers, timeout=90)
            choices = data.get("choices") or []
            if not choices:
                raise RuntimeError(f"Empty choices from {chosen}: {data}")
            return str((choices[0].get("message") or {}).get("content") or "").strip()
        except Exception as exc:
            last_err = exc
    raise RuntimeError(f"AgentRouter failed ({chosen}): {last_err}")


def _call_openai_compat(
    base_url: str,
    keys: list[str],
    model: str,
    prompt: str,
    system_prompt: str = "",
    temperature: float = 0.2,
    max_tokens: int = 2048,
    extra_headers: dict[str, str] | None = None,
) -> str:
    if not keys:
        raise RuntimeError(f"No API keys configured for {base_url}")
    msgs = []
    if system_prompt:
        msgs.append({"role": "system", "content": system_prompt})
    msgs.append({"role": "user", "content": prompt})
    last_err: Exception | None = None
    for key in keys:
        headers = {
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "User-Agent": "ArthaExternalMCP/1.0",
            **(extra_headers or {}),
        }
        try:
            data = _http_json(
                f"{base_url.rstrip('/')}/chat/completions",
                {"model": model, "messages": msgs, "temperature": temperature, "max_tokens": max_tokens},
                headers,
                timeout=90,
            )
            choices = data.get("choices") or []
            if not choices:
                raise RuntimeError(f"Empty response from {model}: {data}")
            return str((choices[0].get("message") or {}).get("content") or "").strip()
        except Exception as exc:
            last_err = exc
    raise RuntimeError(f"Provider call failed ({model}): {last_err}")


def _call_gemini(prompt: str, model: str, system_prompt: str = "", temperature: float = 0.2, max_tokens: int = 2048) -> str:
    env = _load_env_map()
    keys = _split_keys(env.get("GEMINI_API_KEY"), env.get("GEMINI_BACKUP_KEYS"))
    if not keys:
        raise RuntimeError("No GEMINI_API_KEY configured")
    chosen = (model or env.get("GEMINI_MODEL") or "gemini-flash-lite-latest").strip()
    payload: dict = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": temperature, "maxOutputTokens": max_tokens},
    }
    if system_prompt:
        payload["systemInstruction"] = {"parts": [{"text": system_prompt}]}
    last_err: Exception | None = None
    for key in keys:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{chosen}:generateContent?key={key}"
        try:
            data = _http_json(url, payload, {"Content-Type": "application/json"}, timeout=90)
            cands = data.get("candidates") or []
            parts = ((cands[0].get("content") or {}).get("parts") or []) if cands else []
            text = "".join(str(p.get("text") or "") for p in parts).strip()
            if not text:
                raise RuntimeError(f"Empty Gemini output: {data}")
            return text
        except Exception as exc:
            last_err = exc
    raise RuntimeError(f"Gemini failed ({chosen}): {last_err}")


@mcp.tool()
def list_external_models() -> str:
    """List configured external LLM providers, key counts, and available models."""
    env = _load_env_map()
    catalog = {
        "agentrouter": {
            "configured_keys": len(_split_keys(env.get("AGENTROUTER_API_KEY"), env.get("AGENTROUTER_BACKUP_KEYS"))),
            "base_url": env.get("AGENTROUTER_BASE_URL") or "https://agentrouter.org/v1",
            "models": ["gpt-6.2-sol (/v1/responses)", "deepseek-v4.1-flash (/v1/chat/completions)"],
        },
        "groq": {
            "configured_keys": len(_split_keys(env.get("GROQ_API_KEYS"))),
            "models": [
                env.get("GROQ_MODEL") or "openai/gpt-oss-120b",
                env.get("GROQ_MODEL_FAST") or "openai/gpt-oss-20b",
            ],
        },
        "inception": {
            "configured_keys": len(_split_keys(env.get("INCEPTION_API_KEYS"))),
            "models": [env.get("INCEPTION_MODEL") or "mercury-3", env.get("INCEPTION_MODEL_FALLBACK") or "mercury-2.5"],
        },
        "gemini": {
            "configured_keys": len(_split_keys(env.get("GEMINI_API_KEY"), env.get("GEMINI_BACKUP_KEYS"))),
            "models": [env.get("GEMINI_MODEL") or "gemini-flash-lite-latest"],
        },
        "openrouter": {
            "configured_keys": len(_split_keys(env.get("OPENROUTER_API_KEY"), env.get("OPENROUTER_API_KEY_BACKUP"))),
            "models": _split_keys(env.get("OPENROUTER_MODEL"), env.get("OPENROUTER_FALLBACK_MODELS")),
        },
        "cloudflare": {
            "configured_endpoints": len(_split_keys(env.get("CLOUDFLARE_WORKERS_URLS") or "https://free-llm-api.anuj-keshari.workers.dev/v1,https://free-llm-api.stardust108.workers.dev/v1")),
            "models": [env.get("CLOUDFLARE_MODEL") or "@cf/meta/llama-3.1-8b-instruct-fast"],
        },
    }
    return json.dumps(catalog, indent=2)


@mcp.tool()
def ask_gpt_sol(prompt: str, system_prompt: str = "", reasoning_effort: str = "") -> str:
    """Query OpenAI GPT-6.2-Sol via AgentRouter (/v1/responses) using configured AgentRouter keys."""
    return _call_agentrouter(
        prompt=prompt,
        model="gpt-6.2-sol",
        system_prompt=system_prompt,
        reasoning_effort=reasoning_effort,
    )


@mcp.tool()
def ask_deepseek(prompt: str, system_prompt: str = "", temperature: float = 0.2, max_tokens: int = 2048) -> str:
    """Query DeepSeek V4.1 Flash via AgentRouter (/v1/chat/completions)."""
    return _call_agentrouter(
        prompt=prompt,
        model="deepseek-v4.1-flash",
        system_prompt=system_prompt,
        temperature=temperature,
        max_tokens=max_tokens,
    )


@mcp.tool()
def ask_external_model(
    prompt: str,
    provider: str = "agentrouter",
    model: str = "",
    system_prompt: str = "",
    temperature: float = 0.2,
    max_tokens: int = 2048,
) -> str:
    """Query any configured external LLM provider ('agentrouter', 'groq', 'inception', 'gemini', 'openrouter', 'cloudflare')."""
    env = _load_env_map()
    p = (provider or "agentrouter").strip().lower()

    if p == "agentrouter":
        return _call_agentrouter(prompt, model or "deepseek-v4.1-flash", system_prompt, temperature, max_tokens)
    if p == "groq":
        return _call_openai_compat(
            env.get("GROQ_BASE_URL") or "https://api.groq.com/openai/v1",
            _split_keys(env.get("GROQ_API_KEYS")),
            model or env.get("GROQ_MODEL") or "openai/gpt-oss-120b",
            prompt, system_prompt, temperature, max_tokens,
        )
    if p == "inception":
        return _call_openai_compat(
            env.get("INCEPTION_BASE_URL") or "https://api.inceptionlabs.ai/v1",
            _split_keys(env.get("INCEPTION_API_KEYS")),
            model or env.get("INCEPTION_MODEL_FALLBACK") or "mercury-2.5",
            prompt, system_prompt, temperature, max_tokens,
        )
    if p == "gemini":
        return _call_gemini(prompt, model, system_prompt, temperature, max_tokens)
    if p == "openrouter":
        return _call_openai_compat(
            env.get("OPENROUTER_BASE_URL") or "https://openrouter.ai/api/v1",
            _split_keys(env.get("OPENROUTER_API_KEY"), env.get("OPENROUTER_API_KEY_BACKUP")),
            model or env.get("OPENROUTER_MODEL") or "google/gemma-4-31b-it:free",
            prompt, system_prompt, temperature, max_tokens,
            extra_headers={"X-Title": "ArthaExternalMCP"},
        )
    if p == "cloudflare":
        urls = _split_keys(env.get("CLOUDFLARE_WORKERS_URLS") or "https://free-llm-api.anuj-keshari.workers.dev/v1,https://free-llm-api.stardust108.workers.dev/v1")
        if not urls:
            raise RuntimeError("No Cloudflare Workers AI URLs configured")
        return _call_openai_compat(
            urls[0],
            ["dummy_cf_key"],
            model or env.get("CLOUDFLARE_MODEL") or "@cf/meta/llama-3.1-8b-instruct-fast",
            prompt, system_prompt, temperature, max_tokens,
        )
    raise ValueError(f"Unsupported provider '{provider}'. Choose one of: agentrouter, groq, inception, gemini, openrouter, cloudflare.")


if __name__ == "__main__":
    mcp.run(transport="stdio")
