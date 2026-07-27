from __future__ import annotations

import asyncio
import base64
import io
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from . import data_store, events, memory, runtime, multimodal, ollama_client, system_metrics, report_reader
from .agents import pipeline
from .agents.registry import AGENTS

FRONTEND_DIST = Path(__file__).parent.parent / "frontend" / "dist"

app = FastAPI(title="MED_AI — Hospital Command Center")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

_supervisor_task: asyncio.Task | None = None


async def _supervisor_heartbeat():
    """Periodic Supervisor Agent broadcast so the Agent Constellation has a
    live status for every one of the 14 agents, even the idle ones — plus
    real system resource metrics (psutil), not simulated numbers."""
    while True:
        await asyncio.sleep(3.0)
        snapshot = pipeline.agent_status_snapshot()
        await events.publish({
            "case_id": "", "patient_id": "", "patient_name": "",
            "type": "supervisor_heartbeat", "agent_status": snapshot,
            "system_metrics": system_metrics.snapshot(),
        })


@app.on_event("startup")
async def startup():
    global _supervisor_task
    memory.init_db()
    _supervisor_task = asyncio.create_task(_supervisor_heartbeat())


@app.on_event("shutdown")
async def shutdown():
    if _supervisor_task:
        _supervisor_task.cancel()


# ---------------------------------------------------------------------------
# REST API
# ---------------------------------------------------------------------------

@app.post("/api/cases/new")
async def api_new_case(
    name: str = Form(...),
    age: int = Form(...),
    gender: str = Form("U"),
    allergies: str = Form(""),
    current_meds: str = Form(""),
    chief_complaint: str = Form(""),
    proposed_drug: str = Form(""),
    hr: str = Form(""),
    sbp: str = Form(""),
    dbp: str = Form(""),
    spo2: str = Form(""),
    temp: str = Form(""),
    lab_report_text: str = Form(""),
    image_kind: str = Form(""),
    image: UploadFile | None = File(None),
    report_file: UploadFile | None = File(None),
    voice_complaint: UploadFile | None = File(None),
):
    """The real patient-intake endpoint. A doctor (or this demo's UI) submits
    a genuine patient — free-text OR spoken complaint (real Whisper STT),
    optional vitals, and optionally a photo (wound, or an X-ray/CT/MRI scan)
    or an uploaded report (PDF/image, really read — see report_reader.py) or
    pasted lab text — and the case runs through the real 14-agent graph with
    real LLM/vision calls. Errors here are real (bad file, STT failure) and
    are returned as 400s, not silently swallowed."""
    try:
        image_b64 = None
        if image is not None and image.filename:
            contents = await image.read()
            if contents:
                image_b64 = base64.b64encode(contents).decode("utf-8")

        complaint_text = chief_complaint.strip()
        if voice_complaint is not None and voice_complaint.filename:
            audio_bytes = await voice_complaint.read()
            transcript = await multimodal.transcribe_audio(audio_bytes, method="local")
            complaint_text = f"{complaint_text}\n\n[Transcribed from voice]: {transcript}".strip()

        report_text = lab_report_text.strip()
        if report_file is not None and report_file.filename:
            report_bytes = await report_file.read()
            extracted = await report_reader.read_report(report_bytes, report_file.filename)
            report_text = f"{report_text}\n\n{extracted}".strip() if report_text else extracted

        if not complaint_text:
            return {"error": "chief complaint is required — type it or record it"}, 400
    except Exception as e:
        return {"error": f"intake processing failed: {e}"}, 400

    def _num(raw: str, cast):
        raw = raw.strip()
        try:
            return cast(raw) if raw else None
        except ValueError:
            return None

    vitals_baseline = {k: v for k, v in {
        "hr": _num(hr, int), "sbp": _num(sbp, int), "dbp": _num(dbp, int),
        "spo2": _num(spo2, int), "temp": _num(temp, float),
    }.items() if v is not None}

    intake = {
        "patient": {
            "name": name.strip(),
            "age": age,
            "gender": gender.strip() or "U",
            "allergies": [a.strip() for a in allergies.split(",") if a.strip()],
            "current_meds": [m.strip() for m in current_meds.split(",") if m.strip()],
        },
        "chief_complaint": complaint_text,
        "proposed_drug": proposed_drug.strip() or None,
        "vitals_baseline": vitals_baseline,
        "image_b64": image_b64,
        "image_kind": image_kind.strip() or None,
        "lab_report_text": report_text or None,
    }
    case_id, initial_state = pipeline.prepare_case(intake)
    asyncio.create_task(pipeline.run_prepared_case(case_id, initial_state))
    return {"status": "launched", "case_id": case_id}


@app.get("/api/system")
def api_system():
    return system_metrics.snapshot()


@app.get("/api/cases")
def api_list_cases():
    return pipeline.list_cases()


@app.get("/api/patients")
def api_list_patients():
    return data_store.list_patients()


@app.get("/api/memory/{patient_id}")
def api_memory(patient_id: str):
    return memory.memory_snapshot(patient_id)


@app.get("/api/beds")
def api_beds():
    return data_store.bed_snapshot()


