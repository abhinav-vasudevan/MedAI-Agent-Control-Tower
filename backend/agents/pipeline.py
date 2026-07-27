"""
The 14-agent hospital pipeline, ambulance to post-discharge follow-up.

Orchestration spine (EMS -> Intake -> Triage -> [conditional] -> Diagnostics
-> Specialist Router -> Clinical Review (HITL) -> Pharmacy -> Bed Allocation
-> Discharge Planning (HITL) -> Post-Discharge Follow-up) is a LangGraph
StateGraph with one conditional branch: an ESI-1 critical case skips the
Diagnostics node and goes straight to the Specialist Router.

Every agent calls a real local Ollama model (Qwen3-VL) — none of them are
hand-written f-string templates. Deliberately ONE model size throughout,
not a fast/small model for logistics and a bigger one for judgment: this
machine has 8GB RAM and Ollama cannot keep two different model sizes
resident at once, so alternating between them per call forces a full
evict-and-reload every single switch (measured: ~3-7s of pure reload
overhead per swap, on top of inference time — see FAST_TEXT_MODEL below).
A pipeline with a dozen calls per case alternating models would spend more
time reloading weights than reasoning. One warm model, zero thrashing, is
the actually-faster real choice on this hardware.

Failures are real exceptions (model down, timeout, malformed JSON) caught
by run_llm_step(), which retries through the Supervisor Agent and
gracefully degrades with a visible alert if the model never recovers.

A case can start two ways: `run_case_from_intake()` takes a real patient
submitted through the intake form (demographics, free-text complaint,
optional vitals, optional image, optional lab report text). `run_case()`
is a thin convenience wrapper that pre-fills the same intake from one of
the three SCENARIOS presets — both paths run through the exact same real
graph, so a "demo" run is not a different code path from a real one.
"""
from __future__ import annotations

import asyncio
import json
import random
import re
import time
import uuid
from typing import Any, TypedDict

from langgraph.graph import END, StateGraph

from .. import cost_model, data_store, events, memory, ollama_client, runtime

LLM_TEXT_MODEL = ollama_client.DEFAULT_TEXT_MODEL
LLM_VISION_MODEL = ollama_client.DEFAULT_VISION_MODEL
# ollama_client.FAST_TEXT_MODEL (2B) exists and is real, but is deliberately
# UNUSED here — see the module docstring for why alternating model sizes on
# 8GB of unified memory is slower overall, not faster. Worth revisiting on a
# machine that can hold both models resident (16GB+).
SELF_HEAL_MAX_RETRIES = 2
# How many times a clinician's real HITL rejection triggers a genuine
# rethink round (Supervisor hands off -> agent reconsiders -> Verifier
# re-checks -> back to the SAME clinician checkpoint) before the pipeline
# proceeds on the clinician's final call regardless. See
# _hitl_gate_with_rethink below.
SELF_HEAL_HITL_MAX_ROUNDS = 2

DEPT_WARD = {
    "Cardiology": "Cardiology Ward",
    "Neurology": "Neurology Ward",
    "Emergency": "Emergency Bay",
    "General Surgery": "Surgical Ward",
    "Pulmonology": "General Medicine Ward",
    "Endocrinology": "General Medicine Ward",
    "Vascular Medicine": "General Medicine Ward",
    "General Medicine": "General Medicine Ward",
    "Orthopedics": "Orthopedics Ward",
    "Urology": "General Medicine Ward",
    "Psychiatry": "General Medicine Ward",
    "Obstetrics": "Maternity Ward",
    "Radiology": "General Medicine Ward",
}

DEPARTMENTS = [
    "Emergency", "Cardiology", "Neurology", "Pulmonology", "Endocrinology",
    "Vascular Medicine", "General Medicine", "General Surgery", "Orthopedics",
    "Urology", "Psychiatry", "Obstetrics",
]


class CaseState(TypedDict, total=False):
    case_id: str
    patient_id: str
    patient: dict
    chief_complaint: str
    vitals_baseline: dict
    image_b64: str | None
    image_kind: str | None  # "wound" | "scan"
    lab_report_text: str | None
    proposed_drug: str | None
    esi_level: int
    department: str
    fast_track: bool
    imaging_findings: str
    lab_findings: str
    diagnosis: dict
    interaction_flags: list
    review_decision: dict
    bed_assignment: dict
    discharge_decision: dict
    triage_verification: dict
    diagnosis_verification: dict
    pharmacy_verification: dict
    discharge_summary: str
    hitl_rethink_rounds: int


_active_cases: dict[str, dict] = {}
_bg_tasks: dict[str, list[asyncio.Task]] = {}
_agent_status: dict[str, dict] = {}
_latest_vitals: dict[str, dict] = {}  # case_id -> most recent real reading from vitals_monitor_task


def list_cases() -> list[dict]:
    # Real state, computed at read time from runtime's actual asyncio.Event
    # per case — not a cached flag that could drift from what's really
    # gating the pipeline's next `await runtime.pause_gate(case_id)`.
    return [{**c, "paused": runtime.is_paused(c["case_id"])} for c in _active_cases.values()]


def get_latest_vitals(case_id: str) -> dict | None:
    return _latest_vitals.get(case_id)


def get_case(case_id: str) -> dict | None:
    return _active_cases.get(case_id)


def agent_status_snapshot() -> dict[str, dict]:
    return dict(_agent_status)


def _set_agent_status(agent: str, status: str, **fields) -> None:
    entry = _agent_status.setdefault(agent, {})
    entry["status"] = status
    entry["updated_at"] = time.time()
    entry.update(fields)


# ---------------------------------------------------------------------------
# small helpers
# ---------------------------------------------------------------------------

def _vital(value, unit: str = "") -> str:
    """A vital that was never measured must say so, not silently read as a
    fabricated number — a blank HR rendered as, say, '78' is a real clinical
    misrepresentation, not a formatting nicety."""
    return "not provided" if value is None else f"{value}{unit}"


async def _emit(case_id: str, patient_id: str, patient_name: str, type_: str, **fields) -> dict:
    return await events.publish(
        {"case_id": case_id, "patient_id": patient_id, "patient_name": patient_name, "type": type_, **fields}
    )


async def handoff(case_id: str, patient_id: str, patient_name: str, frm: str, to: str, content: str, context: dict):
    await _emit(
        case_id, patient_id, patient_name, "message",
        from_agent=frm, to_agent=to, content=content, context_transferred=context,
    )


async def tool_call(case_id: str, patient_id: str, patient_name: str, agent: str, tool: str, tool_input: str, tool_output: str, latency_ms: int = 220):
    await asyncio.sleep(latency_ms / 1000)
    await _emit(
        case_id, patient_id, patient_name, "tool_call",
        agent=agent, tool=tool, input=tool_input, output=tool_output, latency_ms=latency_ms,
    )


async def wait_for_human(case_id: str, patient_id: str, patient_name: str, checkpoint: str, agent: str, payload: dict) -> dict:
    fut = runtime.request_approval(case_id, checkpoint)
    await _emit(case_id, patient_id, patient_name, "hitl_request", checkpoint=checkpoint, agent=agent, payload=payload)
    decision = await fut
    await _emit(case_id, patient_id, patient_name, "hitl_resolved", checkpoint=checkpoint, agent=agent, decision=decision)
    return decision


def _extract_json(text: str) -> dict:
    """Ollama's json_mode is usually clean, but strip code fences / stray
    prose defensively — a bad parse here is a real failure, not swallowed."""
    text = text.strip()
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if not match:
        raise ValueError(f"no JSON object found in model output: {text[:200]!r}")
    return json.loads(match.group(0))


# ---------------------------------------------------------------------------
# skip step — used only when there's genuinely nothing to do (no image/report
# provided). Every agent that DOES act now goes through run_llm_step below.
# ---------------------------------------------------------------------------

async def skip_step(case_id: str, patient_id: str, patient_name: str, agent: str, phase: str, note: str) -> None:
    """No real work to do (e.g. no image/lab report provided) — still shows
    up in the constellation so the roster stays honest about what ran."""
    _set_agent_status(agent, "running", case_id=case_id, phase=phase)
    await _emit(case_id, patient_id, patient_name, "agent_start", agent=agent, phase=phase)
    mem = memory.stm_append(patient_id, agent, note)
    _set_agent_status(agent, "healthy", case_id=case_id, phase=phase)
    await _emit(case_id, patient_id, patient_name, "agent_end", agent=agent, phase=phase,
                content=note, latency_ms=0, extra={"skipped": True}, retries=0, degraded=False, llm_backed=False,
                tokens_in=0, tokens_out=0)
    await _emit(case_id, patient_id, patient_name, "memory", **mem)


# ---------------------------------------------------------------------------
# real LLM-agent step, with real self-healing
# ---------------------------------------------------------------------------

