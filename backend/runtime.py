"""
Per-case runtime control: pause/resume gates and human-in-the-loop approval
futures. This is what makes "Pause and Resume Execution" and "Human-in-the-
Loop" real, not cosmetic — an agent node awaiting `wait_for_human()` is a
genuinely suspended coroutine until the matching REST call resolves it.
"""
from __future__ import annotations

import asyncio

_pause_events: dict[str, asyncio.Event] = {}
_pending_approvals: dict[str, asyncio.Future] = {}
_cancel_flags: dict[str, bool] = {}


def init_case(case_id: str) -> None:
    ev = asyncio.Event()
    ev.set()  # running by default
    _pause_events[case_id] = ev
    _cancel_flags[case_id] = False


async def pause_gate(case_id: str) -> None:
    ev = _pause_events.get(case_id)
    if ev is not None:
        await ev.wait()


def pause_case(case_id: str) -> bool:
    ev = _pause_events.get(case_id)
    if ev is None:
        return False
    ev.clear()
    return True


def resume_case(case_id: str) -> bool:
    ev = _pause_events.get(case_id)
    if ev is None:
        return False
    ev.set()
    return True


def is_paused(case_id: str) -> bool:
    ev = _pause_events.get(case_id)
    return ev is not None and not ev.is_set()


def request_approval(case_id: str, checkpoint: str) -> asyncio.Future:
    fut = asyncio.get_event_loop().create_future()
    _pending_approvals[f"{case_id}:{checkpoint}"] = fut
    return fut


def resolve_approval(case_id: str, checkpoint: str, decision: dict) -> bool:
    key = f"{case_id}:{checkpoint}"
    fut = _pending_approvals.pop(key, None)
    if fut and not fut.done():
        fut.set_result(decision)
        return True
    return False


def pending_approval_keys() -> list[str]:
    return list(_pending_approvals.keys())
