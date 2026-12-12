import json
from typing import Optional
from google import genai

from app.core.config import settings


def extract_json_payload(raw_text: str) -> Optional[dict]:
    """Parses JSON cleanly even if wrapped in markdown fenced blocks."""
    cleaned = (raw_text or "").strip()
    if cleaned.startswith("```json"):
        cleaned = cleaned[7:]
    if cleaned.startswith("```"):
        cleaned = cleaned[3:]
    if cleaned.endswith("```"):
        cleaned = cleaned[:-3]
    try:
        return json.loads(cleaned.strip())
    except Exception:
        return None


def generate_clinical_json(prompt: str) -> Optional[dict]:
    """Queries Google Gemini structured JSON generation when GEMINI_API_KEY is active."""
    api_key = (settings.GEMINI_API_KEY or "").strip()
    if len(api_key) < 10:
        return None
    try:
        client = genai.Client(api_key=api_key)
        resp = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=prompt,
        )
        return extract_json_payload(resp.text or "")
    except Exception:
        return None
