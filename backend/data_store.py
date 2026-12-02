"""
Loads the synthetic hospital datasets once at startup and exposes small,
honest lookup/retrieval helpers over them. Nothing here calls an LLM —
"retrieval" for the diagnosis agent is keyword-overlap scoring against a
small evidence corpus, which is enough to demonstrate grounded, explainable
output without needing an embeddings/vector-store dependency for a 12-hour
build. Swap `retrieve_condition` for a real vector search later without
touching any caller.
"""
from __future__ import annotations

import csv
import json
from pathlib import Path

DATA_DIR = Path(__file__).parent / "data"


def _load_patients() -> dict[str, dict]:
    with open(DATA_DIR / "patients.json", encoding="utf-8") as f:
        patients = json.load(f)
    return {p["id"]: p for p in patients}


def _load_csv(name: str) -> list[dict]:
    with open(DATA_DIR / name, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


PATIENTS = _load_patients()
DRUG_INTERACTIONS = _load_csv("drug_interactions.csv")
SYMPTOM_CORPUS = _load_csv("symptom_triage.csv")
BED_CENSUS = _load_csv("bed_census.csv")
ICD10 = _load_csv("icd10_subset.csv")
FIRST_LINE_TREATMENT = _load_csv("first_line_treatment.csv")
_ICD10_BY_CODE = {row["code"]: row for row in ICD10}
_TREATMENT_BY_CONDITION = {row["condition"]: row for row in FIRST_LINE_TREATMENT}

# Explicit condition -> ICD-10 code map, not fuzzy word matching. The old
# lookup_icd10() matched on "any word >3 chars is a substring of the ICD
# description," which silently mis-coded real cases — "Anaphylaxis" never
# matches "anaphylactIC shock" (different word form) and "Stroke (CVA)"
# never matches "cerebral infarction" at all, so BOTH fell through to a
# hardcoded `return ICD10[0]` default... which happens to be Acute MI. Every
# anaphylaxis and stroke case was silently billed as a heart attack. Found
# via a real case where a facial-swelling complaint got coded as a heart
# attack. Since this file already owns both CSVs, map them explicitly
# instead of guessing.
CONDITION_TO_ICD10 = {
    "Acute Myocardial Infarction": "I21.9",
    "Stroke (CVA)": "I63.9",
    "Anaphylaxis": "T78.2",
    "Sepsis": "A41.9",
    "Appendicitis": "K35.80",
    "Asthma Exacerbation": "J45.901",
    "Pneumonia": "J18.9",
    "Diabetic Ketoacidosis": "E11.10",
    "Deep Vein Thrombosis": "I82.409",
    "Migraine": "G43.909",
    "Urinary Tract Infection": "N39.0",
    "Gastroenteritis": "A09",
    "Ankle Sprain": "S93.409A",
    "Seasonal Allergic Rhinitis": "J30.1",
    "Tension Headache": "G44.209",
    "Atrial Fibrillation with RVR": "I48.91",
    "Hypoglycemia": "E16.2",
    "Renal Colic": "N23",
    "Concussion": "S06.0X0A",
    "Panic Attack": "F41.0",
}

# live-mutable bed occupancy (in-memory; resets on server restart)
_BED_STATE = {row["ward"]: int(row["occupied"]) for row in BED_CENSUS}
_BED_CAPACITY = {row["ward"]: int(row["capacity"]) for row in BED_CENSUS}


def get_patient(patient_id: str) -> dict | None:
    return PATIENTS.get(patient_id)


def register_patient(patient: dict) -> dict:
    """Register a new, real patient submitted through the intake form. Held
    in-process for the life of the server, same as the seeded patients —
    this is a demo datastore, not a production EHR."""
    patient.setdefault("visit_history", [])
    PATIENTS[patient["id"]] = patient
    return patient


def list_patients() -> list[dict]:
    return list(PATIENTS.values())


def retrieve_condition(symptom_text: str, top_k: int = 1) -> list[dict]:
    """Keyword-overlap retrieval over the symptom/triage evidence corpus.

    Ranks by how many keywords matched, then by how specific those matches
    were (character length, so multi-word phrases like "twisted ankle"
    outrank a single generic word). Deliberately NOT normalized by the
    condition's total keyword count — that used to reward conditions with
    short keyword lists for one incidental generic hit: "facial swelling"
    matching only "swelling" ranked Ankle Sprain (4 keywords, 1/4) above
    Anaphylaxis (6 keywords, 1/6) even though "swelling" is core to
    anaphylaxis and irrelevant to an ankle injury. Real bug, found via a
    real case — see MED_AI git history."""
    text = symptom_text.lower()
    scored = []
    for row in SYMPTOM_CORPUS:
        keywords = [k.strip().lower() for k in row["keywords"].split("|")]
        hits = [k for k in keywords if k in text]
        if hits:
            specificity = sum(len(k) for k in hits)
            scored.append({
                **row, "matched_keywords": hits,
                "hit_count": len(hits), "specificity": specificity,
                "score": round(len(hits) + specificity / 100, 3),  # for display only
            })
    scored.sort(key=lambda r: (r["hit_count"], r["specificity"]), reverse=True)
    return scored[:top_k] if scored else []


def check_interactions(proposed_drug: str, current_meds: list[str]) -> list[dict]:
    """Cross-check a proposed drug against a patient's current medication list."""
    hits = []
    proposed = proposed_drug.split()[0].lower()
    for med in current_meds:
        med_name = med.split()[0].lower()  # strip dosage, e.g. "Aspirin 75mg" -> "aspirin"
        for row in DRUG_INTERACTIONS:
            a, b = row["drug_a"].lower(), row["drug_b"].lower()
            if {a, b} == {proposed, med_name}:
                hits.append({**row, "with_medication": med})
    return hits


def allocate_bed(ward: str) -> dict:
    capacity = _BED_CAPACITY.get(ward, 0)
    occupied = _BED_STATE.get(ward, 0)
    if occupied < capacity:
        _BED_STATE[ward] = occupied + 1
        return {"ward": ward, "assigned": True, "occupied": occupied + 1, "capacity": capacity}
    return {"ward": ward, "assigned": False, "occupied": occupied, "capacity": capacity}


def bed_snapshot() -> list[dict]:
    return [
        {"ward": w, "occupied": _BED_STATE[w], "capacity": _BED_CAPACITY[w]}
        for w in _BED_STATE
    ]


def lookup_icd10(condition_name: str) -> dict | None:
    """Exact map first (see CONDITION_TO_ICD10). For anything outside the
    20 known triage conditions (e.g. "Undifferentiated presentation"),
    returns None rather than guessing — a caller that silently codes an
    unmatched condition as whatever ICD10[0] happens to be is worse than
    one that honestly says no code was found."""
    code = CONDITION_TO_ICD10.get(condition_name)
    if code:
        return _ICD10_BY_CODE.get(code)
    return None


def suggest_treatment(condition_name: str) -> dict | None:
    """Real reference lookup (backend/data/first_line_treatment.csv), same
    exact-match pattern as lookup_icd10 — used to recommend a medication
    once a diagnosis exists and the clinician hasn't already specified one.
    Returns None for conditions outside the 20-condition reference table;
    the caller must not invent a drug when this returns nothing."""
    return _TREATMENT_BY_CONDITION.get(condition_name)