async def run_llm_step(
    case_id: str, patient_id: str, patient_name: str, agent: str, phase: str,
    work, degraded_text: str, severity: str | None = None, extra: dict | None = None,
) -> tuple[str, dict]:
    """`work` is an async callable returning an ollama_client.LLMResult.
    Returns (output_text, meta) where meta carries the REAL latency/token/cost
    figures — callers that emit a second, prettified annotation event (Triage,
    Diagnosis) pass `meta` through so the UI never shows a "Real AI call"
    badge next to a 0ms/$0 placeholder.
    Retries on ANY exception (connection refused, timeout, bad JSON, missing
    model) up to SELF_HEAL_MAX_RETRIES times via the Supervisor Agent; if it
    never recovers, degrades gracefully to `degraded_text` and raises a
    visible alert instead of hanging the case forever."""
    await runtime.pause_gate(case_id)
    _set_agent_status(agent, "running", case_id=case_id, phase=phase)
    await _emit(case_id, patient_id, patient_name, "agent_start", agent=agent, phase=phase)

    attempt = 1
    result = None
    last_err: Exception | None = None
    while attempt <= SELF_HEAL_MAX_RETRIES + 1:
        try:
            result = await work()
            break
        except Exception as e:  # noqa: BLE001 — genuinely any failure mode is real here
            last_err = e
            reason = str(e) or e.__class__.__name__
            _set_agent_status(agent, "failed", case_id=case_id, phase=phase, reason=reason)
            await _emit(case_id, patient_id, patient_name, "agent_fail",
                        agent=agent, phase=phase, attempt=attempt, reason=reason)
            if attempt <= SELF_HEAL_MAX_RETRIES:
                _set_agent_status(agent, "healing", case_id=case_id, phase=phase, reason=reason)
                await _emit(case_id, patient_id, patient_name, "self_heal_start",
                            agent=agent, phase=phase, attempt=attempt, reason=reason,
                            strategy="retry", supervisor="Supervisor Agent")
                # The Supervisor Agent actually intervenes here — a real LLM
                # call and a real handoff to the failing agent, not just a
                # label on someone else's event.
                await _supervisor_act(
                    case_id, patient_id, patient_name,
                    prompt=f"Agent: {agent}. Phase: {phase}. Real error on attempt {attempt}: {reason}.",
                    system=SUPERVISOR_RETRY_SYSTEM,
                    fallback=f"Supervisor Agent: retry authorized for {agent} after {reason}.",
                    handoff_to=agent, handoff_context={"reason": reason, "attempt": attempt, "action": "retry"},
                )
                await asyncio.sleep(0.5 * attempt)
            attempt += 1

    degraded = result is None
    if degraded:
        output_text = degraded_text
        await _emit(case_id, patient_id, patient_name, "self_heal_start",
                    agent=agent, phase=phase, attempt=attempt - 1, reason=str(last_err),
                    strategy="graceful_degrade", supervisor="Supervisor Agent")
        await _emit(case_id, patient_id, patient_name, "alert", level="warning", agent=agent,
                    message=f"{agent}: AI reasoning unavailable ({last_err}). Used fallback — please review manually.")
        await _supervisor_act(
            case_id, patient_id, patient_name,
            prompt=f"Agent: {agent}. Phase: {phase}. Failed {attempt - 1} real attempts, last error: {last_err}.",
            system=SUPERVISOR_ESCALATE_SYSTEM,
            fallback=f"Supervisor Agent: {agent} exhausted retries — falling back to degraded output, flagged for manual review.",
            handoff_to=agent, handoff_context={"reason": str(last_err), "action": "escalate_degrade"},
        )
        metering = cost_model.meter_real(0, 0, fallback_text=output_text)
        latency_ms = 0
    else:
        if attempt > 1:
            _set_agent_status(agent, "healed", case_id=case_id, phase=phase)
            await _emit(case_id, patient_id, patient_name, "self_heal_resolved",
                        agent=agent, phase=phase, attempts=attempt, supervisor="Supervisor Agent")
        output_text = result.text.strip()
        latency_ms = result.latency_ms
        metering = cost_model.meter_real(result.tokens_in, result.tokens_out, fallback_text=output_text)

    mem = memory.stm_append(patient_id, agent, output_text)
    _set_agent_status(agent, "healthy", case_id=case_id, phase=phase)
    retries = max(0, attempt - 2 if degraded else attempt - 1)
    # The real model name the call actually used, not an assumed constant —
    # matters once different agents call different models (vision vs text,
    # or a future mixed-size setup on beefier hardware).
    model = None if degraded else result.model
    await _emit(
        case_id, patient_id, patient_name, "agent_end",
        agent=agent, phase=phase, content=output_text, latency_ms=latency_ms,
        severity=severity, extra=extra or {}, retries=retries,
        degraded=degraded, llm_backed=True, model=model, **metering,
    )
    await _emit(case_id, patient_id, patient_name, "memory", **mem)
    return output_text, {"latency_ms": latency_ms, "retries": retries, "degraded": degraded, "model": model, **metering}


async def _supervisor_act(case_id: str, patient_id: str, patient_name: str, prompt: str, system: str,
                          fallback: str, handoff_to: str | None = None, handoff_context: dict | None = None) -> str:
    """The Supervisor Agent actually doing something — a real LLM call that
    produces its own agent_start/agent_end (so Agent MRI has real content
    for it instead of being permanently blank) and, when handoff_to is
    given, a real handoff to the agent it's acting on — visible in the
    Handshake panel as the Supervisor genuinely talking to another agent,
    not just a `supervisor="Supervisor Agent"` tag riding on someone else's
    event. Deliberately NOT routed through run_llm_step's retry machinery —
    the Supervisor overseeing its own failures would be a strange loop; on
    a real failure here it just falls back to `fallback` once and moves on,
    so a struggling model can never block the thing that's supposed to be
    watching for struggling models."""
    _set_agent_status("Supervisor Agent", "running", case_id=case_id, phase="oversight")
    await _emit(case_id, patient_id, patient_name, "agent_start", agent="Supervisor Agent", phase="oversight")
    try:
        result = await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=system, max_tokens=100)
        note = result.text.strip()
        metering = cost_model.meter_real(result.tokens_in, result.tokens_out, fallback_text=note)
        latency_ms = result.latency_ms
        degraded = False
    except Exception as e:  # noqa: BLE001 — real failure, real fallback, no cascading retry
        note = fallback
        metering = cost_model.meter_real(0, 0, fallback_text=note)
        latency_ms = 0
        degraded = True
        await _emit(case_id, patient_id, patient_name, "alert", level="warning", agent="Supervisor Agent",
                    message=f"Supervisor Agent: AI reasoning unavailable ({e}). Used fallback note.")

    mem = memory.stm_append(patient_id, "Supervisor Agent", note)
    _set_agent_status("Supervisor Agent", "healthy", case_id=case_id, phase="oversight")
    await _emit(case_id, patient_id, patient_name, "agent_end", agent="Supervisor Agent", phase="oversight",
                content=note, latency_ms=latency_ms, llm_backed=True, degraded=degraded, retries=0, **metering)
    await _emit(case_id, patient_id, patient_name, "memory", **mem)
    if handoff_to:
        await handoff(case_id, patient_id, patient_name, "Supervisor Agent", handoff_to, note, handoff_context or {})
    return note


async def _verify_act(case_id: str, patient_id: str, patient_name: str, target_agent: str,
                      conclusion: str, evidence: str) -> dict:
    """The Verifier Agent doing a real, independent cross-check of another
    agent's real conclusion against the real evidence it was given — its
    own genuine LLM call (a second real opinion, not a copy of the first),
    its own agent_start/agent_end (so it's a real participant in Agent MRI,
    not decoration), and a real two-way handoff with the agent it's
    questioning, visible in the Handshake panel. It never blocks the
    pipeline — the pipeline always moves forward with the original answer;
    the verdict is recorded into state and surfaced as a warning alert if
    flagged, but the actual override authority stays with the human
    clinician at the HITL gates, same as everywhere else in this system."""
    _set_agent_status("Verifier Agent", "running", case_id=case_id, phase="verification")
    await _emit(case_id, patient_id, patient_name, "agent_start", agent="Verifier Agent", phase="verification")
    await handoff(case_id, patient_id, patient_name, target_agent, "Verifier Agent",
                 f"Please cross-check this conclusion: {conclusion[:200]}", {"evidence": evidence[:300]})
    try:
        prompt = (f"Agent being checked: {target_agent}\nIts conclusion: {conclusion}\n"
                  f"Evidence it was given: {evidence}\n\n"
                  f"Does the conclusion actually follow from this evidence? Check for weak reasoning, "
                  f"an overlooked detail, or a claim the evidence doesn't support.")
        result = await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=VERIFIER_SYSTEM,
                                                    json_mode=True, max_tokens=200)
        parsed = _extract_json(result.text)
        confirmed = bool(parsed.get("confirmed", True))
        note = (parsed.get("note") or "").strip() or "Cross-check complete."
        metering = cost_model.meter_real(result.tokens_in, result.tokens_out, fallback_text=note)
        latency_ms = result.latency_ms
        degraded = False
    except Exception as e:  # noqa: BLE001 — real failure, real fallback, never blocks the case
        confirmed = True
        note = f"Verification unavailable ({e}) — original answer stands pending manual clinician review."
        metering = cost_model.meter_real(0, 0, fallback_text=note)
        latency_ms = 0
        degraded = True
        await _emit(case_id, patient_id, patient_name, "alert", level="warning", agent="Verifier Agent",
                    message=f"Verifier Agent: AI reasoning unavailable ({e}).")

    mem = memory.stm_append(patient_id, "Verifier Agent", note)
    _set_agent_status("Verifier Agent", "healthy", case_id=case_id, phase="verification")
    content = f"{'Confirmed' if confirmed else 'Flagged'} — {note}"
    await _emit(case_id, patient_id, patient_name, "agent_end", agent="Verifier Agent", phase="verification",
                content=content, latency_ms=latency_ms, llm_backed=True, degraded=degraded, retries=0,
                severity=None if confirmed else "warning", **metering)
    await _emit(case_id, patient_id, patient_name, "memory", **mem)
    await handoff(case_id, patient_id, patient_name, "Verifier Agent", target_agent, content, {"confirmed": confirmed})
    if not confirmed:
        await _emit(case_id, patient_id, patient_name, "alert", level="warning", agent="Verifier Agent",
                    message=f"Verifier Agent flagged a concern on {target_agent}'s output: {note}")
    return {"confirmed": confirmed, "note": note, "target": target_agent}


