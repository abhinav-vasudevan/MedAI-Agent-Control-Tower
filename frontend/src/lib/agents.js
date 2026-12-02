// Single source of truth for how the 16 agents are presented. The backend
// roster (/api/agents) supplies names, departments and "dna"; this file adds
// the atlas plate order, roles and the real LangGraph topology so every view
// (3D atlas, orchestration figure, rails, palette) agrees.
import {
  Ambulance, ClipboardList, Activity, ScanLine, FlaskConical, Brain, Route,
  UserCheck, Pill, BedDouble, Receipt, HeartPulse, LogOut, CalendarCheck, Shield,
  SearchCheck,
} from 'lucide-react'

// Plate order = README order: the patient journey, then the agents that run
// alongside it. `name` must match backend/agents/registry.py exactly — it is
// the join key with the event stream.
export const PLATES = [
  { id: 'ems_dispatch', name: 'EMS Dispatch Agent', short: 'EMS Dispatch', icon: Ambulance, role: 'Pre-alerts the emergency department from the paramedic report before arrival.' },
  { id: 'intake', name: 'Intake Agent', short: 'Intake', icon: ClipboardList, role: 'Registers the patient and pulls real prior-visit history from long-term memory.' },
  { id: 'triage', name: 'Triage Agent', short: 'Triage', icon: Activity, role: 'Assigns ESI 1–5 and a department from complaint, vitals and any wound photo.' },
  { id: 'imaging', name: 'Diagnostic Imaging Agent', short: 'Imaging', icon: ScanLine, role: 'Reads an uploaded X-ray, CT or MRI with the local vision model.' },
  { id: 'labs', name: 'Lab Agent', short: 'Lab', icon: FlaskConical, role: 'Interprets typed or extracted lab values and flags critical results.' },
  { id: 'diagnosis', name: 'Diagnosis Support Agent', short: 'Diagnosis', icon: Brain, role: 'Builds a differential grounded in reference conditions and live vitals.' },
  { id: 'router', name: 'Specialist Router Agent', short: 'Router', icon: Route, role: 'Confirms which specialist department the case is routed to.' },
  { id: 'clinical_review', name: 'Clinical Review Agent', short: 'Clinical Review', icon: UserCheck, role: 'A human clinician signs off. The pipeline is genuinely suspended until they decide.', human: true },
  { id: 'pharmacy', name: 'Pharmacy Agent', short: 'Pharmacy', icon: Pill, role: 'Checks real drug interactions and allergies, then writes a safety note.' },
  { id: 'bed_allocation', name: 'Bed & Resource Agent', short: 'Bed & Resource', icon: BedDouble, role: 'Assigns a ward bed against live occupancy.' },
  { id: 'billing', name: 'Insurance & Billing Agent', short: 'Billing', icon: Receipt, role: 'Runs concurrently: ICD-10 lookup and pre-authorisation, never blocking care.' },
  { id: 'discharge_planning', name: 'Discharge Planning Agent', short: 'Discharge', icon: LogOut, role: 'Drafts the discharge summary, then waits for clinician approval.', human: true },
  { id: 'post_discharge', name: 'Post-Discharge Follow-up Agent', short: 'Follow-up', icon: CalendarCheck, role: 'Writes the follow-up care plan and red-flag symptoms to watch.' },
  { id: 'vitals_monitor', name: 'Vitals Monitoring Agent', short: 'Vitals', icon: HeartPulse, role: 'Streams real vitals and an Early Warning Score all visit long.' },
  { id: 'supervisor', name: 'Supervisor Agent', short: 'Supervisor', icon: Shield, role: 'Retries real failures, degrades gracefully and drives every reject → rethink loop.' },
  { id: 'verifier', name: 'Verifier Agent', short: 'Verifier', icon: SearchCheck, role: 'Independently cross-checks Triage, Diagnosis and Pharmacy against the same evidence.' },
]

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI']
PLATES.forEach((p, i) => { p.n = i + 1; p.numeral = ROMAN[i] })

export const PLATE_BY_ID = Object.fromEntries(PLATES.map((p) => [p.id, p]))
export const PLATE_BY_NAME = Object.fromEntries(PLATES.map((p) => [p.name, p]))

// The sequential journey a case's progress rail travels (graph nodes plus the
// diagnostics sub-agents), in real execution order.
export const JOURNEY = [
  'EMS Dispatch Agent', 'Intake Agent', 'Triage Agent', 'Diagnostic Imaging Agent',
  'Lab Agent', 'Diagnosis Support Agent', 'Specialist Router Agent', 'Clinical Review Agent',
  'Pharmacy Agent', 'Bed & Resource Agent', 'Discharge Planning Agent', 'Post-Discharge Follow-up Agent',
]

// Some handoff() call sites narrate a display label instead of the exact
// registered name; these still mean the same real agent.
export const NAME_ALIASES = {
  'Diagnostics (Imaging + Labs)': 'diagnosis',
  'Specialist Router': 'router',
  'Clinical Review (HITL)': 'clinical_review',
}

export const CHECKPOINT_LABEL = {
  diagnosis_review: 'Diagnosis review',
  medication_safety: 'Medication safety',
  prescription_approval: 'AI-recommended prescription',
  discharge_approval: 'Discharge approval',
}

export const AFTER_HITL = {
  diagnosis_review: 'Pharmacy Agent',
  medication_safety: 'Bed & Resource Agent',
  prescription_approval: 'Bed & Resource Agent',
  discharge_approval: 'Post-Discharge Follow-up Agent',
}

export function shortName(name) {
  return PLATE_BY_NAME[name]?.short || (name || '').replace(/ Agent$/, '')
}
