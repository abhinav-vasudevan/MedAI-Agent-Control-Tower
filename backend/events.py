"""
Central event bus: every agent action, tool call, memory write, and human
decision flows through publish() as one event schema. The dashboard is just
a live filter over this stream. Events are also chained with a running
SHA-256 hash (prev_hash -> hash) so the audit log is tamper-evident and can
be replayed in order — the "black box recorder" view.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import time
from itertools import count

_counter = count(1)
_history: list[dict] = []
_subscribers: set[asyncio.Queue] = set()
_last_hash = "GENESIS"


def _chain_hash(prev_hash: str, event: dict) -> str:
    payload = json.dumps(event, sort_keys=True, default=str).encode()
    return hashlib.sha256((prev_hash + ":").encode() + payload).hexdigest()[:12]


async def publish(event: dict) -> dict:
    global _last_hash
    event = dict(event)
    event["id"] = next(_counter)
    event["ts"] = round(time.time(), 3)
    event["prev_hash"] = _last_hash
    event["hash"] = _chain_hash(_last_hash, event)
    _last_hash = event["hash"]

    _history.append(event)
    dead = []
    for q in _subscribers:
        try:
            q.put_nowait(event)
        except asyncio.QueueFull:
            dead.append(q)
    for q in dead:
        _subscribers.discard(q)
    return event


def subscribe() -> asyncio.Queue:
    q: asyncio.Queue = asyncio.Queue(maxsize=1000)
    _subscribers.add(q)
    return q


def unsubscribe(q: asyncio.Queue) -> None:
    _subscribers.discard(q)


def history(limit: int | None = None) -> list[dict]:
    return _history[-limit:] if limit else list(_history)


def reset() -> None:
    """Used only when the operator explicitly resets the demo session."""
    global _last_hash
    _history.clear()
    _last_hash = "GENESIS"
