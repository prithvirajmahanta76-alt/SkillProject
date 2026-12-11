import os
from typing import List
from pydantic import BaseModel, Field


def _parse_cors_origins() -> List[str]:
    env_val = os.getenv("ALLOWED_ORIGINS", "")
    defaults = [
        "http://localhost:5173",
        "http://localhost:3000",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:3000",
        "http://localhost",
        "http://127.0.0.1",
        "http://localhost:80",
    ]
    if not env_val:
        return defaults
    parsed = [o.strip() for o in env_val.split(",") if o.strip() and o.strip() != "*"]
    return list(dict.fromkeys(parsed + defaults))


class Settings(BaseModel):
    PROJECT_NAME: str = "SignBridge Universal API"
    VERSION: str = "1.0.0"
    DESCRIPTION: str = (
        "Multi-modal assistive healthcare and communication bridge for "
        "Deaf/Mute, Blind/Low-Vision, Motor-Impaired, and Elderly patients."
    )
    API_PREFIX: str = "/api"

    # AI & Cloud Configuration
    GEMINI_API_KEY: str = Field(default_factory=lambda: os.getenv("GEMINI_API_KEY", ""))
    FIREBASE_CONFIG: str = Field(default_factory=lambda: os.getenv("FIREBASE_CONFIG", "{}"))

    # Security & CORS (explicit origins for credentialed requests)
    CORS_ORIGINS: List[str] = Field(default_factory=_parse_cors_origins)

    # Localization
    DEFAULT_LANGUAGE: str = "en-IN"
    SUPPORTED_LANGUAGES: List[str] = [
        "en-IN",  # Indian English
        "hi-IN",  # Hindi
        "or-IN",  # Odia
        "te-IN",  # Telugu
    ]


settings = Settings()