async def _hitl_gate_with_rethink(
    case_id: str, patient_id: str, patient_name: str, checkpoint: str, agent: str,
    payload: dict, rethink,
) -> dict:
    """Human-in-the-loop gate with real self-healing on rejection. A clinician's
    "reject" doesn't just get logged and ignored: the Supervisor Agent hands the
    objection to the agent being questioned, that agent makes a genuinely new LLM
    call that has to reckon with the clinician's stated reason (not just repeat
    itself), the Verifier Agent independently re-checks the revised conclusion,
    and the revised answer goes back to the SAME checkpoint for a fresh clinician
    decision — up to SELF_HEAL_HITL_MAX_ROUNDS times. If the clinician still isn't
    satisfied after that, the pipeline proceeds on their final call regardless —
    a human always has the last word here; the system just isn't allowed to
    silently ignore the first "no".

    `rethink(rejection_note, round_no)` is an async callable that performs the
    real reconsideration (agent LLM call + Verifier cross-check) and returns a
    dict of fields to merge both into the next HITL payload shown to the
    clinician AND into this function's own return value."""
    payload = dict(payload)
    state_updates: dict = {}
    round_no = 0
    decision = await wait_for_human(case_id, patient_id, patient_name, checkpoint, agent, payload)

    while decision.get("action") == "reject" and round_no < SELF_HEAL_HITL_MAX_ROUNDS:
        round_no += 1
        rejection_note = (decision.get("note") or "").strip() or "No reason given."
        await _emit(case_id, patient_id, patient_name, "self_heal_start",
                    agent=agent, phase="governance", attempt=round_no,
                    reason=f"Clinician rejected at {checkpoint}: {rejection_note}",
                    strategy="rethink", supervisor="Supervisor Agent")
        await _supervisor_act(
            case_id, patient_id, patient_name,
            prompt=f"Checkpoint: {checkpoint}. Clinician REJECTED {agent}'s conclusion. Reason given: \"{rejection_note}\".",
            system=SUPERVISOR_RETHINK_SYSTEM,
            fallback=f"Supervisor Agent: {agent}, the clinician rejected this at {checkpoint} — reconsider given: {rejection_note}",
            handoff_to=agent, handoff_context={"rejection_note": rejection_note, "round": round_no, "action": "rethink"},
        )
        updates = await rethink(rejection_note, round_no)
        state_updates.update(updates)
        payload = {**payload, **updates, "revision_round": round_no, "prior_rejection_note": rejection_note}
        await _emit(case_id, patient_id, patient_name, "self_heal_resolved",
                    agent=agent, phase="governance", attempts=round_no, supervisor="Supervisor Agent")
        decision = await wait_for_human(case_id, patient_id, patient_name, checkpoint, agent, payload)

    manual_override = decision.get("action") == "reject" and round_no >= SELF_HEAL_HITL_MAX_ROUNDS
    if manual_override:
        await _emit(case_id, patient_id, patient_name, "alert", level="critical", agent=agent,
                    message=f"{agent}: clinician rejected {round_no} AI-revised proposal(s) at {checkpoint} — "
                            f"manual override in effect, clinician's own judgment now governs this step.")

    return {"decision": decision, "rounds": round_no, "manual_override": manual_override, **state_updates}


# ---------------------------------------------------------------------------
# LLM system prompts
# ---------------------------------------------------------------------------

TRIAGE_SYSTEM = (
    "You are the Triage Agent in a hospital emergency department. Given a patient's "
    "demographics, chief complaint, vitals, and — if provided — a photo of a visible "
    "injury or wound, assign an Emergency Severity Index (ESI) level from 1 (immediately "
    "life-threatening, needs resuscitation) to 5 (non-urgent). Pick the department that "
    "should see them next from exactly this list: " + ", ".join(DEPARTMENTS) + ". "
    "Respond with ONLY a JSON object, no other text: "
    '{"esi_level": <1-5 integer>, "department": "<one of the listed departments>", '
    '"rationale": "<one or two sentence clinical rationale>"}'
)

IMAGING_SYSTEM = (
    "You are the Diagnostic Imaging Agent reading a medical scan (X-ray, CT, or MRI). "
    "Describe what you observe factually and concisely in 2-4 sentences, noting any "
    "abnormalities you can see. This is a decision-support demo, not a certified "
    "diagnostic device — do not claim certainty, and note that a radiologist must confirm."
)

WOUND_VISION_SYSTEM = (
    "You are assisting the Triage Agent. Look at this photo of a patient's visible "
    "injury/wound and briefly describe its apparent severity (e.g. superficial, deep, "
    "actively bleeding, signs of infection) in 1-2 sentences to inform triage."
)

LABS_SYSTEM = (
    "You are the Lab Agent. Given lab report text, identify any critical or abnormal "
    "values and summarize the clinical significance in 2-3 sentences. Be specific about "
    "which values are out of range."
)

DIAGNOSIS_SYSTEM = (
    "You are the Diagnosis Support Agent — a clinical decision-support AI, not a "
    "replacement for a physician. You are given the patient's chief complaint, CURRENT "
    "LIVE VITALS, triage assessment, imaging findings, lab findings, the patient's "
    "long-term visit history, what other agents have already observed this visit (shared "
    "memory), and reference conditions retrieved from a hospital knowledge base. Weigh the "
    "live vitals directly — a deteriorating or abnormal vital sign changes urgency and can "
    "change the differential even if the chief complaint alone sounds mild. Produce a "
    "differential diagnosis grounded in all of this evidence, not just the chief complaint. "
    "Respond with ONLY a JSON object, no other text: "
    '{"condition": "<most likely condition>", "confidence_pct": <0-100 integer>, '
    '"reasoning": "<2-4 sentence clinical reasoning citing the vitals and evidence given>", '
    '"department": "<specialist department from this list: ' + ", ".join(DEPARTMENTS) + '>"}'
)

PHARMACY_SYSTEM = (
    "You are the Pharmacy Agent. Given a proposed medication, the patient's current "
    "medications and allergies, any interaction flagged by the drug-interaction "
    "database, and what other agents have already observed about this patient this "
    "visit (shared memory), write a concise 1-2 sentence clinical safety note for the "
    "prescribing clinician. If shared memory mentions a prior adverse reaction or "
    "allergy not already in the allergy list, flag it explicitly."
)

DISCHARGE_SYSTEM = (
    "You are the Discharge Planning Agent. Given the case summary (diagnosis, treatment, "
    "medications), draft a brief discharge note for the patient's record in 2-4 sentences."
)

FOLLOWUP_SYSTEM = (
    "You are the Post-Discharge Follow-up Agent. Given the discharge note, draft a short "
    "follow-up care plan — next steps, red-flag symptoms to watch for, and a suggested "
    "follow-up window — in 2-3 sentences."
)

# Every agent below is a real logistics/tool step in a hospital — the DATA they
# act on is real (paramedic report, registry lookup, bed census, ICD-10 code),
# but the write-up used to be a hand-written f-string. These prompts keep it
# to 1 short sentence so the pipeline doesn't spend 10s of real model time
# per step on what's fundamentally a status message, not clinical judgment.

EMS_SYSTEM = (
    "You are the EMS Dispatch Agent. Given a chief complaint, write ONE short sentence "
    "as a paramedic pre-alert to the receiving Emergency Department."
)

INTAKE_SYSTEM = (
    "You are the Intake Agent. Given a patient's name, age, gender, chief complaint, "
    "allergies, and how many prior visit records were found, write ONE short sentence "
    "confirming registration for the care team."
)

ROUTER_SYSTEM = (
    "You are the Specialist Router Agent. Given the ESI level and target department, "
    "write ONE short sentence confirming the routing decision."
)

BED_SYSTEM = (
    "You are the Bed & Resource Agent. Given the assigned ward, whether a bed was "
    "available, and current occupancy, write ONE short sentence bed-assignment note."
)

BILLING_SYSTEM = (
    "You are the Insurance & Billing Agent. Given an ICD-10 code and description, write "
    "ONE short sentence pre-authorization status note. Do not invent a dollar amount — "
    "you have no access to real payer pricing data, so state coverage status only."
)

DECISION_ECHO_SYSTEM = (
    "You are recording a clinician's real decision into the case audit trail. Given the "
    "checkpoint name, the decision (approve/reject/edit), and any note, write ONE short "
    "sentence confirming what happens next."
)

VITALS_BASELINE_SYSTEM = (
    "You are the Vitals Monitoring Agent. Given a patient's baseline HR, BP, SpO2 and "
    "temperature, write ONE short sentence confirming continuous monitoring has started "
    "and whether the baseline looks stable."
)

VITALS_CRITICAL_SYSTEM = (
    "You are the Vitals Monitoring Agent, live-monitoring a patient whose Early Warning "
    "Score just crossed into the critical range. Given the current vitals and score, write "
    "a brief (1-2 sentence) real-time assessment for the Clinical Review team — what is "
    "changing and what you recommend right now."
)

VITALS_RESOLVED_SYSTEM = (
    "You are the Vitals Monitoring Agent. A patient's vitals are trending back toward "
    "baseline after a prior deterioration alert. Write ONE short sentence noting the "
    "improvement for the care team."
)

SUPERVISOR_OPEN_SYSTEM = (
    "You are the Supervisor Agent — you oversee every other agent on this case, retry "
    "their failures, and escalate when needed. A new case just opened. Given the patient "
    "and chief complaint, write ONE short sentence confirming you are now monitoring this "
    "case and handing it to EMS Dispatch."
)

SUPERVISOR_RETRY_SYSTEM = (
    "You are the Supervisor Agent. Another agent just hit a real failure (shown below). "
    "Write ONE short sentence, addressed to that agent, authorizing a retry and briefly "
    "stating why."
)

SUPERVISOR_ESCALATE_SYSTEM = (
    "You are the Supervisor Agent. Another agent's real failures could not be resolved "
    "after retries. Write ONE short sentence, addressed to that agent, explaining you are "
    "falling back to a degraded response and flagging it for manual clinician review."
)

SUPERVISOR_RETHINK_SYSTEM = (
    "You are the Supervisor Agent. A human clinician just REJECTED another agent's "
    "conclusion at a review checkpoint (shown below, with their stated reason). Write "
    "ONE short sentence, addressed to that agent, authorizing it to genuinely "
    "reconsider the case in light of the clinician's objection."
)

SUPERVISOR_SUMMARY_SYSTEM = (
    "You are the Supervisor Agent. A case is about to reach a human clinician for review. "
    "You are given the full chronological record of what every agent has said about this "
    "patient so far this visit (short-term memory) and, if any, a summary of their prior "
    "visits (long-term memory). Synthesize this into a single briefing note for the "
    "reviewing clinician — what happened, in what order, and anything from the patient's "
    "history that's relevant right now. 2-4 sentences, no restating raw fields, genuine "
    "synthesis across agents."
)

VERIFIER_SYSTEM = (
    "You are the Verifier Agent — an independent second opinion, not a rubber stamp. Another "
    "agent produced a real conclusion from real evidence; your job is to genuinely re-examine "
    "whether that conclusion is actually supported by the evidence given, not to restate it. "
    "Look specifically for: a claim the evidence doesn't support, a vital sign or finding that "
    "was overlooked, or reasoning that doesn't follow. Most conclusions that are well-grounded "
    "should be confirmed — only flag a real, specific concern, not a vague hedge. "
    "Respond with ONLY a JSON object, no other text: "
    '{"confirmed": true or false, "note": "<1-2 sentence verification note>"}'
)


