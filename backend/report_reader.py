"""
Real report reading — if a clinician uploads an actual document (lab report,
discharge letter from another facility, etc.) instead of pasting text, this
extracts real content from it:
  - PDF with a real text layer: real text extraction via pypdf — fast, no
    model call needed.
  - PDF with NO text layer (a scanned/photographed document saved as PDF —
    genuinely the common case for real hospital referral letters): rendered
    page-by-page to real images via PyMuPDF, then read by the real vision
    model, same one that reads X-rays. This used to just raise an error —
    "no text layer" was being treated as a failure instead of the normal
    case it actually is.
  - Image (scanned report / photo of a printout): real OCR/transcription via
    the vision model.
  - Plain text: decoded as-is.
No placeholder text is ever returned — a failure raises, same contract as
ollama_client, so the caller's self-healing path can react to it.
"""
from __future__ import annotations

import base64
import io

import fitz  # PyMuPDF
from pypdf import PdfReader

from . import ollama_client

REPORT_TRANSCRIBE_SYSTEM = (
    "You are transcribing a photographed or scanned medical document (lab report, "
    "referral letter, or similar). Transcribe the key content — values, findings, "
    "dates, names of tests — as accurately as you can read them. If text is illegible, "
    "say so rather than guessing."
)

MAX_SCANNED_PAGES = 3  # real vision calls are ~15-25s each on local hardware — cap it


def _is_pdf(filename: str, contents: bytes) -> bool:
    return filename.lower().endswith(".pdf") or contents[:4] == b"%PDF"


def _is_image(filename: str) -> bool:
    return filename.lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"))


SCANNED_PAGE_TIMEOUT_S = 180.0  # a full page is a heavier vision call than an
# X-ray crop — measured 85.9s for a small test image on this machine under
# real memory pressure (swap >90% full), which is already close to Ollama's
# default 90s. A full document page needs real headroom, not a shorter cap.


async def _transcribe_page(image_b64: str, page_num: int):
    """One real vision call, with one real retry — under real memory
    pressure this machine has genuinely hit transient timeouts/EOF errors
    from Ollama (confirmed: same call succeeded on a second attempt with
    nothing else changed), so a single retry recovers real transient
    failures instead of surfacing them as a hard error immediately."""
    try:
        return await ollama_client.analyze_image(
            image_b64, "Transcribe this medical document page.",
            system=REPORT_TRANSCRIBE_SYSTEM, timeout=SCANNED_PAGE_TIMEOUT_S,
        )
    except ollama_client.LLMError:
        return await ollama_client.analyze_image(
            image_b64, "Transcribe this medical document page.",
            system=REPORT_TRANSCRIBE_SYSTEM, timeout=SCANNED_PAGE_TIMEOUT_S,
        )


async def _read_scanned_pdf(contents: bytes) -> str:
    """No text layer — render each page to a real image and read it with
    the real vision model. This is genuinely slow (a real model call per
    page), which is why it's capped at MAX_SCANNED_PAGES."""
    doc = fitz.open(stream=contents, filetype="pdf")
    try:
        pages_to_read = min(len(doc), MAX_SCANNED_PAGES)
        transcripts = []
        for i in range(pages_to_read):
            # 120 dpi, not 200 — this machine runs the vision model with well
            # under 1GB of free RAM once the backend/frontend/editor are also
            # up, and the larger bitmap was pushing real requests into
            # timeouts/EOF errors from Ollama. 120dpi is still legible for
            # transcription and roughly halves the pixel count.
            pix = doc[i].get_pixmap(dpi=120)
            image_b64 = base64.b64encode(pix.tobytes("png")).decode("utf-8")
            result = await _transcribe_page(image_b64, i + 1)
            transcripts.append(f"[Page {i + 1}] {result.text.strip()}")
        if len(doc) > MAX_SCANNED_PAGES:
            transcripts.append(f"[... {len(doc) - MAX_SCANNED_PAGES} additional page(s) not transcribed]")
        return "\n\n".join(transcripts)
    finally:
        doc.close()


async def read_report(contents: bytes, filename: str) -> str:
    """Returns real extracted text. Raises on genuine failure (corrupt PDF,
    vision model unavailable) — no fabricated fallback text."""
    if _is_pdf(filename, contents):
        reader = PdfReader(io.BytesIO(contents))
        pages = [page.extract_text() or "" for page in reader.pages]
        text = "\n".join(p.strip() for p in pages if p.strip())
        if text.strip():
            return text.strip()
        # No text layer — this is the normal case for a scanned document,
        # not an error. Fall back to real vision OCR instead of raising.
        return await _read_scanned_pdf(contents)

    if _is_image(filename):
        image_b64 = base64.b64encode(contents).decode("utf-8")
        result = await ollama_client.analyze_image(
            image_b64, "Transcribe this medical document.", system=REPORT_TRANSCRIBE_SYSTEM,
        )
        return result.text.strip()

    # plain text (.txt or unlabeled) — decode as-is, real content either way
    return contents.decode("utf-8", errors="replace").strip()
