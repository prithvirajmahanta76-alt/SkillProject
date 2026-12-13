import base64
import json
import threading
from typing import Any, Dict, Optional
import httpx
from google import genai
from google.genai import types

from app.core.config import settings

_TELEMETRY_LOCK = threading.Lock()
_PRUNE_TELEMETRY: Dict[str, Any] = {
    "gateway_configured": False,
    "requests_routed": 0,
    "cache_hits": 0,
    "tokens_saved": 0,
    "cost_saved_usd": 0.0,
    "pii_entities_redacted": 0,
    "vault_guard_active": True,
    "last_model": None,
    "last_receipt_id": None,
}


def has_llm_credentials() -> bool:
    """Returns True when Prune, direct Gemini, or Featherless AI credentials are set."""
    prune_ok = len((settings.PRUNE_API_KEY or "").strip()) >= 10
    gemini_ok = len((settings.GEMINI_API_KEY or "").strip()) >= 10
    featherless_ok = len((settings.FEATHERLESS_API_KEY or "").strip()) >= 10
    return prune_ok or gemini_ok or featherless_ok


def get_featherless_telemetry() -> Dict[str, Any]:
    """Returns Featherless AI open-weights inference failover configuration."""
    return {
        "configured": len((settings.FEATHERLESS_API_KEY or "").strip()) >= 10,
        "base_url": settings.FEATHERLESS_BASE_URL,
        "model": settings.FEATHERLESS_MODEL,
    }


def get_prune_telemetry() -> Dict[str, Any]:
    """Returns live Prune AI Gateway optimization and PII Vault Guard metrics."""
    with _TELEMETRY_LOCK:
        snapshot = dict(_PRUNE_TELEMETRY)
    snapshot["gateway_configured"] = len((settings.PRUNE_API_KEY or "").strip()) >= 10
    snapshot["gateway_base_url"] = settings.PRUNE_BASE_URL
    return snapshot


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


def _prune_model_id() -> str:
    model = (settings.GEMINI_MODEL or "gemini-2.5-flash").strip()
    return model if "/" in model else f"gemini/{model}"


def _extract_prune_text(payload: Dict[str, Any]) -> Optional[str]:
    choices = payload.get("choices")
    if isinstance(choices, list) and choices:
        msg = choices[0].get("message") if isinstance(choices[0], dict) else None
        if isinstance(msg, dict) and isinstance(msg.get("content"), str):
            return msg["content"]

    candidates = payload.get("candidates")
    if isinstance(candidates, list) and candidates:
        content = candidates[0].get("content") if isinstance(candidates[0], dict) else None
        parts = content.get("parts") if isinstance(content, dict) else None
        if isinstance(parts, list):
            texts = [p.get("text", "") for p in parts if isinstance(p, dict) and p.get("text")]
            if texts:
                return "\n".join(texts)
    return None


def _record_prune_metadata(meta: Any) -> None:
    if not isinstance(meta, dict):
        return
    with _TELEMETRY_LOCK:
        _PRUNE_TELEMETRY["gateway_configured"] = True
        _PRUNE_TELEMETRY["requests_routed"] += 1
        if meta.get("cache_hit"):
            _PRUNE_TELEMETRY["cache_hits"] += 1
        _PRUNE_TELEMETRY["tokens_saved"] += int(meta.get("tokens_saved") or 0)
        _PRUNE_TELEMETRY["cost_saved_usd"] = round(
            float(_PRUNE_TELEMETRY["cost_saved_usd"]) + float(meta.get("cost_saved_usd") or 0.0),
            6,
        )
        _PRUNE_TELEMETRY["pii_entities_redacted"] += int(meta.get("pii_entities_redacted") or 0)
        _PRUNE_TELEMETRY["last_model"] = meta.get("receipt_model") or meta.get("mapped_model") or meta.get("original_model")
        _PRUNE_TELEMETRY["last_receipt_id"] = meta.get("receipt_request_id")


def _call_prune_gateway(
    prompt: str,
    data_bytes: Optional[bytes] = None,
    mime_type: Optional[str] = None,
) -> Optional[str]:
    prune_key = (settings.PRUNE_API_KEY or "").strip()
    if len(prune_key) < 10:
        return None
    if data_bytes is not None and not (mime_type or "").startswith("image/"):
        return None

    content: Any = prompt
    if data_bytes is not None and mime_type:
        b64 = base64.b64encode(data_bytes).decode("ascii")
        content = [
            {"type": "text", "text": prompt},
            {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{b64}"}},
        ]

    url = f"{settings.PRUNE_BASE_URL.rstrip('/')}/chat/completions"
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {prune_key}",
        "X-Prune-Cache": "semantic",
    }
    body = {
        "model": _prune_model_id(),
        "messages": [{"role": "user", "content": content}],
    }
    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(url, headers=headers, json=body)
        if resp.status_code != 200:
            return None
        payload = resp.json()
        _record_prune_metadata(payload.get("prune_metadata"))
        return _extract_prune_text(payload)
    except Exception:
        return None


def _call_direct_gemini(
    prompt: str,
    data_bytes: Optional[bytes] = None,
    mime_type: Optional[str] = None,
) -> Optional[str]:
    api_key = (settings.GEMINI_API_KEY or "").strip()
    if len(api_key) < 10:
        return None
    try:
        client = genai.Client(api_key=api_key)
        contents: Any = prompt
        if data_bytes is not None and mime_type:
            contents = [prompt, types.Part.from_bytes(data=data_bytes, mime_type=mime_type)]
        resp = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=contents,
        )
        return resp.text or ""
    except Exception:
        return None


def _call_featherless(prompt: str) -> Optional[str]:
    """Failover clinical text inference via Featherless AI open-weights serverless models."""
    fl_key = (settings.FEATHERLESS_API_KEY or "").strip()
    if len(fl_key) < 10:
        return None
    url = f"{settings.FEATHERLESS_BASE_URL.rstrip('/')}/chat/completions"
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {fl_key}",
    }
    body = {
        "model": settings.FEATHERLESS_MODEL,
        "messages": [{"role": "user", "content": prompt}],
        "max_tokens": 512,
    }
    try:
        with httpx.Client(timeout=12.0) as client:
            resp = client.post(url, headers=headers, json=body)
        if resp.status_code != 200:
            return None
        return _extract_prune_text(resp.json())
    except Exception:
        return None


def generate_clinical_text(
    prompt: str,
    data_bytes: Optional[bytes] = None,
    mime_type: Optional[str] = None,
) -> Optional[str]:
    """Routes clinical queries through Prune AI Gateway -> Direct Gemini -> Featherless AI failover."""
    text = _call_prune_gateway(prompt, data_bytes=data_bytes, mime_type=mime_type)
    if text:
        return text
    text = _call_direct_gemini(prompt, data_bytes=data_bytes, mime_type=mime_type)
    if text:
        return text
    if data_bytes is None:
        return _call_featherless(prompt)
    return None


def generate_clinical_json(
    prompt: str,
    data_bytes: Optional[bytes] = None,
    mime_type: Optional[str] = None,
) -> Optional[dict]:
    """Queries Prune AI Gateway / Google Gemini structured JSON generation when credentials are active."""
    raw_text = generate_clinical_text(prompt, data_bytes=data_bytes, mime_type=mime_type)
    if not raw_text:
        return None
    return extract_json_payload(raw_text)
