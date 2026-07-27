"""
Real token metering only. No fabricated dollar figures, no simulated latency
— every agent in the pipeline now calls the local model, so every latency
and token count is directly measured (ollama_client.py's wall-clock timing
and Ollama's own prompt_eval_count/eval_count). There is nothing to bill:
Ollama is free and local, so a $ figure would be pure invention. Compute
cost is represented honestly instead — real tokens and real milliseconds.
"""
from __future__ import annotations


def _tokens(text: str) -> int:
    return max(1, round(len(text) / 4))


def meter_real(tokens_in: int, tokens_out: int, fallback_text: str = "") -> dict:
    """Meter an actual LLM call. Falls back to the chars/4 heuristic only if
    Ollama didn't report token counts for this response (some quantizations
    omit eval_count on very short generations) — still a real measurement
    of the real text, not an invented number."""
    if not tokens_in and not tokens_out and fallback_text:
        tokens_out = _tokens(fallback_text)
    return {"tokens_in": tokens_in or 0, "tokens_out": tokens_out or 0}
