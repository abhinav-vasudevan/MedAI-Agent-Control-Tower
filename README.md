# MED_AI — Agent Control Tower

An AI governance and orchestration platform for autonomous hospital workflows. A real
patient — typed, spoken, or referred in with real documents — runs through a 16-agent
LangGraph pipeline (ambulance → intake → triage → diagnostics → specialist routing →
clinical review → pharmacy → bed allocation → discharge → follow-up). Every judgment
call in that pipeline is a real call to a local multimodal model; a **Supervisor Agent**
watches for genuine failures and self-heals them; a **Verifier Agent** independently
cross-checks every high-stakes conclusion; a human clinician gates every high-risk
decision (HITL) — and if that clinician rejects something, the system doesn't just log
it and move on, it genuinely re-reasons and comes back with a revised answer. Everything
streams live over WebSocket to a "mission control" dashboard with full explainability of
what the agents are doing and why.

> *Inspired by the original concept I built to win the Mercury Award at the L&T
> Technology Services Global Open Hack Hackathon, taking top honors against multiple
> competing teams. This is an independent, from-scratch rebuild continuing to iterate on
> that core idea — expanding the feature set, refining the architecture, and showcasing
> the same underlying problem-solving approach.*

## The brain

**[Qwen3-VL 4B Instruct](https://ollama.com/library/qwen3-vl)**, running 100% locally
via Ollama — one unified model for both text reasoning and vision, so the same brain
that triages a chief complaint also reads the X-ray. No cloud API, no external calls,
zero marginal cost per case. See `backend/ollama_client.py`.

## The 16 agents — who calls the brain and who doesn't

Every agent that requires clinical judgment calls the model for real. Every agent that
is fundamentally a lookup/logistics operation in a real hospital too — bed census,
ICD-10 coding — does that real lookup and then has the model write it up, so nothing on
screen is a hand-written template string. See the module docstring in
`backend/agents/pipeline.py` for the full design rationale.

| # | Agent | What it actually does |
|---|---|---|
| 1 | EMS Dispatch | Real LLM call: paramedic pre-alert from the chief complaint |
| 2 | Intake | Real LLM call over a real patient-registry lookup |
| 3 | Triage | Real LLM call — assigns ESI 1–5 + department; reads a wound photo if provided |
| 4 | Diagnostic Imaging | Real vision-model call on an uploaded X-ray/CT/MRI (skipped, honestly, if none given) |
| 5 | Lab | Real LLM call interpreting real lab text (typed, or extracted from an uploaded PDF/photo) |
| 6 | Diagnosis Support | Real LLM call — differential diagnosis grounded in retrieved reference conditions + live vitals |
| 7 | Specialist Router | Real LLM call confirming the routing decision |
| 8 | Clinical Review (HITL) | **Human**, not AI — a genuinely suspended coroutine until a clinician decides |
| 9 | Pharmacy | Real drug-interaction DB lookup + real LLM safety note |
| 10 | Bed & Resource | Real bed-census math + real LLM write-up |
| 11 | Insurance & Billing | Real ICD-10 lookup + real LLM note (no invented dollar figure) |
| 12 | Discharge Planning (HITL) | Real LLM discharge summary, then a **human** approval gate |
| 13 | Post-Discharge Follow-up | Real LLM follow-up care plan |
| 14 | Vitals Monitor | Real continuous vitals stream + real Early Warning Score — never fabricates an unmeasured vital |
| 15 | Supervisor | Retries real failures, escalates/degrades gracefully, and drives every reject → rethink loop |
| 16 | Verifier | Independently cross-checks Triage, Diagnosis, and Pharmacy conclusions against the same evidence |

## Self-healing that actually re-reasons — not just retries

Two distinct self-healing paths, both real:

- **Technical failure self-heal** — a model timeout, a dropped connection, a malformed
  JSON response. The Supervisor Agent authorizes a real retry; if it still fails, the
  case degrades gracefully to a clearly-labeled fallback and raises a visible alert
  instead of hanging forever.
- **Clinical rejection self-heal** — a human clinician can reject an AI conclusion at
  any HITL gate (diagnosis, medication safety, prescription, discharge). That rejection
  is not just logged: the Supervisor Agent hands the objection to the agent being
  questioned, that agent makes a genuinely new LLM call that has to reckon with the
  clinician's stated reason (not just repeat itself), the Verifier Agent independently
  re-checks the revised conclusion, and the revised answer goes back to the **same**
  clinician for a fresh decision — up to two rounds before the pipeline proceeds on the
  clinician's final call regardless. A human always has the last word; the system just
  isn't allowed to silently ignore the first "no." See `_hitl_gate_with_rethink` in
  `backend/agents/pipeline.py`.

## Structure

```
backend/    FastAPI + LangGraph — the 16-agent pipeline, event bus, memory, self-healing
frontend/   React (Vite) + Tailwind + Framer Motion + Recharts
```

## Running it

**Prerequisite**: [Ollama](https://ollama.com) running locally with:
```bash
ollama pull qwen3-vl:4b-instruct
ollama serve
```

**Backend** (from the repo root — it uses relative imports, so run it as a package):
```bash
.venv/bin/uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

**Frontend** (from `frontend/`):
```bash
npm run dev
```

Open **http://localhost:5173** — the Vite dev server proxies `/api` and `/ws` to the
backend on port 8000, so both must be running (and Ollama on :11434 to actually reason).

First time only:
```bash
python3 -m venv .venv && .venv/bin/pip install -r backend/requirements.txt
cd frontend && npm install
```

## Real, real-world input — how a patient actually gets in

Click **"Admit a Patient"**:
- **Type or speak** the chief complaint — the mic button records real audio,
  transcribed by real local Whisper (`backend/multimodal.py`) when you submit.
- **Upload a photo** — a wound/injury photo is read by the Triage Agent; an X-ray/CT/MRI
  scan is read by the Diagnostic Imaging Agent. Both are real vision-model calls.
- **Upload a report** — a real PDF (text-layer extracted via `pypdf`) or a photo of a
  printed report (read via the vision model) — see `backend/report_reader.py`. Or just
  paste lab values as text.
- **Vitals** you enter become the live baseline for the real-time vitals monitor and
  feed the Triage Agent directly. If a vital is left blank, it is shown as **"not
  provided"** everywhere downstream — never silently defaulted to a "normal" number.
  A fabricated vital feeding a real clinical decision would be a real patient-safety
  bug, not a formatting nicety.

## Full explainability — what's on the dashboard and why

- **Agent Orchestration & Handshake Flow** — the real LangGraph topology, live. Agents
  never call each other directly; every handoff passes through shared graph state + the
  event bus. Hover any agent for a live summary; a pause/resume control genuinely gates
  the next real model call via an `asyncio.Event`, not a cosmetic toggle.
- **Real-Time Cost Calculator** — this pipeline runs at **$0**, 100% local — the
  calculator shows real measured token counts against an editable illustrative
  cloud-API rate (with slider + tier controls), clearly labeled as a comparison, not a
  real bill.
- **System Meters** — live donut gauges for cost split, average latency, and bed
  occupancy, computed from real totals this session.
- **Live Queue (Now/Next)** — for every active case, which agent is running right now
  and which one runs next, derived live from the actual LangGraph edge order.
- **System Errors** — real exceptions from real model/tool calls (connection refused,
  timeout, bad JSON), not a random-chance simulation. Zero entries means zero failures.
- **Memory Usage** — two real things, not one fabricated one: (1) real process RAM of
  the Ollama and backend processes via `psutil` (`backend/system_metrics.py`), and
  (2) each patient's real short-term memory window (STM → LTM summarization) from
  `backend/memory.py`.
- **Agent Performance** — a 2D bar chart driven by this session's actual average
  latency/tokens/call-count per agent, with the value labeled above each bar and a
  computed "what took the most time" summary line underneath.
- **Full Case Report** — the complete ambulance-to-checkout journey for any case: every
  real agent output in order, real per-step latency/tokens/model, every HITL decision
  (including any reject → rethink rounds), every self-heal event, and the audit hash
  chain — printable via the browser's print dialog.
- **Audit Ledger** — every event is SHA-256 hash-chained (`prev_hash → hash`); the UI
  recomputes and verifies the chain live.

## Known limitations, honestly

- A 4B-parameter local model's clinical judgment is real reasoning, not a certified
  diagnostic device, and it is sometimes wrong or inconsistent — you will see this in
  testing. That's why every diagnosis and every discharge is gated behind clinician
  HITL approval before anything proceeds, with a genuine reject → rethink loop behind
  that gate — not cosmetic, and not a rubber stamp.
- The Diagnosis Agent's reference knowledge base (`backend/data/symptom_triage.csv`) is
  a small demo corpus with real keyword-overlap retrieval — not embeddings, not a large
  medical database.
- Vision and voice calls are the slow parts on CPU (15–25s and a few seconds
  respectively); a full journey with an uploaded scan can take 60–90 real seconds
  end to end. The UI is entirely event-driven, so it never blocks, but expect real
  latency, not the instant response of a scripted demo.
- This reference build runs on 8GB of unified memory; the model plus the whole stack
  runs close to the limit — the real memory panel will show it, and on constrained
  hardware a burst of concurrent inference can occasionally hit a real GPU
  out-of-memory error rather than a clean failure. Swapping `LLM_TEXT_MODEL` /
  `LLM_VISION_MODEL` in `backend/agents/pipeline.py` for a hosted endpoint removes this
  constraint entirely with no architecture change.

## Design notes

- Color palette (status colors, chart series) is validated for colorblind-safety and
  contrast.
- `backend/main.py`'s `/api/analyze/image` and `/api/query/ollama` are standalone
  ad-hoc endpoints (real Ollama calls) outside the patient-case flow, useful for
  testing the model directly. `/api/system` returns the real psutil snapshot on demand.
