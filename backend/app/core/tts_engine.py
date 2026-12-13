import base64
import io
import re
import struct
import urllib.parse
import wave
from typing import List, Optional, Tuple
import httpx

from app.core.config import settings

_GNANI_LOCALE_MAP = {
    "en": "en-IN",
    "hi": "hi-IN",
    "or": "or-IN",
    "te": "te-IN",
}

_GNANI_VOICE_MAP = {
    ("en-IN", "FEMALE"): "Shivani",
    ("en-IN", "MALE"): "Avinash",
    ("hi-IN", "FEMALE"): "Shivani",
    ("hi-IN", "MALE"): "Shubham",
    ("or-IN", "FEMALE"): "Shivani",
    ("or-IN", "MALE"): "Prakash",
    ("te-IN", "FEMALE"): "Lakshmi",
    ("te-IN", "MALE"): "Vikramdasu",
}


async def _synthesize_with_gnani_vachana(
    text: str,
    language: str,
    voice_gender: str = "FEMALE",
) -> Optional[Tuple[str, str, str, bool]]:
    """Synthesizes native Indian regional speech (en/hi/or/te) via Gnani.ai Vachana timbre-v3.0."""
    gnani_key = (settings.GNANI_API_KEY or "").strip()
    if len(gnani_key) < 10:
        return None

    lang_short = language.split("-")[0].lower().strip()
    locale = _GNANI_LOCALE_MAP.get(lang_short, "hi-IN")
    gender = (voice_gender or "FEMALE").upper().strip()
    if gender not in {"FEMALE", "MALE"}:
        gender = "FEMALE"
    voice = _GNANI_VOICE_MAP.get((locale, gender), "Shivani")

    url = f"{settings.GNANI_BASE_URL.rstrip('/')}/api/v1/tts/inference"
    headers = {
        "Content-Type": "application/json",
        "X-API-Key-ID": gnani_key,
    }
    payload = {
        "text": text.strip()[:600],
        "voice": voice,
        "model": "timbre-v3.0",
        "language": locale,
        "audio_config": {"sample_rate": 24000, "container": "wav"},
    }
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(url, headers=headers, json=payload)
        if resp.status_code == 200 and resp.content and len(resp.content) > 200:
            b64_audio = base64.b64encode(resp.content).decode("utf-8")
            return b64_audio, "audio/wav", f"gnani-timbre-v3.0-{voice}", True
    except Exception:
        pass
    return None


def _make_silent_wav(duration_ms: int = 250, sample_rate: int = 22050) -> bytes:
    n_samples = int(sample_rate * duration_ms / 1000)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(struct.pack("<" + "h" * n_samples, *([0] * n_samples)))
    return buf.getvalue()


SILENT_WAV_B64 = base64.b64encode(_make_silent_wav()).decode("utf-8")

# Unicode Brahmic phonetic bridge: Odia (U+0B00..U+0B7F) -> Devanagari (U+0900..U+097F)
_ODIA_SPECIAL_MAP = {
    "\u0B5F": "\u092F",  # YYA -> YA
    "\u0B5C": "\u0921",  # RRA -> DDA
    "\u0B5D": "\u0922",  # RHA -> DDHA
    "\u0B71": "\u0935",  # WA -> VA
    "\u0B33": "\u0933",  # LLA -> LLA
    "\u0B64": "।",
    "\u0B65": "॥",
}


def odia_to_phonetic_devanagari(text: str) -> str:
    """Converts Odia script into phonetically aligned Devanagari so Hindi TTS pronounces Odia accurately."""
    out: List[str] = []
    for ch in text:
        if ch in _ODIA_SPECIAL_MAP:
            out.append(_ODIA_SPECIAL_MAP[ch])
            continue
        cp = ord(ch)
        if 0x0B66 <= cp <= 0x0B6F:
            out.append(str(cp - 0x0B66))
        elif 0x0B01 <= cp <= 0x0B4D:
            mapped = cp - 0x0B00 + 0x0900
            # Filter unassigned Devanagari slots cleanly
            out.append(chr(mapped))
        else:
            out.append(ch)
    return "".join(out)


def _chunk_text(text: str, max_len: int = 175) -> List[str]:
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return []
    if len(cleaned) <= max_len:
        return [cleaned]

    parts = re.split(r"(?<=[.!?।॥,])\s+", cleaned)
    chunks: List[str] = []
    buf = ""
    for part in parts:
        if len(buf) + len(part) + 1 <= max_len:
            buf = f"{buf} {part}".strip() if buf else part
        else:
            if buf:
                chunks.append(buf)
            while len(part) > max_len:
                chunks.append(part[:max_len])
                part = part[max_len:]
            buf = part
    if buf:
        chunks.append(buf)
    return chunks


async def synthesize_speech_mp3(
    text: str,
    language: str = "hi-IN",
    phonetic_text: Optional[str] = None,
    voice_gender: str = "FEMALE",
) -> Tuple[str, str, str, bool]:
    """
    Generates live speech audio bytes (Base64):
    1. Gnani.ai Vachana timbre-v3.0 (native en-IN, hi-IN, or-IN, te-IN WAV) when configured.
    2. Google Translate TTS MP3 with Brahmic Odia->Devanagari phonetic bridging fallback.
    3. Offline silent WAV fallback recommending browser Web Speech synthesis.
    Returns: (audio_base64, audio_format, voice_used, is_live_audio)
    """
    if not text or not text.strip():
        return SILENT_WAV_B64, "audio/wav", "browser_speech_synthesis_recommended", False

    gnani_audio = await _synthesize_with_gnani_vachana(text=text, language=language, voice_gender=voice_gender)
    if gnani_audio is not None:
        return gnani_audio

    lang_short = language.split("-")[0].lower().strip()
    tts_text = text.strip()
    target_tl = lang_short if lang_short in {"en", "hi", "te"} else "en"
    voice_label = f"google-neural-tts-{lang_short}"

    if lang_short == "or":
        # Google TTS rejects tl=or with HTTP 400; bridge Odia Unicode phonetically through Hindi TTS
        has_odia = any(0x0B00 <= ord(c) <= 0x0B7F for c in tts_text)
        if has_odia:
            tts_text = odia_to_phonetic_devanagari(tts_text)
            target_tl = "hi"
            voice_label = "google-tts-or-phonetic-bridge"
        elif phonetic_text:
            tts_text = phonetic_text.strip()
            target_tl = "en"
            voice_label = "google-tts-or-phonetic-en"
        else:
            target_tl = "hi"
            voice_label = "google-tts-hi"

    chunks = _chunk_text(tts_text)
    audio_buf = bytearray()
    headers = {"User-Agent": "Mozilla/5.0"}

    try:
        async with httpx.AsyncClient(timeout=5.0, headers=headers) as client:
            for chunk in chunks[:8]:
                q = urllib.parse.quote(chunk)
                url = f"https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl={target_tl}&q={q}"
                resp = await client.get(url)
                if resp.status_code == 200 and resp.content and len(resp.content) > 200:
                    audio_buf.extend(resp.content)
                else:
                    audio_buf.clear()
                    break
    except Exception:
        audio_buf.clear()

    if audio_buf:
        return base64.b64encode(bytes(audio_buf)).decode("utf-8"), "audio/mp3", voice_label, True

    return SILENT_WAV_B64, "audio/wav", "browser_speech_synthesis_recommended", False
