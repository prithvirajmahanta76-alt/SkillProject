import os
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.core.config import settings
from app.core.security import create_access_token, require_role

router = APIRouter()

ROLE_DEFAULT_NAMES = {
    "kiosk": "Hospital Kiosk Terminal",
    "nurse": "Staff Nurse (Triage Desk)",
    "clinician": "Dr. Anjali Mishra (MD, General Medicine)",
    "admin": "Hospital Medical Superintendent",
}


def _expected_pin_for_role(role: str) -> Optional[str]:
    if role == "kiosk":
        return None
    if role == "nurse":
        return os.getenv("SIGNBRIDGE_NURSE_PIN", "2210")
    if role == "clinician":
        return os.getenv("SIGNBRIDGE_CLINICIAN_PIN", "4421")
    if role == "admin":
        return os.getenv("SIGNBRIDGE_ADMIN_PIN", "9900")
    return None


class LoginRequest(BaseModel):
    role: str = Field(..., description="kiosk, nurse, clinician, or admin", json_schema_extra={"example": "clinician"})
    actor_name: Optional[str] = Field(default=None, json_schema_extra={"example": "Dr. Anjali Mishra"})
    pin: Optional[str] = Field(default=None, description="Staff PIN for clinician/nurse/admin roles", json_schema_extra={"example": "4421"})


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    actor_name: str
    expires_in: int


@router.post("/login", response_model=LoginResponse, summary="Authenticate Clinical or Kiosk Role")
async def login_role(request: LoginRequest) -> LoginResponse:
    role = request.role.strip().lower()
    if role not in ROLE_DEFAULT_NAMES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported role. Choose kiosk, nurse, clinician, or admin.",
        )

    expected_pin = _expected_pin_for_role(role)
    if expected_pin is not None and (request.pin or "").strip() != expected_pin:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid clinical staff PIN.",
        )

    actor_name = (request.actor_name or "").strip() or ROLE_DEFAULT_NAMES[role]
    subject = f"{role}:{actor_name.lower().replace(' ', '_')[:24]}"
    token = create_access_token(
        subject=subject,
        role=role,
        actor_name=actor_name,
        expires_seconds=settings.SESSION_EXPIRE_SECONDS,
    )
    return LoginResponse(
        access_token=token,
        role=role,
        actor_name=actor_name,
        expires_in=settings.SESSION_EXPIRE_SECONDS,
    )


@router.get("/config", summary="Inspect Auth Environment Flags")
async def get_auth_config():
    return {
        "environment": settings.ENVIRONMENT,
        "show_demo_pins": settings.ENVIRONMENT.lower() != "production",
    }


@router.get("/me", summary="Inspect Current Authenticated Session")
async def get_current_actor(actor: dict = Depends(require_role("kiosk", "nurse", "clinician", "admin"))):
    return {
        "authenticated": True,
        "subject": actor["sub"],
        "role": actor["role"],
        "actor_name": actor["name"],
        "expires_at": actor["exp"],
    }
