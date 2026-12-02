"""Speech input: real local Whisper transcription of a recorded complaint."""
from __future__ import annotations

import asyncio
import tempfile
from pathlib import Path

try:
    import whisper
    HAS_LOCAL_WHISPER = True
except ImportError:
    HAS_LOCAL_WHISPER = False

_whisper_model = None  # loaded once, lazily, on first real transcription


def _get_whisper_model():
    global _whisper_model
    if _whisper_model is None:
        _whisper_model = whisper.load_model("base")
    return _whisper_model


async def transcribe_audio(audio_data: bytes, language: str = "en") -> str:
    """Real local Whisper transcription. Raises on genuine failure (no audio,
    corrupt file, Whisper or ffmpeg unavailable): no placeholder strings, the
    caller decides how to surface the error. The blocking model call runs in
    a thread so it never stalls the event loop."""
    if not HAS_LOCAL_WHISPER:
        raise RuntimeError("Whisper not installed: run `pip install openai-whisper` (needs ffmpeg on PATH)")
    if not audio_data:
        raise ValueError("empty audio upload")

    def _run():
        # delete=False + explicit close: on Windows an open NamedTemporaryFile
        # is locked, so ffmpeg (spawned by Whisper) couldn't read it.
        with tempfile.NamedTemporaryFile(suffix=".webm", delete=False) as f:
            f.write(audio_data)
            temp_path = f.name
        try:
            result = _get_whisper_model().transcribe(temp_path, language=language, fp16=False)
            return result.get("text", "").strip()
        finally:
            Path(temp_path).unlink(missing_ok=True)

    return await asyncio.get_running_loop().run_in_executor(None, _run)
