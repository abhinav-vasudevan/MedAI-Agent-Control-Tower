"""
Per-patient memory.

Short-Term Memory (STM): a rolling window of the last STM_LIMIT turns for the
CURRENT case, held in-process. Matches LangChain's ConversationBufferWindowMemory
behavior conceptually.

Long-Term Memory (LTM): persisted per patient in SQLite, seeded from each
patient's visit_history at startup. When STM overflows, the oldest turn is
summarized (not discarded) and appended to LTM — FIFO replacement with
summarization, as specified in the platform requirements doc.
"""
from __future__ import annotations

import sqlite3
import time
from pathlib import Path

from . import data_store

STM_LIMIT = 10
LTM_LIMIT = 20

DB_PATH = Path(__file__).parent / "storage" / "ltm.db"

_stm: dict[str, list[dict]] = {}
_db_initialized = False


def _connect():
    init_db()
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    global _db_initialized
    if _db_initialized:
        return
    _db_initialized = True
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = _connect()
    conn.execute(
        """CREATE TABLE IF NOT EXISTS ltm (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            patient_id TEXT NOT NULL,
            date TEXT NOT NULL,
            summary TEXT NOT NULL,
            source TEXT DEFAULT 'seed'
        )"""
    )
    conn.commit()
    # seed from patients.json visit_history, once
    count = conn.execute("SELECT COUNT(*) AS c FROM ltm").fetchone()["c"]
    if count == 0:
        for patient in data_store.list_patients():
            for visit in patient.get("visit_history", []):
                conn.execute(
                    "INSERT INTO ltm (patient_id, date, summary, source) VALUES (?, ?, ?, 'seed')",
                    (patient["id"], visit["date"], visit["summary"]),
                )
        conn.commit()
    conn.close()


def get_ltm(patient_id: str) -> list[dict]:
    conn = _connect()
    rows = conn.execute(
        "SELECT date, summary, source FROM ltm WHERE patient_id = ? ORDER BY id DESC LIMIT ?",
        (patient_id, LTM_LIMIT),
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def _write_ltm(patient_id: str, summary: str) -> None:
    conn = _connect()
    conn.execute(
        "INSERT INTO ltm (patient_id, date, summary, source) VALUES (?, ?, ?, 'summarized')",
        (patient_id, time.strftime("%Y-%m-%d %H:%M"), summary),
    )
    conn.commit()
    conn.close()


def get_stm(patient_id: str) -> list[dict]:
    return list(_stm.get(patient_id, []))


def stm_append(patient_id: str, agent: str, content: str) -> dict:
    """Append a turn to STM. If the window overflows, summarize the oldest
    turn into LTM (FIFO + summarize, not discard) and return what happened
    so the caller can emit an event about it."""
    window = _stm.setdefault(patient_id, [])
    window.append({"agent": agent, "content": content, "ts": time.time()})

    summarized = None
    if len(window) > STM_LIMIT:
        oldest = window.pop(0)
        summary = f"[{oldest['agent']}] {oldest['content'][:180]}"
        _write_ltm(patient_id, summary)
        summarized = summary

    return {
        "stm_size": len(window),
        "stm_limit": STM_LIMIT,
        "summarized_into_ltm": summarized,
    }


def memory_snapshot(patient_id: str) -> dict:
    return {
        "patient_id": patient_id,
        "stm": get_stm(patient_id),
        "stm_size": len(get_stm(patient_id)),
        "stm_limit": STM_LIMIT,
        "ltm": get_ltm(patient_id),
        "ltm_count": len(get_ltm(patient_id)),
    }