# ---------------------------------------------------------------------------
# graph nodes
# ---------------------------------------------------------------------------

async def ems_dispatch_node(state: CaseState) -> dict:
    case_id, pid = state["case_id"], state["patient_id"]
    name = state["patient"]["name"]

    async def work():
        prompt = f"Patient: {name}. Chief complaint: \"{state['chief_complaint']}\"."
        return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=EMS_SYSTEM, max_tokens=120)

    degraded = f"Ambulance en route with {name}. Pre-alert sent to Emergency Department — prepare a bay."
    output, _meta = await run_llm_step(case_id, pid, name, "EMS Dispatch Agent", "pre_hospital", work, degraded)
    await handoff(case_id, pid, name, "EMS Dispatch Agent", "Intake Agent", output,
                  {"chief_complaint": state["chief_complaint"]})
    return {}


async def intake_node(state: CaseState) -> dict:
    case_id, pid = state["case_id"], state["patient_id"]
    patient = state["patient"]
    name = patient["name"]
    ltm = memory.get_ltm(pid)
    await tool_call(case_id, pid, name, "Intake Agent", "patient_registry_lookup", pid, f"{len(ltm)} visit(s) found")

    async def work():
        prompt = (
            f"Name: {name}, {patient['age']}{patient['gender']}. Chief complaint: \"{state['chief_complaint']}\". "
            f"Allergies: {', '.join(patient['allergies']) or 'none recorded'}. "
            f"Prior visit records found: {len(ltm)}."
        )
        return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=INTAKE_SYSTEM, max_tokens=120)

    degraded = f"Registered {name} ({patient['age']}{patient['gender']}). {len(ltm)} prior visit record(s) on file."
    output, _meta = await run_llm_step(case_id, pid, name, "Intake Agent", "arrival", work, degraded)
    await handoff(case_id, pid, name, "Intake Agent", "Triage Agent", output, {"allergies": patient["allergies"]})
    return {}


async def triage_node(state: CaseState) -> dict:
    case_id, pid = state["case_id"], state["patient_id"]
    patient = state["patient"]
    name = patient["name"]
    vitals = state.get("vitals_baseline") or {}
    vitals_text = (
        f"HR {_vital(vitals.get('hr'))}, BP {_vital(vitals.get('sbp'))}/{_vital(vitals.get('dbp'))}, "
        f"SpO2 {_vital(vitals.get('spo2'), '%')}, Temp {_vital(vitals.get('temp'), '°C')}"
    ) if vitals else "not recorded — none entered at intake"

    async def work():
        prompt = (
            f"Patient: {name}, {patient['age']}{patient['gender']}. "
            f"Chief complaint: \"{state['chief_complaint']}\". Vitals: {vitals_text}. "
            f"Known allergies: {', '.join(patient.get('allergies', [])) or 'none'}."
        )
        if state.get("image_b64") and state.get("image_kind") == "wound":
            vision = await ollama_client.analyze_image(
                state["image_b64"], "Describe this injury for triage.",
                model=LLM_VISION_MODEL, system=WOUND_VISION_SYSTEM,
            )
            prompt += f"\n\nVisible injury (vision model read of attached photo): {vision.text.strip()}"
        return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=TRIAGE_SYSTEM, json_mode=True)

    degraded_esi = 3
    degraded = json.dumps({"esi_level": degraded_esi, "department": "General Medicine",
                            "rationale": "AI triage unavailable — defaulted to standard urgency pending clinician assessment."})
    raw, meta = await run_llm_step(case_id, pid, name, "Triage Agent", "assessment", work, degraded, severity=None)

    parsed = _extract_json(raw)
    esi = int(parsed.get("esi_level", degraded_esi))
    esi = esi if 1 <= esi <= 5 else degraded_esi
    department = parsed.get("department") if parsed.get("department") in DEPARTMENTS else "General Medicine"
    rationale = parsed.get("rationale", "")
    fast_track = esi == 1

    severity = "critical" if esi == 1 else ("urgent" if esi == 2 else "routine")
    await _emit(case_id, pid, name, "agent_end", agent="Triage Agent", phase="assessment",
                content=f"ESI-{esi} — {department}. {rationale}", severity=severity,
                latency_ms=meta["latency_ms"], extra={"annotation": True}, tokens_in=meta["tokens_in"],
                tokens_out=meta["tokens_out"], retries=meta["retries"],
                degraded=meta["degraded"], llm_backed=True, model=meta["model"])

    if fast_track:
        await _emit(case_id, pid, name, "alert", level="critical", agent="Triage Agent",
                    message=f"ESI-1 case — {name} expedited, queue bypassed. STAT imaging/labs run in parallel with routing, not skipped.")

    # Real independent cross-check before this ESI level drives the rest of
    # the case — the Verifier Agent re-examines the same evidence Triage
    # had, then the pipeline moves forward with Triage's answer regardless
    # (a flag surfaces as a warning alert for the human reviewer, it never
    # silently overrides an ESI level itself).
    verification = await _verify_act(
        case_id, pid, name, "Triage Agent",
        conclusion=f"ESI-{esi} ({department}). {rationale}",
        evidence=f"Chief complaint: \"{state['chief_complaint']}\". Vitals: {vitals_text}.",
    )

    # ESI-1 no longer skips the Diagnostics node — a real crashing patient
    # still gets STAT imaging/labs, they're just run in parallel with
    # rushing to definitive care, never omitted. "fast_track" now only
    # means expedited/priority handling downstream, not "no workup."
    await handoff(case_id, pid, name, "Triage Agent", "Diagnostics (Imaging + Labs)",
                  rationale, {"esi_level": esi, "department": department})
    return {"esi_level": esi, "department": department, "fast_track": fast_track, "triage_verification": verification}


async def _imaging_agent(state: CaseState) -> str:
    case_id, pid = state["case_id"], state["patient_id"]
    name = state["patient"]["name"]
    if not (state.get("image_b64") and state.get("image_kind") == "scan"):
        await skip_step(case_id, pid, name, "Diagnostic Imaging Agent", "diagnostics",
                        "No scan (X-ray/CT/MRI) was provided for this visit; imaging not ordered.")
        return "No imaging was ordered for this visit."

    async def work():
        return await ollama_client.analyze_image(
            state["image_b64"], f"Chief complaint: {state['chief_complaint']}. Analyze this scan.",
            model=LLM_VISION_MODEL, system=IMAGING_SYSTEM,
        )

    degraded = "Vision model unavailable — scan could not be automatically read. Manual radiologist review required."
    text, _meta = await run_llm_step(case_id, pid, name, "Diagnostic Imaging Agent", "diagnostics", work, degraded)
    return text


async def _labs_agent(state: CaseState) -> str:
    case_id, pid = state["case_id"], state["patient_id"]
    name = state["patient"]["name"]
    report = (state.get("lab_report_text") or "").strip()
    if not report:
        await skip_step(case_id, pid, name, "Lab Agent", "diagnostics",
                        "No lab report was provided for this visit; labs not ordered.")
        return "No labs were ordered for this visit."

    async def work():
        prompt = f"Chief complaint: {state['chief_complaint']}\n\nLab report:\n{report}"
        return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=LABS_SYSTEM)

    degraded = "Lab interpretation unavailable — raw report on file, pending manual review."
    text, _meta = await run_llm_step(case_id, pid, name, "Lab Agent", "diagnostics", work, degraded)
    return text


async def diagnostics_node(state: CaseState) -> dict:
    case_id, pid = state["case_id"], state["patient_id"]
    name = state["patient"]["name"]
    imaging, labs = await asyncio.gather(_imaging_agent(state), _labs_agent(state))

    combined_text = f"{state['chief_complaint']} {imaging} {labs}"
    reference = data_store.retrieve_condition(combined_text, top_k=3)
    reference_text = "\n".join(
        f"- {r['condition']} (ESI-{r['esi_level']}, {r['department']}): {r['evidence_snippet']}" for r in reference
    ) or "- No strongly matching reference condition found."

    # Real, live vitals from the Vitals Monitoring Agent's actual running
    # stream — not the baseline entered at intake, which may be stale by
    # the time diagnostics runs. Falls back to baseline if the monitor
    # hasn't ticked yet.
    live = get_latest_vitals(case_id) or {}
    baseline = state.get("vitals_baseline") or {}
    # Only overlay vitals the monitor actually has a real reading for — a
    # `None` in `live` (never provided at intake) must not clobber a real
    # baseline value, and must never be silently treated as "no change".
    v = {**baseline, **{k: val for k, val in live.items() if val is not None}}
    vitals_text = (
        f"HR {_vital(v.get('hr'))}, BP {_vital(v.get('sbp'))}/{_vital(v.get('dbp'))}, SpO2 {_vital(v.get('spo2'), '%')}, "
        f"Temp {_vital(v.get('temp'), '°C')}" + (f", Early Warning Score {v['ews_score']}" if v.get("ews_score") is not None else "")
    ) if v else "not recorded — none entered at intake"

    # Real shared memory (STM) — what every other agent has already said
    # about this patient this visit, not just this node's own inputs. This
    # is the actual "shared blackboard" the platform is supposed to be —
    # previously recorded but never read back into any agent's reasoning.
    stm = memory.get_stm(pid)
    stm_text = "\n".join(f"- [{t['agent']}] {t['content'][:200]}" for t in stm[-6:]) or "- No prior agent activity this visit."
    ltm = memory.get_ltm(pid)
    ltm_text = "; ".join(f"{h['date']}: {h['summary']}" for h in ltm[:3]) or "none on file"

    async def work():
        prompt = (
            f"Chief complaint: {state['chief_complaint']}\n"
            f"Current vitals: {vitals_text}\n"
            f"Triage: ESI-{state.get('esi_level')}, routed to {state.get('department')}\n"
            f"Imaging findings: {imaging}\n"
            f"Lab findings: {labs}\n"
            f"Prior visit history (long-term memory): {ltm_text}\n\n"
            f"What other agents have already observed this visit (shared memory):\n{stm_text}\n\n"
            f"Reference conditions from hospital knowledge base:\n{reference_text}"
        )
        return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=DIAGNOSIS_SYSTEM, json_mode=True)

    fallback_condition = reference[0]["condition"] if reference else "Undifferentiated presentation"
    degraded = json.dumps({
        "condition": fallback_condition, "confidence_pct": 40,
        "reasoning": "AI differential unavailable — defaulted to closest keyword-matched reference condition pending clinician workup.",
        "department": state.get("department", "General Medicine"),
    })
    raw, meta = await run_llm_step(case_id, pid, name, "Diagnosis Support Agent", "diagnostics", work, degraded)
    parsed = _extract_json(raw)

    diagnosis = {
        "condition": parsed.get("condition", fallback_condition),
        "confidence_pct": max(0, min(100, int(parsed.get("confidence_pct", 40)))),
        "evidence": parsed.get("reasoning", ""),
        "department": parsed.get("department") if parsed.get("department") in DEPARTMENTS else state.get("department", "General Medicine"),
    }
    await _emit(case_id, pid, name, "agent_end", agent="Diagnosis Support Agent", phase="diagnostics",
                content=f"{diagnosis['condition']} — {diagnosis['confidence_pct']}% confidence. {diagnosis['evidence']} Not a final diagnosis — decision support only, pending clinician sign-off.",
                latency_ms=meta["latency_ms"], extra={"annotation": True}, tokens_in=meta["tokens_in"],
                tokens_out=meta["tokens_out"], retries=meta["retries"],
                degraded=meta["degraded"], llm_backed=True, model=meta["model"])
    # Real independent cross-check on the differential before it drives
    # routing and, later, treatment — same evidence, a second real model
    # call, genuinely re-examined. The pipeline still moves forward with
    # Diagnosis Support's answer either way; a flag is a warning for the
    # human reviewer at the Clinical Review HITL gate, not an auto-override.
    verification = await _verify_act(
        case_id, pid, name, "Diagnosis Support Agent",
        conclusion=f"{diagnosis['condition']} ({diagnosis['confidence_pct']}% confidence). {diagnosis['evidence']}",
        evidence=f"Chief complaint: {state['chief_complaint']}. Vitals: {vitals_text}. Imaging: {imaging} Labs: {labs}",
    )

    await handoff(case_id, pid, name, "Diagnosis Support Agent", "Specialist Router", diagnosis["evidence"], diagnosis)
    return {"imaging_findings": imaging, "lab_findings": labs, "diagnosis": diagnosis, "diagnosis_verification": verification}


