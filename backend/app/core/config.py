import os
from pathlib import Path
from typing import List
from pydantic import BaseModel, Field


def _load_env_files() -> None:
    """Loads .env files from backend/ and repo root without overriding explicit process env vars."""
    core_dir = Path(__file__).resolve().parent
    candidates = [
        core_dir.parent.parent / ".env",         # backend/.env
        core_dir.parent.parent.parent / ".env",  # workspace root .env
    ]
    for env_path in candidates:
        if not env_path.is_file():
            continue
        try:
            from dotenv import load_dotenv
            load_dotenv(dotenv_path=env_path, override=False)
            continue
        except ImportError:
            pass
        try:
            for raw_line in env_path.read_text(encoding="utf-8").splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, val = line.split("=", 1)
                key = key.strip()
                val = val.strip().strip('"').strip("'")
                if key:
                    os.environ.setdefault(key, val)
        except Exception:
            pass


_load_env_files()


def _parse_cors_origins() -> List[str]:
    env_val = os.getenv("ALLOWED_ORIGINS") or os.getenv("CORS_ORIGINS", "")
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
    ENVIRONMENT: str = Field(default_factory=lambda: os.getenv("ENVIRONMENT", "development"))
    DESCRIPTION: str = (
        "Multi-modal assistive healthcare and communication bridge for "
        "Deaf/Mute, Blind/Low-Vision, Motor-Impaired, and Elderly patients."
    )
    API_PREFIX: str = "/api"

    # Security & Auth
    JWT_SECRET: str = Field(
        default_factory=lambda: os.getenv("JWT_SECRET", "signbridge-hospital-dev-secret-change-in-prod")
    )
    SESSION_EXPIRE_SECONDS: int = 3600

    # AI & Clinical ML Gating
    GEMINI_API_KEY: str = Field(default_factory=lambda: os.getenv("GEMINI_API_KEY", ""))
    GEMINI_MODEL: str = Field(default_factory=lambda: os.getenv("GEMINI_MODEL", "gemini-2.5-flash"))
    PRUNE_API_KEY: str = Field(default_factory=lambda: os.getenv("PRUNE_API_KEY", ""))
    PRUNE_BASE_URL: str = Field(default_factory=lambda: os.getenv("PRUNE_BASE_URL", "https://api.withprune.com/v1"))
    GNANI_API_KEY: str = Field(default_factory=lambda: os.getenv("GNANI_API_KEY", ""))
    GNANI_BASE_URL: str = Field(default_factory=lambda: os.getenv("GNANI_BASE_URL", "https://api.vachana.ai"))
    ADAPTION_API_KEY: str = Field(default_factory=lambda: os.getenv("ADAPTION_API_KEY", ""))
    ADAPTION_BASE_URL: str = Field(default_factory=lambda: os.getenv("ADAPTION_BASE_URL", "https://api.prod.adaptionlabs.ai"))
    FEATHERLESS_API_KEY: str = Field(default_factory=lambda: os.getenv("FEATHERLESS_API_KEY", ""))
    FEATHERLESS_BASE_URL: str = Field(default_factory=lambda: os.getenv("FEATHERLESS_BASE_URL", "https://api.featherless.ai/v1"))
    FEATHERLESS_MODEL: str = Field(default_factory=lambda: os.getenv("FEATHERLESS_MODEL", "Qwen/Qwen2.5-7B-Instruct"))
    CONFIDENCE_THRESHOLD: float = 0.60
    MAX_TRANSITION_VARIANCE: float = 0.35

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

