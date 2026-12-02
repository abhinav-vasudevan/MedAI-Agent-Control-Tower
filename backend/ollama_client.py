"""
Real Ollama LLM integration — every call here is a genuine HTTP request to a
local Ollama server. Nothing in this module fabricates a response: failures
raise exceptions (LLMError / LLMTimeout / LLMConnectionError) instead of
swallowing them into a string, so callers — specifically the self-healing
retry logic in agents/pipeline.py — can react to real failure modes.
"""
from __future__ import annotations

import os
import time
from dataclasses import dataclass, field
from typing import Optional

import httpx


def _ollama_base() -> str:
    """Honour OLLAMA_HOST like the Ollama CLI does. Default to 127.0.0.1, not
    "localhost": on Windows "localhost" resolves to ::1 first, and Ollama only
    listens on IPv4, so every request paid a failed-connect delay."""
    host = os.environ.get("OLLAMA_HOST", "").strip()
    if not host or host.startswith("0.0.0.0"):
        return "http://127.0.0.1:11434"
    if not host.startswith(("http://", "https://")):
        host = f"http://{host}"
    if host.count(":") < 2:  # no port given
        host = f"{host}:11434"
    return host.rstrip("/")


OLLAMA_BASE = _ollama_base()

# Per-call timeouts. A local 9B model on a memory-constrained laptop can
# genuinely take over a minute per call; override with env vars if needed.
TEXT_TIMEOUT_S = float(os.environ.get("MEDAI_LLM_TIMEOUT", "120"))
VISION_TIMEOUT_S = float(os.environ.get("MEDAI_VISION_TIMEOUT", "180"))
# One model for every call (see agents/pipeline.py for why a single warm
# model beats alternating sizes on limited RAM). qwen3.5:9b is natively
# multimodal, so the same model reasons over text and reads wound photos,
# X-ray/CT/MRI scans and photographed reports. Override per machine with
# MEDAI_TEXT_MODEL / MEDAI_VISION_MODEL (`ollama pull <model>` first).
DEFAULT_TEXT_MODEL = os.environ.get("MEDAI_TEXT_MODEL", "qwen3.5:9b")
DEFAULT_VISION_MODEL = os.environ.get("MEDAI_VISION_MODEL", "qwen3.5:9b")
# qwen3.5 is a "thinking" model: left on, its hidden reasoning consumes the
# whole num_predict budget and the visible answer comes back empty (measured).
# Every agent sets a tight token budget, so thinking is off unless
# MEDAI_THINK=1. Non-thinking models accept and ignore the flag.
THINK = os.environ.get("MEDAI_THINK", "0").strip().lower() in ("1", "true", "yes")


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
    timeout: float = TEXT_TIMEOUT_S,
) -> LLMResult:
    """Call a text model. Raises LLMError/LLMConnectionError/LLMTimeoutError on failure."""
    payload = {
        "model": model,
        "prompt": prompt,
        "system": system,
        # Sampling params must go under "options" — Ollama silently ignores
        # them at the top level, so max_tokens/temperature never applied.
        "options": {"temperature": temperature, "num_predict": max_tokens},
        "stream": False,
        "think": THINK,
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
    timeout: float = VISION_TIMEOUT_S,
) -> LLMResult:
    """Send real image bytes to a vision-capable Ollama model. Raises on failure —
    including when `model` isn't actually vision-capable (Ollama 400s on that)."""
    payload = {
        "model": model,
        "prompt": prompt,
        "system": system,
        "images": [image_base64],
        "options": {"temperature": temperature, "num_predict": max_tokens},
        "stream": False,
        "think": THINK,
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
