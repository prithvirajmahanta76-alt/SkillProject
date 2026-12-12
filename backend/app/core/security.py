import base64
import hashlib
import hmac
import json
import time
from typing import Any, Dict, Optional
from fastapi import Header, HTTPException, status

from app.core.config import settings

VALID_ROLES = {"kiosk", "nurse", "clinician", "admin"}


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_access_token(
    subject: str,
    role: str,
    actor_name: str,
    expires_seconds: Optional[int] = None,
) -> str:
    """Issues an HMAC-SHA256 signed JWT for SignBridge clinical/kiosk RBAC."""
    if role not in VALID_ROLES:
        raise ValueError(f"Invalid role: {role}")

    now = int(time.time())
    exp = now + int(expires_seconds or settings.SESSION_EXPIRE_SECONDS)
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": subject,
        "role": role,
        "name": actor_name,
        "iat": now,
        "exp": exp,
    }

    h_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    sig = hmac.new(settings.JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{h_b64}.{p_b64}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> Dict[str, Any]:
    """Verifies JWT signature and expiration cleanly."""
    parts = token.split(".")
    if len(parts) != 3:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed authentication token.",
        )

    h_b64, p_b64, s_b64 = parts
    signing_input = f"{h_b64}.{p_b64}".encode("ascii")
    expected_sig = hmac.new(settings.JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()

    try:
        supplied_sig = _b64url_decode(s_b64)
        if not hmac.compare_digest(expected_sig, supplied_sig):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token signature.",
            )
        payload = json.loads(_b64url_decode(p_b64).decode("utf-8"))
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Corrupted token payload.",
        )

    if int(payload.get("exp", 0)) < int(time.time()):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Clinical session expired. Please authenticate again.",
        )
    return payload


def extract_optional_actor(authorization: Optional[str]) -> Dict[str, Any]:
    """Parses Bearer token if supplied; falls back to anonymous Kiosk Terminal context on missing/expired token."""
    if authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization.split(" ", 1)[1].strip()
        if raw_token:
            try:
                return decode_access_token(raw_token)
            except HTTPException:
                pass
    return {
        "sub": "kiosk-terminal",
        "role": "kiosk",
        "name": "Hospital OPD Kiosk",
    }


def require_role(*allowed_roles: str):
    """FastAPI dependency enforcing valid JWT Bearer auth and role membership."""

    async def _dependency(authorization: Optional[str] = Header(default=None, alias="Authorization")) -> Dict[str, Any]:
        if not authorization or not authorization.lower().startswith("bearer "):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required. Provide Bearer token from /api/auth/login.",
            )
        raw_token = authorization.split(" ", 1)[1].strip()
        actor = decode_access_token(raw_token)
        if actor.get("role") not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{actor.get('role')}' is not authorized for this clinical action.",
            )
        return actor

    return _dependency
