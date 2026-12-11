import json
from typing import Dict, List, Optional
import google.generativeai as genai
import httpx

from app.core.config import settings

FEATHERLESS_CHAT_URL = "https://api.featherless.ai/v1/chat/completions"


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


def generate_with_featherless(prompt: str, timeout: float = 15.0) -> Optional[dict]:
    """Queries Featherless AI OpenAI-compatible serverless LLM endpoint for open-source clinical models."""
    api_key = (settings.FEATHERLESS_API_KEY or "").strip()
    if len(api_key) < 8:
        return None
    try:
        resp = httpx.post(
            FEATHERLESS_CHAT_URL,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
            },
            json={
                "model": settings.FEATHERLESS_MODEL,
                "max_tokens": 1024,
                "temperature": 0.2,
                "messages": [
                    {
                        "role": "system",
                        "content": "You are a clinical healthcare NLP engine. Always reply strictly in valid JSON.",
                    },
                    {"role": "user", "content": prompt},
                ],
            },
            timeout=timeout,
        )
        if resp.status_code != 200:
            return None
        choices = resp.json().get("choices", [])
        if not choices:
            return None
        content = choices[0].get("message", {}).get("content", "")
        return extract_json_payload(content)
    except Exception:
        return None


def generate_with_gemini(prompt: str) -> Optional[dict]:
    """Queries Google Gemini structured text generation."""
    api_key = (settings.GEMINI_API_KEY or "").strip()
    if len(api_key) < 10:
        return None
    try:
        genai.configure(api_key=api_key)
        model = genai.GenerativeModel(settings.GEMINI_MODEL)
        resp = model.generate_content(prompt)
        return extract_json_payload(resp.text or "")
    except Exception:
        return None


def generate_clinical_json(prompt: str) -> Optional[dict]:
    """
    Resilient Multi-Provider Clinical AI Router:
    Tries Gemini 2.5 Flash first, failing over seamlessly to Featherless AI open-source LLM API.
    """
    result = generate_with_gemini(prompt)
    if result is not None:
        return result
    return generate_with_featherless(prompt)


def get_active_ai_providers() -> List[str]:
    providers: List[str] = []
    if settings.GEMINI_API_KEY and len(settings.GEMINI_API_KEY.strip()) > 10:
        providers.append(f"Gemini ({settings.GEMINI_MODEL})")
    if settings.FEATHERLESS_API_KEY and len(settings.FEATHERLESS_API_KEY.strip()) >= 8:
        providers.append(f"Featherless AI ({settings.FEATHERLESS_MODEL})")
    if not providers:
        providers.append("Offline Clinical Lexicon Engine")
    return providers
