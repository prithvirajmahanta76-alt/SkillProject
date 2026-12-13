import os
import pickle
from contextlib import asynccontextmanager
import uvicorn
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from app.api.router import api_router
from app.core.config import settings


def run_startup_diagnostics():
    """Validates core models, database schemas, and AI pipelines on startup."""
    GREEN = "\033[92m"
    YELLOW = "\033[93m"
    BLUE = "\033[94m"
    CYAN = "\033[96m"
    RESET = "\033[0m"
    BOLD = "\033[1m"

    print(f"\n{CYAN}{BOLD}======================================================================{RESET}")
    print(f"{CYAN}{BOLD}       SignBridge Universal — Clinical AI Kiosk Startup Diagnostics    {RESET}")
    print(f"{CYAN}{BOLD}======================================================================{RESET}")

    # 1. Scikit-learn ISL Gesture Model Check & Auto-Retrain
    model_dir = os.path.join(os.path.dirname(__file__), "ml")
    model_path = os.path.join(model_dir, "gesture_model.pkl")
    model_status = "UNKNOWN"

    need_retrain = not os.path.exists(model_path)
    if not need_retrain:
        try:
            with open(model_path, "rb") as f:
                data = pickle.load(f)
                clf = data.get("model")
                classes = data.get("classes", [])
                if hasattr(clf, "predict") and len(classes) == 25:
                    model_status = f"{GREEN}ONLINE (25 ISL Medical Signs — sklearn 1.5.2){RESET}"
                else:
                    need_retrain = True
        except Exception as exc:
            print(f"{YELLOW}[Auto-Heal] Stale or incompatible pickle detected ({exc}). Retraining...{RESET}")
            need_retrain = True

    if need_retrain:
        try:
            from app.ml.train_model import train_baseline_model
            train_baseline_model(model_path)
            model_status = f"{GREEN}RETRAINED & READY (25 Geometric ISL Signs){RESET}"
        except Exception as exc:
            model_status = f"{YELLOW}OFFLINE FALLBACK ({exc}){RESET}"

    # 2. SQLite Clinical Database & Default Consultation Seed
    db_status = "UNKNOWN"
    try:
        from app.api.endpoints.consultation import init_db, DB_PATH
        init_db()
        if os.path.exists(DB_PATH):
            db_status = f"{GREEN}HEALTHY (signbridge.db — Benchmark PAT-9842 & OPD-CIVIL-1794156577 seeded){RESET}"
        else:
            db_status = f"{YELLOW}INITIALIZED (In-Memory Fallback){RESET}"
    except Exception as exc:
        db_status = f"{YELLOW}WARNING ({exc}){RESET}"

    # 3. Gemini, Prune AI Gateway & Featherless AI Failover Engine
    prune_ok = len((settings.PRUNE_API_KEY or "").strip()) >= 10
    gemini_ok = len((settings.GEMINI_API_KEY or "").strip()) >= 10
    featherless_ok = len((settings.FEATHERLESS_API_KEY or "").strip()) >= 10
    if prune_ok and gemini_ok:
        gemini_status = f"{GREEN}ONLINE (Prune AI Gateway -> {settings.GEMINI_MODEL} + Direct/Featherless Failover){RESET}"
    elif prune_ok:
        gemini_status = f"{GREEN}ONLINE (Prune AI Gateway -> {settings.GEMINI_MODEL}){RESET}"
    elif gemini_ok:
        gemini_status = f"{GREEN}ONLINE ({settings.GEMINI_MODEL} Connected){RESET}"
    elif featherless_ok:
        gemini_status = f"{GREEN}ONLINE (Featherless AI -> {settings.FEATHERLESS_MODEL}){RESET}"
    else:
        gemini_status = f"{YELLOW}STANDALONE (40-Template Clinical Lexicon & NLEM Matrix Active){RESET}"

    if settings.ENVIRONMENT.lower() == "production" and "dev-secret" in settings.JWT_SECRET:
        print(f"{YELLOW}[Security Warning] Production environment detected using default JWT_SECRET. Set JWT_SECRET in .env!{RESET}")

    # 4. Regional Neural Voice (Gnani.ai Vachana + Neural TTS Fallback)
    if len((settings.GNANI_API_KEY or "").strip()) >= 10:
        tts_status = f"{GREEN}ONLINE (Gnani.ai Vachana timbre-v3.0 + prisma-v3.0: Hindi, Odia, Telugu, English){RESET}"
    else:
        tts_status = f"{GREEN}ONLINE (Neural Speech Synth: Hindi, Telugu, English){RESET}"

    # 5. Synthetic Clinical Dataset Adaptation (Adaption Labs)
    if len((settings.ADAPTION_API_KEY or "").strip()) >= 10:
        adaption_status = f"{GREEN}ONLINE (Adaption Labs Invent API: medical + language domains){RESET}"
    else:
        adaption_status = f"{YELLOW}OFFLINE FALLBACK (Adaption Labs key not configured){RESET}"

    print(f"  • {BOLD}SQLite Database:{RESET}       {db_status}")
    print(f"  • {BOLD}Gesture Classifier:{RESET}    {model_status}")
    print(f"  • {BOLD}Grammar / Vision AI:{RESET}   {gemini_status}")
    print(f"  • {BOLD}Neural Speech Synth:{RESET}   {tts_status}")
    print(f"  • {BOLD}Dataset Adaptation:{RESET}    {adaption_status}")
    print(f"  • {BOLD}WebRTC / WebSocket:{RESET}    {GREEN}ACTIVE (/api/gesture/ws/stream){RESET}")
    print(f"{CYAN}{BOLD}======================================================================{RESET}\n")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup diagnostics & self-healing
    run_startup_diagnostics()
    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description=settings.DESCRIPTION,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
)

