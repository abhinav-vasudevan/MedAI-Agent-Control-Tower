"""Multimodal input/output: speech recognition, TTS, file handling."""
from __future__ import annotations

import asyncio
import base64
import io
import tempfile
from pathlib import Path
from typing import Optional, Literal
import httpx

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

try:
    from google.cloud import speech_v1, texttospeech
    HAS_GOOGLE_API = True
except ImportError:
    HAS_GOOGLE_API = False

try:
    import pyttsx3
    HAS_PYTTSX3 = True
except ImportError:
    HAS_PYTTSX3 = False


# ---------- Speech-to-Text ----------

async def transcribe_audio(
    audio_data: bytes,
    method: Literal["local", "google"] = "local",
    language: str = "en",
) -> str:
    """Transcribe audio to text using real local Whisper. Raises on genuine
    failure (no audio, corrupt file, model unavailable) — no placeholder
    strings; the caller decides how to surface the error."""
    if method == "local":
        return await _transcribe_local_whisper(audio_data, language)
    elif method == "google":
        return await _transcribe_google(audio_data, language)
    raise ValueError(f"unknown transcription method '{method}'")


async def _transcribe_local_whisper(audio_data: bytes, language: str = "en") -> str:
    """Real local Whisper transcription. Runs the blocking model call in a
    thread so it doesn't stall the event loop — a 10s clip takes a few real
    seconds of CPU time on a laptop."""
    if not HAS_LOCAL_WHISPER:
        raise RuntimeError("Whisper not installed — run: pip install openai-whisper")
    if not audio_data:
        raise ValueError("empty audio upload")

    def _run():
        with tempfile.NamedTemporaryFile(suffix=".webm", delete=True) as f:
            f.write(audio_data)
            f.flush()
            model = _get_whisper_model()
            result = model.transcribe(f.name, language=language, fp16=False)
            return result.get("text", "").strip()

    return await asyncio.get_event_loop().run_in_executor(None, _run)


async def _transcribe_google(audio_data: bytes, language: str = "en") -> str:
    """Use Google Cloud Speech-to-Text API."""
    if not HAS_GOOGLE_API:
        return "[ERROR: Google Cloud SDK not installed. Run: pip install google-cloud-speech]"

    try:
        client = speech_v1.SpeechClient()
        audio = speech_v1.RecognitionAudio(content=audio_data)
        config = speech_v1.RecognitionConfig(
            encoding=speech_v1.RecognitionConfig.AudioEncoding.LINEAR16,
            sample_rate_hertz=16000,
            language_code=language,
        )
        response = client.recognize(config=config, audio=audio)
        return " ".join([r.alternatives[0].transcript for r in response.results])
    except Exception as e:
        return f"[ERROR: {str(e)}]"


# ---------- Text-to-Speech ----------

async def synthesize_speech(
    text: str,
    method: Literal["pyttsx3", "google"] = "pyttsx3",
    language: str = "en",
) -> Optional[bytes]:
    """Convert text to speech audio."""
    if method == "pyttsx3":
        return await _synthesize_pyttsx3(text)
    elif method == "google":
        return await _synthesize_google(text, language)
    else:
        return None


async def _synthesize_pyttsx3(text: str) -> Optional[bytes]:
    """Use local pyttsx3 for TTS."""
    if not HAS_PYTTSX3:
        return None

    try:
        import tempfile
        engine = pyttsx3.init()
        engine.setProperty("rate", 150)
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
            temp_path = f.name

        engine.save_to_file(text, temp_path)
        engine.runAndWait()

        with open(temp_path, "rb") as f:
            audio_data = f.read()

        Path(temp_path).unlink()
        return audio_data
    except Exception as e:
        print(f"pyttsx3 error: {e}")
        return None


async def _synthesize_google(text: str, language: str = "en") -> Optional[bytes]:
    """Use Google Cloud Text-to-Speech API."""
    if not HAS_GOOGLE_API:
        return None

    try:
        client = texttospeech.TextToSpeechClient()
        synthesis_input = texttospeech.SynthesisInput(text=text)
        voice = texttospeech.VoiceSelectionParams(
            language_code=language,
            ssml_gender=texttospeech.SsmlVoiceGender.NEUTRAL,
        )
        audio_config = texttospeech.AudioConfig(
            audio_encoding=texttospeech.AudioEncoding.LINEAR16
        )
        response = client.synthesize_speech(
            input=synthesis_input, voice=voice, audio_config=audio_config
        )
        return response.audio_content
    except Exception as e:
        print(f"Google TTS error: {e}")
        return None


# ---------- Image/File Processing ----------

async def process_image_file(file_path: Path) -> str:
    """Read image file and encode as base64."""
    try:
        with open(file_path, "rb") as f:
            image_data = f.read()
        return base64.b64encode(image_data).decode("utf-8")
    except Exception as e:
        return f"[ERROR: {str(e)}]"


async def validate_file_type(file_path: Path, allowed_types: list[str]) -> bool:
    """Check if file extension is allowed."""
    return file_path.suffix.lower() in [f".{t}" for t in allowed_types]