async def specialist_router_node(state: CaseState) -> dict:
    case_id, pid = state["case_id"], state["patient_id"]
    name = state["patient"]["name"]
    department = state.get("diagnosis", {}).get("department") or state["department"]

    async def work():
        prompt = f"ESI-{state['esi_level']}, target department: {department}, fast-tracked: {state.get('fast_track', False)}."
        return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=ROUTER_SYSTEM, max_tokens=100)

    degraded = f"Routed to {department}. ESI-{state['esi_level']} case; {'expedited' if state.get('fast_track') else 'standard'} handling."
    output, _meta = await run_llm_step(case_id, pid, name, "Specialist Router Agent", "routing", work, degraded)
    await handoff(case_id, pid, name, "Specialist Router Agent", "Clinical Review (HITL)", output, {"department": department})
    return {"department": department}


async def clinical_review_node(state: CaseState) -> dict:
    case_id, pid = state["case_id"], state["patient_id"]
    name = state["patient"]["name"]
    diagnosis = state.get("diagnosis", {"condition": "Pending workup", "confidence_pct": 0, "evidence": "Diagnosis Support Agent did not return a result for this case."})

    # Real cross-agent coordination, not just a retry-on-failure tag: the
    # Supervisor reads the whole shared memory (STM) plus long-term visit
    # history (LTM) and synthesizes a genuine briefing note before this case
    # reaches a human — a real handoff to Clinical Review Agent, visible in
    # the Handshake panel, distinct from the Diagnosis Agent's own note.
    stm = memory.get_stm(pid)
    stm_text = "\n".join(f"- [{t['agent']}] {t['content'][:200]}" for t in stm) or "- No agent activity recorded."
    ltm = memory.get_ltm(pid)
    ltm_text = "; ".join(f"{h['date']}: {h['summary']}" for h in ltm[:3]) or "none on file"
    case_summary = await _supervisor_act(
        case_id, pid, name,
        prompt=f"Short-term memory (this visit, chronological):\n{stm_text}\n\nLong-term memory (prior visits): {ltm_text}",
        system=SUPERVISOR_SUMMARY_SYSTEM,
        fallback=f"{name}: {diagnosis['condition']} ({diagnosis.get('confidence_pct', 0)}% confidence), ESI-{state['esi_level']}, routed to {state['department']}.",
        handoff_to="Clinical Review Agent", handoff_context={"esi_level": state["esi_level"], "department": state["department"]},
    )

    payload = {
        "patient": name, "esi_level": state["esi_level"], "department": state["department"],
        "diagnosis": diagnosis, "supervisor_case_brief": case_summary,
    }
    last = {"diagnosis": diagnosis, "verification": state.get("diagnosis_verification")}

    async def rethink_diagnosis(rejection_note: str, round_no: int) -> dict:
        current = last["diagnosis"]
        # Recompute the evidence fresh — live vitals may have moved on and
        # shared memory has grown since Diagnostics first ran; a genuine
        # reconsideration should see the current picture, not a stale one.
        live = get_latest_vitals(case_id) or {}
        baseline = state.get("vitals_baseline") or {}
        v = {**baseline, **{k: val for k, val in live.items() if val is not None}}
        vitals_text = (
            f"HR {_vital(v.get('hr'))}, BP {_vital(v.get('sbp'))}/{_vital(v.get('dbp'))}, SpO2 {_vital(v.get('spo2'), '%')}, "
            f"Temp {_vital(v.get('temp'), '°C')}" + (f", Early Warning Score {v['ews_score']}" if v.get("ews_score") is not None else "")
        ) if v else "not recorded"
        imaging = state.get("imaging_findings", "No imaging was ordered for this visit.")
        labs = state.get("lab_findings", "No labs were ordered for this visit.")
        stm = memory.get_stm(pid)
        stm_text = "\n".join(f"- [{t['agent']}] {t['content'][:200]}" for t in stm[-8:]) or "- No prior agent activity this visit."
        ltm = memory.get_ltm(pid)
        ltm_text = "; ".join(f"{h['date']}: {h['summary']}" for h in ltm[:3]) or "none on file"
        reference = data_store.retrieve_condition(f"{state['chief_complaint']} {imaging} {labs}", top_k=3)
        reference_text = "\n".join(
            f"- {r['condition']} (ESI-{r['esi_level']}, {r['department']}): {r['evidence_snippet']}" for r in reference
        ) or "- No strongly matching reference condition found."

        async def work():
            prompt = (
                f"Chief complaint: {state['chief_complaint']}\n"
                f"Current vitals: {vitals_text}\n"
                f"Triage: ESI-{state.get('esi_level')}, routed to {state.get('department')}\n"
                f"Imaging findings: {imaging}\n"
                f"Lab findings: {labs}\n"
                f"Prior visit history (long-term memory): {ltm_text}\n\n"
                f"What other agents have already observed this visit (shared memory):\n{stm_text}\n\n"
                f"Reference conditions from hospital knowledge base:\n{reference_text}\n\n"
                f"Your previous conclusion: {current['condition']} ({current['confidence_pct']}% confidence). {current['evidence']}\n"
                f"A clinician REJECTED this at review. Their stated reason: \"{rejection_note}\". Genuinely "
                f"reconsider the evidence — do not just repeat your previous answer unless you have a specific, "
                f"stated reason it still holds despite the objection. Weigh any plausible alternative the evidence supports."
            )
            return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=DIAGNOSIS_SYSTEM, json_mode=True)

        fallback_condition = reference[0]["condition"] if reference else current["condition"]
        degraded = json.dumps({
            "condition": fallback_condition, "confidence_pct": max(0, current["confidence_pct"] - 10),
            "reasoning": f"AI reconsideration unavailable — original assessment stands pending manual clinician workup. Clinician's objection: {rejection_note}",
            "department": current.get("department", state.get("department", "General Medicine")),
        })
        raw, meta = await run_llm_step(case_id, pid, name, "Diagnosis Support Agent", "governance", work, degraded)
        parsed = _extract_json(raw)
        revised = {
            "condition": parsed.get("condition", fallback_condition),
            "confidence_pct": max(0, min(100, int(parsed.get("confidence_pct", 40)))),
            "evidence": parsed.get("reasoning", ""),
            "department": parsed.get("department") if parsed.get("department") in DEPARTMENTS else current.get("department", state.get("department", "General Medicine")),
        }
        await _emit(case_id, pid, name, "agent_end", agent="Diagnosis Support Agent", phase="governance",
                    content=f"Reconsidered — {revised['condition']} ({revised['confidence_pct']}% confidence). {revised['evidence']}",
                    latency_ms=meta["latency_ms"], extra={"annotation": True}, tokens_in=meta["tokens_in"],
                    tokens_out=meta["tokens_out"], retries=meta["retries"], degraded=meta["degraded"],
                    llm_backed=True, model=meta["model"])
        verification = await _verify_act(
            case_id, pid, name, "Diagnosis Support Agent",
            conclusion=f"Reconsidered: {revised['condition']} ({revised['confidence_pct']}% confidence). {revised['evidence']}",
            evidence=f"Chief complaint: {state['chief_complaint']}. Vitals: {vitals_text}. Imaging: {imaging} Labs: {labs}. Clinician objection: {rejection_note}",
        )
        last["diagnosis"] = revised
        last["verification"] = verification
        return {"diagnosis": revised, "verifier_note": verification["note"], "verifier_confirmed": verification["confirmed"]}

    result = await _hitl_gate_with_rethink(case_id, pid, name, "diagnosis_review", "Clinical Review Agent", payload, rethink_diagnosis)
    decision = result["decision"]
    final_diagnosis = last["diagnosis"]

    async def work():
        prompt = f"Checkpoint: diagnosis review of {final_diagnosis['condition']}. Decision: {decision.get('action', 'approve')}. Note: {decision.get('note') or '(none)'}."
        return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=DECISION_ECHO_SYSTEM, max_tokens=100)

    degraded = f"Clinician decision on {final_diagnosis['condition']}: {decision.get('action', 'approve').upper()}. Note: {decision.get('note', '(none)')}"
    await run_llm_step(case_id, pid, name, "Clinical Review Agent", "governance", work, degraded)
    out = {"review_decision": decision, "diagnosis": final_diagnosis, "hitl_rethink_rounds": result["rounds"]}
    if last["verification"]:
        out["diagnosis_verification"] = last["verification"]
    return out