@app.get("/api/agents")
def api_agents():
    status = pipeline.agent_status_snapshot()
    return [{**agent, **status.get(agent["name"], {"status": "idle"})} for agent in AGENTS]


@app.get("/api/audit")
def api_audit(limit: int = 500):
    return events.history(limit)


@app.post("/api/cases/{case_id}/pause")
async def api_pause(case_id: str):
    """Real pause — sets the actual asyncio.Event that every agent step
    awaits via `runtime.pause_gate()` before it runs, so the next node in
    the graph genuinely blocks rather than just hiding a status in the UI."""
    ok = runtime.pause_case(case_id)
    if ok:
        case = pipeline.get_case(case_id) or {}
        await events.publish({
            "case_id": case_id, "patient_id": case.get("patient_id", ""),
            "patient_name": case.get("patient_name", ""), "type": "case_paused",
        })
    return {"paused": ok}


@app.post("/api/cases/{case_id}/resume")
async def api_resume(case_id: str):
    ok = runtime.resume_case(case_id)
    if ok:
        case = pipeline.get_case(case_id) or {}
        await events.publish({
            "case_id": case_id, "patient_id": case.get("patient_id", ""),
            "patient_name": case.get("patient_name", ""), "type": "case_resumed",
        })
    return {"resumed": ok}


@app.post("/api/cases/{case_id}/approve")
async def api_approve(case_id: str, body: dict):
    checkpoint = body.get("checkpoint")
    decision = {"action": body.get("action", "approve"), "note": body.get("note", "")}
    ok = runtime.resolve_approval(case_id, checkpoint, decision)
    if ok:
        await events.publish({
            "case_id": case_id, "patient_id": "", "patient_name": "", "type": "hitl_ack",
            "checkpoint": checkpoint, "decision": decision,
        })
    return {"resolved": ok}


# ---------------------------------------------------------------------------
# Multimodal Input/Output
# ---------------------------------------------------------------------------

@app.post("/api/analyze/image")
async def api_analyze_image(file: UploadFile = File(...), prompt: str = "What do you see in this image?"):
    """Ad-hoc image analysis outside a patient case — real vision model call."""
    try:
        contents = await file.read()
        image_b64 = base64.b64encode(contents).decode("utf-8")
        result = await ollama_client.analyze_image(image_b64, prompt=prompt)
        await events.publish({
            "type": "image_analysis",
            "filename": file.filename,
            "analysis": result.text,
        })
        return {"status": "ok", "analysis": result.text, "filename": file.filename, "model": result.model, "latency_ms": result.latency_ms}
    except Exception as e:
        return {"error": str(e)}, 400


@app.post("/api/transcribe/audio")
async def api_transcribe_audio(
    file: UploadFile = File(...),
    method: str = "local",
):
    """Transcribe audio file using Whisper."""
    try:
        contents = await file.read()
        text = await multimodal.transcribe_audio(contents, method=method)
        await events.publish({
            "type": "audio_transcribed",
            "filename": file.filename,
            "text": text,
        })
        return {"status": "ok", "text": text, "filename": file.filename}
    except Exception as e:
        return {"error": str(e)}, 400


@app.post("/api/speak")
async def api_speak(body: dict):
    """Convert text to speech."""
    try:
        text = body.get("text", "")
        method = body.get("method", "pyttsx3")

        audio_bytes = await multimodal.synthesize_speech(text, method=method)
        if not audio_bytes:
            return {"error": "Failed to synthesize speech"}, 400

        return StreamingResponse(
            io.BytesIO(audio_bytes),
            media_type="audio/wav",
            headers={"Content-Disposition": "attachment; filename=response.wav"},
        )
    except Exception as e:
        return {"error": str(e)}, 400


@app.post("/api/query/ollama")
async def api_query_ollama(body: dict):
    """Ad-hoc text generation outside a patient case — real Ollama call."""
    try:
        prompt = body.get("prompt", "")
        model = body.get("model", ollama_client.DEFAULT_TEXT_MODEL)
        system = body.get("system")

        result = await ollama_client.generate_text(prompt=prompt, model=model, system=system)
        return {"status": "ok", "response": result.text, "model": model, "latency_ms": result.latency_ms}
    except Exception as e:
        return {"error": str(e)}, 400


@app.get("/api/ollama/models")
async def api_ollama_models():
    """List available Ollama models."""
    models = await ollama_client.list_models()
    return {"models": models}


# ---------------------------------------------------------------------------
# WebSocket — live event stream
# ---------------------------------------------------------------------------

@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    await ws.accept()
    queue = events.subscribe()
    try:
        await ws.send_json({"type": "__replay__", "events": events.history(300)})
        while True:
            event = await queue.get()
            await ws.send_json(event)
    except WebSocketDisconnect:
        pass
    finally:
        events.unsubscribe(queue)


# ---------------------------------------------------------------------------
# static frontend (built with `npm run build` in ../frontend; serves the
# Vite dev server directly at :5173 during development instead)
# ---------------------------------------------------------------------------

if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/")
    def index():
        return FileResponse(FRONTEND_DIST / "index.html")
