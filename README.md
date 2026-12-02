<div align="center">

<img src="frontend/public/favicon.svg" width="72" alt="MED_AI mark" />

# MED_AI · Agent Control Tower

**Sixteen AI agents. One patient. Nothing simulated.**

An AI governance and orchestration platform that runs a real patient from ambulance to follow-up
through a 16-agent LangGraph pipeline on a local model. A Supervisor heals failures, a Verifier
cross-checks every high-stakes conclusion, and a clinician signs off before anything reaches the patient.

🏆 **Mercury Award winner, L&T Technology Services Global Open Hack 2026, Bengaluru**

![Python](https://img.shields.io/badge/Python-3.11+-151a24?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-backend-151a24?style=flat-square&logo=fastapi&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-orchestration-151a24?style=flat-square)
![React](https://img.shields.io/badge/React_19-Vite-151a24?style=flat-square&logo=react&logoColor=white)
![three.js](https://img.shields.io/badge/three.js-3D_atlas-151a24?style=flat-square&logo=threedotjs&logoColor=white)
![Ollama](https://img.shields.io/badge/Ollama-100%25_local-2343b5?style=flat-square)
![Cost](https://img.shields.io/badge/cost_per_case-%240-c22f28?style=flat-square)

</div>

![The 3D anatomical atlas: sixteen agent plates, live-tinted by real agent state](docs/screenshots/atlas.png)

## Why it stands out

| | |
|---|---|
| **Every judgment is a real model call** | Triage, imaging, labs, diagnosis, pharmacy and discharge all call a local LLM. Latency and tokens are measured, never estimated, and nothing on screen is a template string. |
| **Self-healing that re-reasons** | Technical failures are retried by a Supervisor agent. Clinical rejections go back to the agent, which has to reason against the clinician's objection. |
| **Independent verification** | A Verifier agent cross-checks Triage, Diagnosis and Pharmacy against the same evidence and flags disagreement. |
| **The human has the last word** | Clinician gates are genuinely suspended coroutines, not cosmetic dialogs. |
| **Tamper-evident audit** | Every event is SHA-256 hash-chained (`prev_hash → hash`), and the console re-verifies the chain live. |
| **Truthful by construction** | An unmeasured vital reads *not provided* everywhere. Errors are real exceptions, shown as they happened. |

## How it works

```mermaid
flowchart LR
    subgraph Browser["Browser · React 19 + three.js"]
        A["Atlas landing<br/>3D scroll story"]
        C["Control tower<br/>console"]
    end
    subgraph Backend["FastAPI backend"]
        API["REST API<br/>intake · approvals · pause"]
        G["LangGraph<br/>16-agent pipeline"]
        BUS[("Event bus<br/>SHA-256 hash chain")]
        MEM[("Memory<br/>STM → LTM SQLite")]
    end
    O["Ollama<br/>local LLM"]
    W["Whisper<br/>local speech-to-text"]

    A & C -- "admit patient, approve, pause" --> API
    API --> G
    API -.-> W
    G <--> O
    G <--> MEM
    G -- "every action" --> BUS
    BUS -- "WebSocket stream" --> A & C
```

Agents never call each other directly. Every handoff passes through shared graph state and the event bus,
and the dashboard is a live projection of that stream.

## The pipeline

```mermaid
flowchart LR
    EMS["I · EMS Dispatch"] --> INT["II · Intake"] --> TRI["III · Triage"]
    TRI --> IMG["IV · Imaging"] & LAB["V · Lab"]
    IMG & LAB --> DX["VI · Diagnosis"]
    DX --> RT["VII · Router"] --> CR{{"VIII · Clinical Review<br/>human gate"}}
    CR --> PH["IX · Pharmacy"] --> BED["X · Bed & Resource"]
    BED --> DIS{{"XII · Discharge<br/>human gate"}} --> FU["XIII · Follow-up"]
    BED -. concurrent .-> BIL["XI · Billing"]
    VIT["XIV · Vitals Monitor"] -. "EWS breach" .-> CR
    TRI & DX & PH -. cross-check .-> VER["XVI · Verifier"]
    SUP["XV · Supervisor"] -. "retries · rethinks" .-> DX

    classDef human fill:#f8e1de,stroke:#c22f28,color:#151a24
    classDef oversight fill:#e6e8ea,stroke:#151a24,color:#151a24
    class CR,DIS human
    class VER,SUP,VIT oversight
```

<details>
<summary><b>All 16 agents</b></summary>

| # | Agent | What it does |
|---|---|---|
| I | EMS Dispatch | Paramedic pre-alert from the chief complaint |
| II | Intake | Patient-registry lookup plus a model-written registration note |
| III | Triage | ESI 1–5 and department, reads a wound photo if given |
| IV | Diagnostic Imaging | Vision-model read of an uploaded X-ray, CT or MRI |
| V | Lab | Interprets typed or extracted lab values |
| VI | Diagnosis Support | Differential grounded in reference conditions and live vitals |
| VII | Specialist Router | Confirms the routing decision |
| VIII | Clinical Review | **Human** sign-off, a genuinely suspended step |
| IX | Pharmacy | Drug-interaction lookup plus a safety note |
| X | Bed & Resource | Bed-census math plus allocation |
| XI | Insurance & Billing | ICD-10 lookup, runs concurrently |
| XII | Discharge Planning | Discharge summary, then **human** approval |
| XIII | Post-Discharge Follow-up | Follow-up care plan and red flags |
| XIV | Vitals Monitor | Live vitals and Early Warning Score, never fabricated |
| XV | Supervisor | Retries failures and drives every reject → rethink loop |
| XVI | Verifier | Independent cross-check of high-stakes conclusions |

</details>

## Self-healing: reject, rethink, re-verify

```mermaid
sequenceDiagram
    autonumber
    actor Dr as Clinician
    participant G as HITL gate
    participant S as Supervisor
    participant A as Agent
    participant V as Verifier
    G->>Dr: Proposed conclusion + Supervisor brief
    Dr-->>G: Reject, with a reason
    G->>S: Objection
    S->>A: Hand back: reconsider given the reason
    A->>A: New model call against the objection
    A->>V: Revised conclusion
    V-->>G: Independent re-check
    G->>Dr: Revision 1, back to the same clinician
    Note over Dr,G: Up to two rounds. After that, the clinician's own call governs.
```

Technical failures (timeout, dropped connection, malformed JSON) take the other path: the Supervisor authorises
a real retry, and if the call still fails, the case continues on a clearly labelled fallback with a visible alert.

## The control tower

| Live overview | Clinician review |
|---|---|
| ![Overview with a pending decision, the case progress rail and live vitals](docs/screenshots/overview.png) | ![Review queue with the Verifier's concern and approve, edit or reject](docs/screenshots/review.png) |
| **Agents** | **Audit ledger** |
| ![Agent detail with real latency, tokens and output](docs/screenshots/agents.png) | ![Hash-chained audit ledger, verified live](docs/screenshots/ledger.png) |

- **Overview:** pending decisions first, a progress rail per case, live vitals, the orchestration graph, handoffs, errors, memory, and cost and load.
- **Review queue:** approve, approve with edit, or reject with a reason, which triggers a real rethink.
- **Agents · Hospital twin · Self-healing · Case replay · Audit ledger · Analytics · Case report:** every view is fed by the same real event stream. The case report prints as a PDF.
- **Ctrl/⌘ + K** opens a command palette for jumping anywhere, admitting a patient, or pausing every case.

## Quick start

**Prerequisites:** Python 3.11+, Node 20+, and [Ollama](https://ollama.com) 0.30 or newer.

```bash
ollama pull qwen3.5:9b                        # the default model (text + vision)
pip install -r backend/requirements.txt       # from the repo root
cd frontend && npm install && cd ..
```

**Run:** double-click `start.bat` on Windows, or run `./start.sh` on macOS or Linux. Either script starts Ollama (if needed),
the backend on `:8000` and the frontend on `:5173`, then opens **http://localhost:5173**.

<details>
<summary>Run the servers manually</summary>

```bash
python -m uvicorn backend.main:app --port 8000 --reload --reload-dir backend   # repo root
cd frontend && npm run dev                                                     # second terminal
```

</details>

### Configuration

| Variable | Default | Purpose |
|---|---|---|
| `MEDAI_TEXT_MODEL` | `qwen3.5:9b` | Model for every text agent |
| `MEDAI_VISION_MODEL` | `qwen3.5:9b` | Model for wound photos, X-ray/CT/MRI scans and photographed reports. Must be vision-capable |
| `MEDAI_THINK` | `0` | Set to `1` to enable the model's thinking mode. Off by default, because thinking consumes each agent's token budget |
| `MEDAI_LLM_TIMEOUT` | `120` | Seconds per text call before the Supervisor retries |
| `MEDAI_VISION_TIMEOUT` | `180` | Seconds per vision call |
| `OLLAMA_HOST` | `127.0.0.1:11434` | Ollama server address |

Voice intake also needs `pip install openai-whisper` and [ffmpeg](https://ffmpeg.org) on your PATH.

## Project structure

```
backend/
  agents/pipeline.py    LangGraph pipeline, self-healing, HITL rethink loop
  events.py             event bus + SHA-256 hash chain
  ollama_client.py      local model calls (real failures, never fake text)
  memory.py             short-term → long-term patient memory (SQLite)
  main.py               REST + WebSocket API
frontend/src/
  components/landing    3D atlas scroll story
  components/console    control tower views
  store/useStore.js     live projection of the event stream
```

## Known limitations

- A local 9B model reasons for real but is not a certified diagnostic device. That is why every diagnosis and discharge sits behind a clinician gate.
- The diagnosis knowledge base is a small demo corpus with keyword retrieval, not a medical database.
- On CPU-only or memory-constrained machines a full case takes minutes, and slow calls are visibly retried by the Supervisor.

---

<div align="center">
<sub>Decision support only. Not a certified medical device. Built at the L&amp;T Technology Services Global Open Hack 2026, Bengaluru.</sub>
</div>