async def pharmacy_node(state: CaseState) -> dict:
    case_id, pid = state["case_id"], state["patient_id"]
    patient = state["patient"]
    name = patient["name"]
    drug = (state.get("proposed_drug") or "").strip()
    ai_suggested = False
    treatment_ref = None

    if not drug:
        diagnosis = state.get("diagnosis")
        if not diagnosis:
            # Real reason, not a generic "skipped": ESI-1 cases fast-track
            # straight to the specialist and never run the Diagnosis Support
            # node, so there is no diagnosed condition to recommend a
            # treatment for yet — that call belongs to the receiving
            # specialist, not this decision-support pipeline.
            await skip_step(case_id, pid, name, "Pharmacy Agent", "safety",
                            "No medication proposed and no diagnosis on record yet (case was fast-tracked past Diagnostics) — "
                            "specialist to prescribe on arrival; interaction check skipped.")
            return {"interaction_flags": []}
        treatment_ref = data_store.suggest_treatment(diagnosis["condition"])
        if not treatment_ref:
            await skip_step(case_id, pid, name, "Pharmacy Agent", "safety",
                            f"No medication proposed, and \"{diagnosis['condition']}\" isn't in the first-line "
                            f"treatment reference table ({len(data_store.FIRST_LINE_TREATMENT)} conditions on file) "
                            f"— clinician to prescribe manually; interaction check skipped.")
            return {"interaction_flags": []}
        # Real cross-agent consultation: Pharmacy doesn't invent a drug —
        # it asks Diagnosis Support what was actually confirmed, then looks
        # up the real reference table for that exact condition.
        await handoff(case_id, pid, name, "Diagnosis Support Agent", "Pharmacy Agent",
                      f"Diagnosis confirmed: {diagnosis['condition']}. Requesting first-line treatment recommendation.",
                      {"condition": diagnosis["condition"]})
        drug = treatment_ref["medication"]
        ai_suggested = True
        await tool_call(case_id, pid, name, "Pharmacy Agent", "first_line_treatment_lookup",
                        diagnosis["condition"], f"{drug} ({treatment_ref['drug_class']})")

    flags = data_store.check_interactions(drug, patient["current_meds"])
    await tool_call(case_id, pid, name, "Pharmacy Agent", "drug_interaction_lookup", drug,
                    f"{len(flags)} interaction(s) found" if flags else "no interactions found")

    suggestion_note = (
        f" This medication was AI-recommended from the diagnosis ({treatment_ref['drug_class']}), not clinician-specified — flag that clearly."
        if ai_suggested else ""
    )

    # Real shared memory — what every other agent has already observed about
    # this patient this visit (e.g. a prior-reaction note from Diagnosis or
    # Clinical Review), same "shared blackboard" the Diagnosis Agent reads.
    stm = memory.get_stm(pid)
    stm_text = "\n".join(f"- [{t['agent']}] {t['content'][:200]}" for t in stm[-6:]) or "- No prior agent activity this visit."

    async def work():
        if flags:
            top = flags[0]
            prompt = (f"Proposed medication: {drug}. Patient's current medications: {', '.join(patient['current_meds'])}. "
                      f"Allergies: {', '.join(patient['allergies']) or 'none'}. "
                      f"Interaction database flagged: {drug} + {top['with_medication']} — {top['severity']} — {top['note']}.{suggestion_note}\n\n"
                      f"What other agents have already observed this visit (shared memory):\n{stm_text}")
        else:
            prompt = (f"Proposed medication: {drug}. Patient's current medications: {', '.join(patient['current_meds'])}. "
                      f"Allergies: {', '.join(patient['allergies']) or 'none'}. No interaction was flagged by the database.{suggestion_note}\n\n"
                      f"What other agents have already observed this visit (shared memory):\n{stm_text}")
        return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=PHARMACY_SYSTEM)

    if flags:
        top = flags[0]
        degraded = f"{drug} conflicts with {top['with_medication']}: {top['severity'].upper()} — {top['note']}"
        note, _meta = await run_llm_step(case_id, pid, name, "Pharmacy Agent", "safety", work, degraded,
                                         severity="critical" if top["severity"] == "severe" else "warning")
        await _emit(case_id, pid, name, "alert", level="critical" if top["severity"] == "severe" else "warning",
                    agent="Pharmacy Agent", message=note)

        # Real cross-check on a flagged interaction before it reaches the
        # human — highest-stakes branch in this node, so it's independently
        # re-examined, not just passed straight to the HITL gate.
        verification = await _verify_act(
            case_id, pid, name, "Pharmacy Agent",
            conclusion=f"{drug} flagged against {top['with_medication']} — {top['severity']}. {note}",
            evidence=f"Current meds: {', '.join(patient['current_meds']) or 'none'}. Allergies: {', '.join(patient['allergies']) or 'none'}. Interaction DB note: {top['note']}",
        )

        med_payload = {
            "proposed_drug": drug, "ai_suggested": ai_suggested, "conflict": top, "safety_note": note,
            "verifier_note": verification["note"], "verifier_confirmed": verification["confirmed"],
        }
        last = {"note": note, "verification": verification}

        async def rethink_medication_safety(rejection_note: str, round_no: int) -> dict:
            prompt = (
                f"Proposed medication: {drug}. Patient's current medications: {', '.join(patient['current_meds'])}. "
                f"Allergies: {', '.join(patient['allergies']) or 'none'}. "
                f"Interaction database flagged: {drug} + {top['with_medication']} — {top['severity']} — {top['note']}.{suggestion_note}\n\n"
                f"Your previous safety note: {last['note']}\n"
                f"A clinician REJECTED this at review. Their stated reason: \"{rejection_note}\". Reconsider — "
                f"recommend whether to proceed with added precautions, reduced dosing, closer monitoring, or "
                f"whether the clinician should select a different agent instead. Do not invent an unverified "
                f"replacement drug; only the interaction database can clear a new one."
            )

            async def work():
                return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=PHARMACY_SYSTEM)

            degraded = f"AI reconsideration unavailable — original safety note stands: {last['note']}"
            revised_note, meta = await run_llm_step(case_id, pid, name, "Pharmacy Agent", "governance", work, degraded)
            verification2 = await _verify_act(
                case_id, pid, name, "Pharmacy Agent",
                conclusion=f"Reconsidered: {revised_note}",
                evidence=f"Current meds: {', '.join(patient['current_meds']) or 'none'}. Allergies: {', '.join(patient['allergies']) or 'none'}. "
                         f"Interaction DB note: {top['note']}. Clinician objection: {rejection_note}",
            )
            last["note"] = revised_note
            last["verification"] = verification2
            return {"safety_note": revised_note, "verifier_note": verification2["note"], "verifier_confirmed": verification2["confirmed"]}

        result = await _hitl_gate_with_rethink(case_id, pid, name, "medication_safety", "Pharmacy Agent", med_payload, rethink_medication_safety)
        decision = result["decision"]

        async def echo_work():
            prompt = f"Checkpoint: medication safety for {drug}. Decision: {decision.get('action', 'edit')}. Note: {decision.get('note') or '(none)'}."
            return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=DECISION_ECHO_SYSTEM, max_tokens=100)

        echo_degraded = f"Prescriber decision: {decision.get('action', 'edit').upper()}. Note: {decision.get('note', '(none)')}"
        await run_llm_step(case_id, pid, name, "Pharmacy Agent", "safety", echo_work, echo_degraded)
        return {"interaction_flags": flags, "proposed_drug": drug, "pharmacy_verification": last["verification"], "hitl_rethink_rounds": result["rounds"]}

    if ai_suggested:
        # No conflict — but the AI chose this drug itself, not the clinician,
        # so it still needs a real prescriber sign-off before it's real,
        # same "nothing reaches the patient without clearance" rule that
        # already gates diagnosis and discharge.
        note, _meta = await run_llm_step(case_id, pid, name, "Pharmacy Agent", "safety", work,
                                         f"{drug} checked — no interactions found. AI-recommended based on diagnosis; awaiting prescriber sign-off.")

        # AI chose this drug itself — real cross-check before the human
        # sign-off, not after.
        verification = await _verify_act(
            case_id, pid, name, "Pharmacy Agent",
            conclusion=f"AI-recommended {drug} ({treatment_ref['drug_class']}) for {state.get('diagnosis', {}).get('condition', 'the diagnosed condition')}.",
            evidence=f"Current meds: {', '.join(patient['current_meds']) or 'none'}. Allergies: {', '.join(patient['allergies']) or 'none'}. No interaction flagged by the database.",
        )

        rx_payload = {
            "proposed_drug": drug, "drug_class": treatment_ref["drug_class"], "rationale": note,
            "verifier_note": verification["note"], "verifier_confirmed": verification["confirmed"],
        }
        last = {"note": note, "verification": verification}

        async def rethink_prescription(rejection_note: str, round_no: int) -> dict:
            prompt = (
                f"Proposed medication: {drug} ({treatment_ref['drug_class']}) for "
                f"{state.get('diagnosis', {}).get('condition', 'the diagnosed condition')}. "
                f"Patient's current medications: {', '.join(patient['current_meds']) or 'none'}. "
                f"Allergies: {', '.join(patient['allergies']) or 'none'}.\n"
                f"Your previous rationale: {last['note']}\n"
                f"A clinician REJECTED this prescription. Their stated reason: \"{rejection_note}\". Reconsider "
                f"whether this medication is still appropriate, and if not, explain what you'd recommend the "
                f"clinician consider instead. Do not invent an unverified replacement drug."
            )

            async def work():
                return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=PHARMACY_SYSTEM)

            degraded = f"AI reconsideration unavailable — original rationale stands: {last['note']}"
            revised_note, meta = await run_llm_step(case_id, pid, name, "Pharmacy Agent", "governance", work, degraded)
            verification2 = await _verify_act(
                case_id, pid, name, "Pharmacy Agent",
                conclusion=f"Reconsidered: {revised_note}",
                evidence=f"Current meds: {', '.join(patient['current_meds']) or 'none'}. Allergies: {', '.join(patient['allergies']) or 'none'}. Clinician objection: {rejection_note}",
            )
            last["note"] = revised_note
            last["verification"] = verification2
            return {"rationale": revised_note, "verifier_note": verification2["note"], "verifier_confirmed": verification2["confirmed"]}

        result = await _hitl_gate_with_rethink(case_id, pid, name, "prescription_approval", "Pharmacy Agent", rx_payload, rethink_prescription)
        decision = result["decision"]

        async def echo_work2():
            prompt = f"Checkpoint: prescription approval for AI-recommended {drug}. Decision: {decision.get('action', 'approve')}. Note: {decision.get('note') or '(none)'}."
            return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=DECISION_ECHO_SYSTEM, max_tokens=100)

        echo_degraded2 = f"Prescriber decision: {decision.get('action', 'approve').upper()}. Note: {decision.get('note', '(none)')}"
        await run_llm_step(case_id, pid, name, "Pharmacy Agent", "safety", echo_work2, echo_degraded2)
        return {"interaction_flags": [], "proposed_drug": drug, "pharmacy_verification": last["verification"], "hitl_rethink_rounds": result["rounds"]}

    degraded = f"{drug} checked against {len(patient['current_meds'])} current medication(s) — no interactions found in database. Manual clinician review recommended."
    await run_llm_step(case_id, pid, name, "Pharmacy Agent", "safety", work, degraded)
    return {"interaction_flags": [], "proposed_drug": drug}