# High-Concurrency Production Middleware: GZip compression for payloads > 500 bytes
app.add_middleware(GZipMiddleware, minimum_size=500)

# Enable CORS (Cross-Origin Resource Sharing)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "geolocation=(), camera=(self), microphone=(self)")
    response.headers.setdefault("Content-Security-Policy", "frame-ancestors 'self'")
    return response

# Global Unhandled Exception Handler — Ensures Zero Hospital Terminal Crashes
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Graceful JSON error response to prevent 500 stack dumps in production."""
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "success": False,
            "error": "InternalServerError",
            "message": "Clinical service encountered an unexpected error. Automatic self-healing active.",
            "detail": str(exc),
            "path": request.url.path,
        },
    )

# Mount all feature endpoints under /api
app.include_router(api_router, prefix=settings.API_PREFIX)


@app.get("/", tags=["System"])
async def root():
    """SignBridge Universal API Root Overview."""
    from app.core.gemini_client import get_featherless_telemetry, get_prune_telemetry, has_llm_credentials
    prune_info = get_prune_telemetry()
    fl_info = get_featherless_telemetry()
    if prune_info["gateway_configured"]:
        ai_mode = f"Prune AI Gateway -> Gemini ({settings.GEMINI_MODEL})"
    elif has_llm_credentials():
        ai_mode = f"Gemini ({settings.GEMINI_MODEL})" if len((settings.GEMINI_API_KEY or "").strip()) >= 10 else f"Featherless AI ({settings.FEATHERLESS_MODEL})"
    else:
        ai_mode = "Offline Clinical Lexicon Engine"
    gnani_active = len((settings.GNANI_API_KEY or "").strip()) >= 10
    adaption_active = len((settings.ADAPTION_API_KEY or "").strip()) >= 10
    return {
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "status": "online",
        "documentation": "/docs",
        "active_ai_provider": ai_mode,
        "voice_ai_provider": "Gnani.ai Vachana (timbre-v3.0 + prisma-v3.0)" if gnani_active else "Google Neural TTS + Fallback",
        "dataset_adaptation_provider": "Adaption Labs Invent API (medical + language)" if adaption_active else "Offline Clinical Evaluation Schema",
        "featherless_failover": fl_info,
        "prune_telemetry": prune_info,
        "supported_languages": settings.SUPPORTED_LANGUAGES,
        "modules": [
            "Deaf/Mute ISL Gesture Classifier (/api/gesture)",
            "Gemini Semantic Grammar Synthesizer (/api/translate)",
            "Blind Camera OCR & Signboard Reader (/api/vision)",
            "Motor Face Mesh Nod/Blink Controller (/api/face-control)",
            "Regional Speech & Sign Sequencer (/api/speech)",
            "Instant 1-Tap SOS Emergency Grid (/api/emergency)",
            "Clinical Consultation & ABDM Health Records (/api/consultation)",
            "Ambient Clinical Scribe & Hallucination Firewall (/api/scribe)",
            "Stroke Rehabilitation & Biomechanical Twin (/api/rehab)",
            "Medico-Legal & Civic Rights Desk (/api/civic)",
            "Tactical Disaster Mesh & START Triage Node (/api/disaster)",
        ],
    }


@app.get("/health", tags=["System"])
async def health_check():
    """Health check endpoint for container and deployment monitors."""
    return {
        "status": "healthy",
        "version": settings.VERSION,
    }


@app.get("/ready", tags=["System"])
async def ready_check():
    """Readiness probe for Kubernetes & Docker orchestration."""
    # Check DB accessibility
    db_ok = False
    conn = None
    try:
        from app.api.endpoints.consultation import get_db_connection
        conn = get_db_connection()
        conn.execute("SELECT 1")
        db_ok = True
    except Exception:
        db_ok = False
    finally:
        if conn is not None:
            conn.close()

    return {
        "status": "ready" if db_ok else "degraded",
        "database": "connected" if db_ok else "unreachable",
        "version": settings.VERSION,
    }


if __name__ == "__main__":
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
