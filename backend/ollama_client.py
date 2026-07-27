"""
Real Ollama LLM integration — every call here is a genuine HTTP request to a
local Ollama server. Nothing in this module fabricates a response: failures
raise exceptions (LLMError / LLMTimeout / LLMConnectionError) instead of
swallowing them into a string, so callers — specifically the self-healing
retry logic in agents/pipeline.py — can react to real failure modes.
"""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Optional

import httpx

OLLAMA_BASE = "http://localhost:11434"
# Qwen3-VL is a single unified model family for both text reasoning and
# vision. Two sizes, both real, right-sized per task — not a quality cut:
# the 4B does every call that requires actual clinical judgment (triage,
# diagnosis, vision, prescribing, discharge planning); the 2B does the
# logistics narration (EMS pre-alerts, registration confirmations, bed
# assignment notes) that used to be free-standing f-strings before every
# agent was made to call a real model. Same principle as a real hospital
# not paging a cardiologist to confirm a bed number.
DEFAULT_TEXT_MODEL = "qwen3-vl:4b-instruct"
FAST_TEXT_MODEL = "qwen3-vl:2b-instruct"
DEFAULT_VISION_MODEL = "qwen3-vl:4b-instruct"


class LLMError(RuntimeError):
    """Ollama reached but returned an error / bad response."""


class LLMConnectionError(LLMError):
    """Ollama isn't reachable at all (not running, wrong port, etc.)."""


class LLMTimeoutError(LLMError):
    """Ollama took too long to respond."""


@dataclass
class LLMResult:
    text: str
    model: str
    latency_ms: int
    tokens_in: int = 0
    tokens_out: int = 0
    raw: dict = field(default_factory=dict, repr=False)


async def _post_generate(payload: dict, timeout: float) -> tuple[dict, int]:
    started = time.monotonic()
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(f"{OLLAMA_BASE}/api/generate", json=payload)
    except httpx.ConnectError as e:
        raise LLMConnectionError(f"Ollama not reachable at {OLLAMA_BASE}: {e}") from e
    except httpx.TimeoutException as e:
        raise LLMTimeoutError(f"Ollama did not respond within {timeout}s") from e

    latency_ms = round((time.monotonic() - started) * 1000)

    if response.status_code == 404:
        raise LLMError(f"Model '{payload.get('model')}' not found — run `ollama pull {payload.get('model')}`")
    if response.status_code != 200:
        raise LLMError(f"Ollama returned HTTP {response.status_code}: {response.text[:300]}")

    try:
        data = response.json()
    except Exception as e:
        raise LLMError(f"Ollama returned non-JSON response: {e}") from e

    if "error" in data:
        raise LLMError(f"Ollama error: {data['error']}")

    return data, latency_ms


async def generate_text(
    prompt: str,
    model: str = DEFAULT_TEXT_MODEL,
    system: Optional[str] = None,
    temperature: float = 0.4,
    max_tokens: int = 600,
    json_mode: bool = False,
    timeout: float = 60.0,
) -> LLMResult:
    """Call a text model. Raises LLMError/LLMConnectionError/LLMTimeoutError on failure."""
    payload = {
        "model": model,
        "prompt": prompt,
        "system": system,
        "temperature": temperature,
        "num_predict": max_tokens,
        "stream": False,
    }
    if json_mode:
        payload["format"] = "json"

    data, latency_ms = await _post_generate(payload, timeout)
    return LLMResult(
        text=data.get("response", ""),
        model=model,
        latency_ms=latency_ms,
        tokens_in=data.get("prompt_eval_count", 0),
        tokens_out=data.get("eval_count", 0),
        raw=data,
    )


async def analyze_image(
    image_base64: str,
    prompt: str,
    model: str = DEFAULT_VISION_MODEL,
    system: Optional[str] = None,
    temperature: float = 0.3,
    max_tokens: int = 500,
    timeout: float = 90.0,
) -> LLMResult:
    """Send real image bytes to a vision-capable Ollama model. Raises on failure —
    including when `model` isn't actually vision-capable (Ollama 400s on that)."""
    payload = {
        "model": model,
        "prompt": prompt,
        "system": system,
        "images": [image_base64],
        "temperature": temperature,
        "num_predict": max_tokens,
        "stream": False,
    }
    data, latency_ms = await _post_generate(payload, timeout)
    return LLMResult(
        text=data.get("response", ""),
        model=model,
        latency_ms=latency_ms,
        tokens_in=data.get("prompt_eval_count", 0),
        tokens_out=data.get("eval_count", 0),
        raw=data,
    )


async def list_models() -> list[str]:
    async with httpx.AsyncClient(timeout=10.0) as client:
        try:
            response = await client.get(f"{OLLAMA_BASE}/api/tags")
            response.raise_for_status()
            data = response.json()
            return [m["name"] for m in data.get("models", [])]
        except Exception:
            return []


async def model_available(model: str) -> bool:
    return model in await list_models()