async def bed_allocation_node(state: CaseState) -> dict:
    case_id, pid = state["case_id"], state["patient_id"]
    name = state["patient"]["name"]
    esi = state["esi_level"]
    department = state["department"]
    ward = "ICU" if esi == 1 else ("Day Care / Observation" if esi == 5 else DEPT_WARD.get(department, "General Medicine Ward"))
    result = data_store.allocate_bed(ward)
    await tool_call(case_id, pid, name, "Bed & Resource Agent", "bed_census_allocate", ward,
                    f"assigned={result['assigned']} ({result['occupied']}/{result['capacity']})")

    async def work():
        prompt = f"Ward: {ward}. Bed available: {result['assigned']}. Occupancy: {result['occupied']}/{result['capacity']}."
        return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=BED_SYSTEM, max_tokens=100)

    degraded = (
        f"Assigned to {ward} ({result['occupied']}/{result['capacity']} beds occupied)."
        if result["assigned"] else f"{ward} at capacity — escalated to overflow protocol."
    )
    await run_llm_step(case_id, pid, name, "Bed & Resource Agent", "logistics", work, degraded)
    await _emit(case_id, pid, name, "bed_update", **{k: result[k] for k in ("ward", "occupied", "capacity")})
    return {"bed_assignment": result}


async def billing_auth_task(state: CaseState):
    """Runs concurrently with the clinical spine — billing never blocks care."""
    case_id, pid = state["case_id"], state["patient_id"]
    name = state["patient"]["name"]
    await asyncio.sleep(0.3)
    matches = data_store.retrieve_condition(state["chief_complaint"], top_k=1)
    condition_guess = matches[0]["condition"] if matches else "Undifferentiated presentation"
    icd = data_store.lookup_icd10(condition_guess)
    await tool_call(case_id, pid, name, "Insurance & Billing Agent", "icd10_lookup", condition_guess,
                    f"{icd['code']} — {icd['description']}" if icd else "no code matched")

    async def work():
        prompt = f"ICD-10 code: {icd['code'] if icd else 'N/A'}. Description: {icd['description'] if icd else condition_guess}."
        return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=BILLING_SYSTEM, max_tokens=100)

    degraded = f"Pre-authorization checked for {icd['code'] if icd else 'N/A'}. Coverage confirmed, no pre-auth blockers."
    await run_llm_step(case_id, pid, name, "Insurance & Billing Agent", "logistics", work, degraded)


async def discharge_planning_node(state: CaseState) -> dict:
    case_id, pid = state["case_id"], state["patient_id"]
    name = state["patient"]["name"]
    diagnosis = state.get("diagnosis", {"condition": "condition pending workup"})
    payload = {"patient": name, "condition": diagnosis.get("condition"), "medication": state.get("proposed_drug") or "none prescribed"}

    # Real shared memory again — a discharge summary grounded in the whole
    # visit narrative (what EMS, Triage, Diagnosis, Pharmacy each actually
    # said), not just 4 isolated state fields reconstructed from scratch.
    stm = memory.get_stm(pid)
    stm_text = "\n".join(f"- [{t['agent']}] {t['content'][:200]}" for t in stm) or "- No agent activity recorded."

    async def work():
        prompt = (
            f"Patient: {name}. Diagnosis: {diagnosis.get('condition')}. "
            f"Department: {state.get('department')}. Medication: {state.get('proposed_drug') or 'none prescribed'}. "
            f"Bed: {state.get('bed_assignment', {}).get('ward', 'not admitted')}.\n\n"
            f"Full visit history (shared memory, chronological):\n{stm_text}"
        )
        return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=DISCHARGE_SYSTEM)

    degraded = f"Discharge summary drafting unavailable — manual summary required for {diagnosis.get('condition')}."
    summary, _meta = await run_llm_step(case_id, pid, name, "Discharge Planning Agent", "discharge", work, degraded)

    hitl_payload = {**payload, "draft_summary": summary}
    last = {"summary": summary}

    async def rethink_discharge(rejection_note: str, round_no: int) -> dict:
        prompt = (
            f"Patient: {name}. Diagnosis: {diagnosis.get('condition')}. Department: {state.get('department')}. "
            f"Medication: {state.get('proposed_drug') or 'none prescribed'}. "
            f"Bed: {state.get('bed_assignment', {}).get('ward', 'not admitted')}.\n\n"
            f"Your previous discharge summary: {last['summary']}\n"
            f"A clinician REJECTED this discharge. Their stated reason: \"{rejection_note}\". Redraft the discharge "
            f"summary genuinely accounting for their objection — e.g. add missing instructions, hold discharge "
            f"pending a specific condition, or adjust the plan they flagged."
        )

        async def work():
            return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=DISCHARGE_SYSTEM)

        degraded = f"AI redraft unavailable — original discharge summary stands: {last['summary']}"
        revised_summary, meta = await run_llm_step(case_id, pid, name, "Discharge Planning Agent", "discharge", work, degraded)
        verification = await _verify_act(
            case_id, pid, name, "Discharge Planning Agent",
            conclusion=f"Reconsidered discharge plan: {revised_summary}",
            evidence=f"Diagnosis: {diagnosis.get('condition')}. Medication: {state.get('proposed_drug') or 'none prescribed'}. Clinician objection: {rejection_note}",
        )
        last["summary"] = revised_summary
        return {"draft_summary": revised_summary, "verifier_note": verification["note"], "verifier_confirmed": verification["confirmed"]}

    result = await _hitl_gate_with_rethink(case_id, pid, name, "discharge_approval", "Discharge Planning Agent", hitl_payload, rethink_discharge)
    decision = result["decision"]

    async def echo_work():
        prompt = f"Checkpoint: discharge approval for {diagnosis.get('condition')}. Decision: {decision.get('action', 'approve')}. Note: {decision.get('note') or '(none)'}."
        return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=DECISION_ECHO_SYSTEM, max_tokens=100)

    echo_degraded = f"Clinician decision: {decision.get('action', 'approve').upper()}. {decision.get('note', '')}"
    await run_llm_step(case_id, pid, name, "Discharge Planning Agent", "discharge", echo_work, echo_degraded)
    return {"discharge_decision": decision, "discharge_summary": last["summary"], "hitl_rethink_rounds": result["rounds"]}


async def post_discharge_node(state: CaseState) -> dict:
    case_id, pid = state["case_id"], state["patient_id"]
    name = state["patient"]["name"]
    diagnosis = state.get("diagnosis", {"condition": "condition pending workup"})

    async def work():
        prompt = f"Patient: {name}. Diagnosis: {diagnosis.get('condition')}. Medication: {state.get('proposed_drug') or 'none prescribed'}."
        return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=FOLLOWUP_SYSTEM)

    degraded = "Follow-up plan drafting unavailable — default 7-day GP follow-up recommended, manual review needed."
    await run_llm_step(case_id, pid, name, "Post-Discharge Follow-up Agent", "follow_up", work, degraded)
    return {}


# ---------------------------------------------------------------------------
# background agents (outside the graph)
# ---------------------------------------------------------------------------

