from typing import Any, Dict, List, Optional
import httpx

from app.core.config import settings

_DEFAULT_CLINICAL_DOMAINS: List[Dict[str, Any]] = [
    {
        "code": "medical",
        "title": "Medical",
        "subdomains": [
            {"code": "medical.general_health_wellness", "title": "General health wellness"},
            {"code": "medical.symptoms_diagnosis", "title": "Symptoms diagnosis"},
            {"code": "medical.healthcare_navigation", "title": "Healthcare navigation"},
        ],
    },
    {
        "code": "language",
        "title": "Language",
        "subdomains": [
            {"code": "language.translation", "title": "Translation"},
            {"code": "language.multilingual_communication", "title": "Multilingual communication"},
            {"code": "language.specific_language", "title": "Specific language"},
        ],
    },
]


def has_adaption_credentials() -> bool:
    """Returns True when an Adaption Labs API key (pt_live_...) is configured."""
    return len((settings.ADAPTION_API_KEY or "").strip()) >= 10


def _adaption_headers() -> Dict[str, str]:
    return {
        "Authorization": f"Bearer {(settings.ADAPTION_API_KEY or '').strip()}",
        "Content-Type": "application/json",
    }


def list_adaption_domains() -> Dict[str, Any]:
    """Fetches Adaption Labs domain taxonomy (live when configured, clinical defaults offline)."""
    if has_adaption_credentials():
        url = f"{settings.ADAPTION_BASE_URL.rstrip('/')}/api/v1/datasets/invent/domains"
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.get(url, headers=_adaption_headers())
            if resp.status_code == 200:
                domains = resp.json().get("domains", [])
                relevant = [d for d in domains if d.get("code") in {"medical", "language"}]
                return {
                    "provider": "adaption_live",
                    "total_domains": len(domains),
                    "clinical_domains": relevant or _DEFAULT_CLINICAL_DOMAINS,
                }
        except Exception:
            pass
    return {
        "provider": "offline_fallback",
        "total_domains": len(_DEFAULT_CLINICAL_DOMAINS),
        "clinical_domains": _DEFAULT_CLINICAL_DOMAINS,
    }


def list_adaption_datasets() -> Dict[str, Any]:
    """Lists generated synthetic clinical datasets registered on Adaption Labs."""
    if has_adaption_credentials():
        url = f"{settings.ADAPTION_BASE_URL.rstrip('/')}/api/v1/datasets"
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.get(url, headers=_adaption_headers())
            if resp.status_code == 200:
                payload = resp.json()
                return {
                    "provider": "adaption_live",
                    "datasets": payload.get("datasets", []),
                    "next_cursor": payload.get("next_cursor"),
                }
        except Exception:
            pass
    return {"provider": "offline_fallback", "datasets": [], "next_cursor": None}


def invent_clinical_isl_dataset(
    dataset_prompt: str,
    rows: int = 20,
    name: str = "SignBridge_Clinical_ISL_Eval",
    training_type: str = "instruction_dataset",
    estimate: bool = True,
    domains: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Calls Adaption POST /api/v1/datasets/invent to estimate or invent synthetic clinical ISL datasets."""
    target_domains = domains or ["medical", "language"]
    payload: Dict[str, Any] = {
        "dataset_prompt": dataset_prompt,
        "rows": max(1, min(rows, 5000)),
        "name": name,
        "training_type": training_type,
        "domains": target_domains,
        "estimate": bool(estimate),
    }

    if has_adaption_credentials():
        url = f"{settings.ADAPTION_BASE_URL.rstrip('/')}/api/v1/datasets/invent"
        try:
            with httpx.Client(timeout=10.0) as client:
                resp = client.post(url, headers=_adaption_headers(), json=payload)
            if resp.status_code == 200:
                data = resp.json()
                data["provider"] = "adaption_live"
                return data
        except Exception:
            pass

    return {
        "provider": "offline_fallback",
        "estimate": bool(estimate),
        "rows": payload["rows"],
        "name": name,
        "training_type": training_type,
        "domains": target_domains,
        "subdomains": [
            "medical.symptoms_diagnosis",
            "medical.healthcare_navigation",
            "language.translation",
            "language.multilingual_communication",
        ],
        "status": "estimated" if estimate else "queued_offline",
        "dataset_id": None,
    }


def get_adaption_dataset_status(dataset_id: str) -> Dict[str, Any]:
    """Polls dataset generation status from Adaption Labs."""
    if has_adaption_credentials():
        url = f"{settings.ADAPTION_BASE_URL.rstrip('/')}/api/v1/datasets/{dataset_id}/status"
        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.get(url, headers=_adaption_headers())
            if resp.status_code == 200:
                data = resp.json()
                data["provider"] = "adaption_live"
                return data
        except Exception:
            pass
    return {"provider": "offline_fallback", "dataset_id": dataset_id, "status": "unknown"}
