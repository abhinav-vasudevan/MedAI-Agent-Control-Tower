"""
Static roster of the 14 hospital agents (Volume 3 spec) plus a "genome"
capability profile used by the Agent Constellation / Agent MRI views. This
is presentation metadata only — the actual execution logic lives in
pipeline.py. Keeping it separate means the UI can render a full 14-agent
roster even for agents that only run as background tasks (vitals, billing)
or exist as a supervisory role (Supervisor) rather than a graph node.
"""
from __future__ import annotations

AGENTS = [
    {
        "id": "ems_dispatch", "name": "EMS Dispatch Agent", "phase": "pre_hospital",
        "department": "Ambulance", "icon": "ambulance",
        "dna": {"vision": 2, "reasoning": 5, "speed": 9, "confidence": 7, "knowledge": 4},
    },
    {
        "id": "intake", "name": "Intake Agent", "phase": "arrival",
        "department": "Emergency", "icon": "clipboard",
        "dna": {"vision": 1, "reasoning": 4, "speed": 8, "confidence": 8, "knowledge": 5},
    },
    {
        "id": "triage", "name": "Triage Agent", "phase": "assessment",
        "department": "Emergency", "icon": "activity",
        "dna": {"vision": 8, "reasoning": 8, "speed": 6, "confidence": 9, "knowledge": 8},
    },
    {
        "id": "imaging", "name": "Diagnostic Imaging Agent", "phase": "diagnostics",
        "department": "Radiology", "icon": "scan",
        "dna": {"vision": 10, "reasoning": 7, "speed": 4, "confidence": 8, "knowledge": 9},
    },
    {
        "id": "labs", "name": "Lab Agent", "phase": "diagnostics",
        "department": "Laboratory", "icon": "flask",
        "dna": {"vision": 2, "reasoning": 6, "speed": 5, "confidence": 8, "knowledge": 9},
    },
    {
        "id": "diagnosis", "name": "Diagnosis Support Agent", "phase": "diagnostics",
        "department": "Clinical Decision", "icon": "brain",
        "dna": {"vision": 3, "reasoning": 10, "speed": 4, "confidence": 8, "knowledge": 10},
    },
    {
        "id": "router", "name": "Specialist Router Agent", "phase": "routing",
        "department": "Clinical Decision", "icon": "route",
        "dna": {"vision": 1, "reasoning": 6, "speed": 9, "confidence": 8, "knowledge": 6},
    },
    {
        "id": "clinical_review", "name": "Clinical Review Agent", "phase": "governance",
        "department": "Human-in-the-Loop", "icon": "user-check",
        "dna": {"vision": 1, "reasoning": 7, "speed": 3, "confidence": 10, "knowledge": 7},
    },
    {
        "id": "pharmacy", "name": "Pharmacy Agent", "phase": "safety",
        "department": "Pharmacy", "icon": "pill",
        "dna": {"vision": 1, "reasoning": 7, "speed": 6, "confidence": 9, "knowledge": 9},
    },
    {
        "id": "bed_allocation", "name": "Bed & Resource Agent", "phase": "logistics",
        "department": "Bed Management", "icon": "bed",
        "dna": {"vision": 1, "reasoning": 5, "speed": 8, "confidence": 8, "knowledge": 5},
    },
    {
        "id": "billing", "name": "Insurance & Billing Agent", "phase": "logistics",
        "department": "Billing", "icon": "receipt",
        "dna": {"vision": 1, "reasoning": 5, "speed": 7, "confidence": 7, "knowledge": 6},
    },
    {
        "id": "vitals_monitor", "name": "Vitals Monitoring Agent", "phase": "continuous",
        "department": "ICU", "icon": "heart-pulse",
        "dna": {"vision": 1, "reasoning": 6, "speed": 10, "confidence": 8, "knowledge": 7},
    },
    {
        "id": "discharge_planning", "name": "Discharge Planning Agent", "phase": "discharge",
        "department": "Discharge", "icon": "log-out",
        "dna": {"vision": 1, "reasoning": 6, "speed": 5, "confidence": 8, "knowledge": 7},
    },
    {
        "id": "post_discharge", "name": "Post-Discharge Follow-up Agent", "phase": "follow_up",
        "department": "Care Coordination", "icon": "calendar-check",
        "dna": {"vision": 1, "reasoning": 5, "speed": 6, "confidence": 7, "knowledge": 6},
    },
    {
        "id": "supervisor", "name": "Supervisor Agent", "phase": "oversight",
        "department": "Control Tower", "icon": "shield",
        "dna": {"vision": 3, "reasoning": 9, "speed": 8, "confidence": 9, "knowledge": 8},
    },
    {
        "id": "verifier", "name": "Verifier Agent", "phase": "verification",
        "department": "Quality Assurance", "icon": "search-check",
        "dna": {"vision": 2, "reasoning": 9, "speed": 5, "confidence": 9, "knowledge": 8},
    },
]

AGENTS_BY_NAME = {a["name"]: a for a in AGENTS}