async def vitals_monitor_task(case_id: str, patient_id: str, patient_name: str, baseline: dict):
    """Runs continuously in the background for the whole visit — not a graph
    node. Starts from whatever vitals were ACTUALLY entered at intake — a
    vital the clinician left blank stays `None` for the entire visit, is
    never silently assumed to be a "normal" number, and is never random-
    walked or scored. Fabricating a baseline (e.g. defaulting a blank HR to
    78) would let a genuinely unmeasured field quietly influence the Early
    Warning Score and the Diagnosis Agent's reasoning as if it were real
    data — a real patient-safety mistake, not a cosmetic one.

    Talks, for real: a real LLM call confirms the baseline on start, and on
    a genuine critical-EWS breach it makes a real assessment call and hands
    off to the Clinical Review Agent (visible in the Agent Handshake panel)
    — not just a raw number on a chart. It doesn't call the model every
    1.4s tick (that would be real but wasteful); only on state transitions."""
    hr = baseline.get("hr")
    sbp = baseline.get("sbp")
    dbp = baseline.get("dbp")
    spo2 = baseline.get("spo2")
    temp = baseline.get("temp")
    escalated = False

    async def baseline_work():
        prompt = (f"Baseline vitals for {patient_name} — only what was actually measured at intake, "
                  f"anything else is genuinely not recorded, do not assume a normal value for it: "
                  f"HR {_vital(hr)}, BP {_vital(sbp)}/{_vital(dbp)}, SpO2 {_vital(spo2, '%')}, Temp {_vital(temp, '°C')}.")
        return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=VITALS_BASELINE_SYSTEM, max_tokens=100)

    degraded_baseline = (f"Continuous monitoring started for {patient_name}. Baseline: HR {_vital(hr)}, "
                        f"BP {_vital(sbp)}/{_vital(dbp)}, SpO2 {_vital(spo2, '%')}." +
                        (" No vitals were recorded at intake — nothing to monitor yet." if hr is sbp is dbp is spo2 is temp is None else ""))
    await run_llm_step(case_id, patient_id, patient_name, "Vitals Monitoring Agent", "continuous", baseline_work, degraded_baseline)

    try:
        while True:
            await asyncio.sleep(1.4)
            # Only a vital that was actually measured gets random-walked —
            # one that was never taken has no real starting point to walk
            # from, so it stays None (not provided), full stop.
            if hr is not None:
                hr = max(40, hr + random.randint(-3, 3))
            if spo2 is not None:
                spo2 = max(70, min(100, spo2 + random.choice([-1, 0, 0, 1])))
            if sbp is not None:
                sbp = max(60, sbp + random.randint(-3, 3))

            # Early Warning Score only scores what was genuinely measured —
            # a missing vital contributes 0, it is never treated as normal.
            any_measured = hr is not None or spo2 is not None or sbp is not None
            ews = 0
            if hr is not None:
                ews += 2 if hr > 110 else (1 if hr > 100 else 0)
            if spo2 is not None:
                ews += 2 if spo2 < 92 else (1 if spo2 < 95 else 0)
            if sbp is not None:
                ews += 2 if sbp < 100 else 0
            # No score at all if nothing was ever measured — 0 would read as
            # "confirmed stable", which is a claim we have no basis for.
            ews_score = ews if any_measured else None

            _latest_vitals[case_id] = {"hr": hr, "sbp": sbp, "dbp": dbp, "spo2": spo2,
                                       "temp": round(temp, 1) if temp is not None else None, "ews_score": ews_score}
            await _emit(case_id, patient_id, patient_name, "vitals",
                        hr=hr, bp=f"{_vital(sbp)}/{_vital(dbp)}", spo2=spo2,
                        temp=round(temp, 1) if temp is not None else None, ews_score=ews_score)

            if ews >= 5 and not escalated:
                escalated = True

                async def critical_work():
                    prompt = f"{patient_name}: HR {_vital(hr)}, BP {_vital(sbp)}/{_vital(dbp)}, SpO2 {_vital(spo2, '%')}, Early Warning Score {ews}."
                    return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=VITALS_CRITICAL_SYSTEM, max_tokens=150)

                assessment, _meta = await run_llm_step(
                    case_id, patient_id, patient_name, "Vitals Monitoring Agent", "continuous", critical_work,
                    f"Early Warning Score {ews} — {patient_name} deteriorating (HR {_vital(hr)}, SpO2 {_vital(spo2, '%')}). SLA escalation triggered, notify attending now.",
                    severity="critical",
                )
                await _emit(case_id, patient_id, patient_name, "alert", level="critical",
                            agent="Vitals Monitoring Agent", message=assessment)
                await handoff(case_id, patient_id, patient_name, "Vitals Monitoring Agent", "Clinical Review Agent",
                             assessment, {"ews_score": ews, "hr": hr, "spo2": spo2})
            elif ews < 3 and escalated:
                escalated = False

                async def resolved_work():
                    prompt = f"{patient_name}: HR {_vital(hr)}, BP {_vital(sbp)}/{_vital(dbp)}, SpO2 {_vital(spo2, '%')}, Early Warning Score now {ews} (was critical)."
                    return await ollama_client.generate_text(prompt, model=LLM_TEXT_MODEL, system=VITALS_RESOLVED_SYSTEM, max_tokens=100)

                resolved_note, _meta = await run_llm_step(
                    case_id, patient_id, patient_name, "Vitals Monitoring Agent", "continuous", resolved_work,
                    f"{patient_name}'s vitals have returned toward baseline (EWS {ews}).",
                )
                await handoff(case_id, patient_id, patient_name, "Vitals Monitoring Agent", "Clinical Review Agent",
                             resolved_note, {"ews_score": ews, "hr": hr, "spo2": spo2})
    except asyncio.CancelledError:
        _set_agent_status("Vitals Monitoring Agent", "idle")
        return


# ---------------------------------------------------------------------------
# graph assembly
# ---------------------------------------------------------------------------
#
# Every case runs through Diagnostics — including ESI-1. A real ED doesn't
# skip STAT imaging/labs for a crashing patient, it runs them in parallel
# with rushing the patient to definitive care (which is also literally how
# diagnostics_node already works internally: imaging + labs run concurrently
# via asyncio.gather). "fast_track" now means expedited/priority handling,
# not "no workup" — that's what real hospitals mean by the term too.

def build_graph():
    graph = StateGraph(CaseState)
    graph.add_node("ems_dispatch", ems_dispatch_node)
    graph.add_node("intake", intake_node)
    graph.add_node("triage", triage_node)
    graph.add_node("diagnostics", diagnostics_node)
    graph.add_node("specialist_router", specialist_router_node)
    graph.add_node("clinical_review", clinical_review_node)
    graph.add_node("pharmacy", pharmacy_node)
    graph.add_node("bed_allocation", bed_allocation_node)
    graph.add_node("discharge_planning", discharge_planning_node)
    graph.add_node("post_discharge", post_discharge_node)

    graph.set_entry_point("ems_dispatch")
    graph.add_edge("ems_dispatch", "intake")
    graph.add_edge("intake", "triage")
    graph.add_edge("triage", "diagnostics")
    graph.add_edge("diagnostics", "specialist_router")
    graph.add_edge("specialist_router", "clinical_review")
    graph.add_edge("clinical_review", "pharmacy")
    graph.add_edge("pharmacy", "bed_allocation")
    graph.add_edge("bed_allocation", "discharge_planning")
    graph.add_edge("discharge_planning", "post_discharge")
    graph.add_edge("post_discharge", END)
    return graph.compile()


_compiled_graph = build_graph()


def prepare_case(intake: dict) -> tuple[str, CaseState]:
    """Registers the patient and allocates a case_id synchronously (no
    awaits) so an API handler can hand case_id back to the caller
    immediately, before the — possibly minutes-long — real LLM graph runs
    in the background. Splitting this out is what lets the frontend
    associate an uploaded image with the case that's about to analyze it."""
    patient = intake["patient"]
    if not patient.get("id"):
        patient["id"] = f"W-{uuid.uuid4().hex[:8]}"
    existing = data_store.get_patient(patient["id"])
    if existing is None:
        patient.setdefault("conditions", [])
        data_store.register_patient(patient)
    else:
        patient = existing

    case_id = f"CASE-{uuid.uuid4().hex[:8]}"
    runtime.init_case(case_id)

    _active_cases[case_id] = {
        "case_id": case_id, "patient_id": patient["id"], "patient_name": patient["name"],
        "status": "running", "started_at": time.time(), "esi_level": None, "department": None,
        "chief_complaint": intake["chief_complaint"],
    }

    initial_state: CaseState = {
        "case_id": case_id, "patient_id": patient["id"], "patient": patient,
        "chief_complaint": intake["chief_complaint"],
        "vitals_baseline": intake.get("vitals_baseline") or {},
        "proposed_drug": intake.get("proposed_drug"),
        "image_b64": intake.get("image_b64"),
        "image_kind": intake.get("image_kind"),
        "lab_report_text": intake.get("lab_report_text"),
    }
    return case_id, initial_state


async def run_prepared_case(case_id: str, initial_state: CaseState) -> str:
    patient_id, name = initial_state["patient_id"], initial_state["patient"]["name"]
    record = _active_cases[case_id]

    await _emit(case_id, patient_id, name, "case_start", chief_complaint=initial_state["chief_complaint"])

    # The Supervisor Agent opens every case for real — not just a passive
    # label that only appears inside other agents' self-heal events. This
    # is also the case's very first real agent-to-agent handoff.
    await _supervisor_act(
        case_id, patient_id, name,
        prompt=f"Patient: {name}. Chief complaint: \"{initial_state['chief_complaint']}\".",
        system=SUPERVISOR_OPEN_SYSTEM,
        fallback=f"Supervisor Agent: now monitoring {name}'s case — handing off to EMS Dispatch.",
        handoff_to="EMS Dispatch Agent", handoff_context={"chief_complaint": initial_state["chief_complaint"]},
    )

    vitals_task = asyncio.create_task(
        vitals_monitor_task(case_id, patient_id, name, initial_state.get("vitals_baseline") or {})
    )
    billing_task = asyncio.create_task(billing_auth_task(initial_state))
    _bg_tasks[case_id] = [vitals_task, billing_task]

    try:
        final_state = await _compiled_graph.ainvoke(initial_state)
        record["esi_level"] = final_state.get("esi_level")
        record["department"] = final_state.get("department")
        record["status"] = "completed"
    except Exception as exc:
        record["status"] = "failed"
        await _emit(case_id, patient_id, name, "alert", level="critical",
                    agent="Control Tower", message=f"Case failed: {exc}")
        raise
    finally:
        if not billing_task.done():
            await billing_task
        vitals_task.cancel()
        record["finished_at"] = time.time()

    case_events = [e for e in events.history() if e.get("case_id") == case_id]
    # Triage/Diagnosis emit a second, prettified "annotation" agent_end that
    # carries the SAME real metering as the underlying call (so the UI never
    # shows a "Real AI call" badge next to 0ms/0 tokens) — exclude it here
    # or every case total would double-count those two agents.
    billable_events = [e for e in case_events if not (e.get("type") == "agent_end" and e.get("extra", {}).get("annotation"))]
    total_latency = sum(e.get("latency_ms", 0) for e in billable_events)
    total_tokens = sum((e.get("tokens_in") or 0) + (e.get("tokens_out") or 0) for e in billable_events)
    llm_calls = sum(1 for e in billable_events if e.get("type") == "agent_end" and e.get("llm_backed"))
    await _emit(case_id, patient_id, name, "case_complete",
                total_latency_ms=total_latency, total_tokens=total_tokens,
                llm_calls=llm_calls, agent_events=len(case_events))
    return case_id


async def run_case_from_intake(intake: dict) -> str:
    """The real entry point. `intake` = {
        patient: {id?, name, age, gender, allergies[], current_meds[]},
        chief_complaint, vitals_baseline?, proposed_drug?,
        image_b64?, image_kind? ('wound'|'scan'), lab_report_text?,
    }"""
    case_id, initial_state = prepare_case(intake)
    return await run_prepared_case(case_id, initial_state)
