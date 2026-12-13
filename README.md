# SignBridge Universal

SignBridge Universal is a two-way clinical accessibility web app built for hospitals and outpatient clinics. It helps **Deaf/Mute**, **Blind/Low-Vision**, **Motor-Impaired**, and **Elderly** patients communicate with doctors and staff across **Indian English (`en-IN`)**, **Hindi (`hi-IN`)**, **Odia (`or-IN`)**, and **Telugu (`te-IN`)** using a standard browser webcam and microphone.

Live backend API: `https://signbridge-api-j8ov.onrender.com` (`/docs`, `/ready`, `/api/speech/providers`)

---

## Why We Built This

Most sign-language projects only go one way—turning webcam gestures into broken English text like `"I PAIN STOMACH"` while giving the doctor no way to respond visually. In Indian clinics, staff and patients also work across regional languages, prescriptions carry drug-allergy and interaction risks, and patients with vision or motor impairments cannot use standard touchscreens.

SignBridge puts two-way ISL communication, regional speech synthesis/transcription, medication OCR & safety checks, hands-free face controls, and emergency triage into one web interface backed by a FastAPI server and SQLite.

---

## What It Does

### 1. Two-Way Hospital Kiosk & Deaf/Mute Hub
- **Patient -> Doctor:** Uses MediaPipe Hands in the browser to extract 21 3D hand landmarks and stream them over WebSocket (`/api/gesture/ws/stream`) to a `scikit-learn` Random Forest classifier trained on 25 core Indian Sign Language (ISL) medical signs, with custom per-patient calibration stored in SQLite.
- **Grammar & Translation:** Turns discrete sign tokens into polite clinical sentences in English, Hindi, Odia, or Telugu via `/api/translate/synthesize`, checking patient allergies and drug cross-reactivity at the same time.
- **Doctor -> Patient:** Doctors speak or type replies, which are tokenized into ISL gloss sequences and animated frame-by-frame on a 21-point canvas avatar alongside bilingual captions.

### 2. Blind & Low-Vision Assistant (`/api/vision`)
- Scans medicine strips/packaging and hospital corridor signboards to extract drug names, dosage, expiry warnings, and spatial directions for spoken readout.
- Runs Drug-Drug Interaction (DDI) checks (`/api/vision/check-ddi`) against active medications and patient allergies.

### 3. Motor-Impaired Hands-Free Control (`/api/face-control`)
- Uses MediaPipe Face Mesh Eye Aspect Ratio (EAR) and head pitch/yaw relative to calibrated baselines so patients can confirm, cancel, or trigger emergency actions without touching a screen.

### 4. Emergency SOS, Triage & Clinical Workflows
- **Emergency Grid (`/api/emergency`):** 1-tap SOS cards persisted to SQLite (`emergency_alerts`) plus Emergency Severity Index (ESI Level 1–5) grading combining ISL tokens (`BREATHE`, `CHEST`, `PAIN`, `WATER`, etc.) and optional vitals.
- **Consultations & Records (`/api/consultation`):** Patient registry, printable HTML OPD slips with SHA-256 verification hashes, HL7 FHIR R4 bundle export, simulated ABDM M1/M2/M3 flows, offline request sync, and JWT/RBAC audit logs (`kiosk`, `nurse`, `clinician`, `admin`).
- **Additional Clinical Modules:** Cough acoustic DSP screening (`/api/speech/analyze-cough`), Ambient Clinical Scribe SOAP extraction (`/api/scribe`), 3D Rehab pose tracking (`/api/rehab`), Civic Legal grievance notices (`/api/civic`), and Disaster START triage & acoustic whistle detection (`/api/disaster`).

---

## AI, Voice & Dataset Integrations

- **Prune AI Gateway (`backend/app/core/gemini_client.py`):** Routes clinical LLM and Vision OCR calls through `https://api.withprune.com/v1/chat/completions` (`X-Prune-Cache: semantic`, PII Vault Guard, model remapping, and telemetry receipts exposed on `GET /` and `GET /api/speech/providers`), falling back automatically to direct `google-genai` and offline clinical lexicons.
- **Gnani.ai Vachana (`backend/app/core/tts_engine.py`, `speech.py`):** Powers native regional TTS (`timbre-v3.0`) and STT (`prisma-v3.0`) across `en-IN`, `hi-IN`, `or-IN`, and `te-IN`, with Google Neural TTS and browser Web Speech fallbacks.
- **Adaption Labs (`backend/app/core/adaption_client.py`, `translate.py`):** Connects to `https://api.prod.adaptionlabs.ai` (`medical` and `language` domains) via `/api/translate/adaption/*` to estimate and generate synthetic multilingual ISL evaluation datasets without exposing real patient data.
- **Graphify (`graphify-out/`):** Built using `graphifyy` AST extraction and community clustering across the backend and frontend codebase (`graphify-out/GRAPH_REPORT.md`, `graphify-out/graph.json`, and interactive `graphify-out/graph.html`, surfaced in `GET /api/speech/providers`).

---

## Project Structure

```text
SkillProject/
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   ├── router.py              # Central FastAPI APIRouter
│   │   │   └── endpoints/             # auth, gesture, translate, vision_reader,
│   │   │                              # face_control, speech, emergency,
│   │   │                              # consultation, scribe, rehab, civic, disaster
│   │   ├── core/                      # config, security, clinical_safety,
│   │   │                              # gemini_client, tts_engine, adaption_client
│   │   ├── data/signbridge.db         # Seeded SQLite WAL database
│   │   ├── ml/                        # vocabulary, landmarks, train_model, gesture_model.pkl
│   │   └── main.py                    # FastAPI app, startup diagnostics, health probes
│   ├── tests/test_api_e2e.py          # Pytest E2E & WebSocket test suite
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/                # HospitalKiosk, DeafMuteHub, BlindAssistant,
│   │   │                              # MotorHandsFree, SosGrid, AmbientScribe,
│   │   │                              # RehabDigitalTwin, CivicLegalDesk,
│   │   │                              # TacticalMeshTriage, HospitalImpactRoi, modals
│   │   ├── services/                  # api.js, audioPlayer.js, offlineQueue.js
│   │   ├── App.jsx
│   │   └── index.css
│   ├── tests/frontend.test.mjs
│   ├── package.json
│   └── vite.config.js
├── nginx/nginx.conf
├── Dockerfile.backend
├── Dockerfile.frontend
├── docker-compose.yml
├── graphify-out/                      # Graphify AST knowledge graph, HTML map, and report
├── .env.example
└── DEMO_DEPLOYMENT.md
```

---

## Running Locally

### 1. Environment Setup
Copy `.env.example` to `.env` and add the API keys you want enabled (the app also runs in standalone offline fallback mode if cloud keys are left empty):

```bash
cp .env.example .env
```

Key variables:
- `GEMINI_API_KEY` / `GEMINI_MODEL` (`gemini-2.5-flash`)
- `PRUNE_API_KEY` / `PRUNE_BASE_URL` (`https://api.withprune.com/v1`)
- `GNANI_API_KEY` / `GNANI_BASE_URL` (`https://api.vachana.ai`)
- `ADAPTION_API_KEY` / `ADAPTION_BASE_URL` (`https://api.prod.adaptionlabs.ai`)
- `JWT_SECRET`, `ALLOWED_ORIGINS`

### 2. Start Backend
```bash
cd backend
pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
*(On Windows you can also run `.\start_backend.bat`.)*

If `gesture_model.pkl` was trained on a different `scikit-learn` version, startup diagnostics automatically retrain it on boot.

### 3. Start Frontend
```bash
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```
*(On Windows you can also run `.\start_frontend.bat`.)*

Vite proxies `/api` and WebSocket `/api/gesture/ws/stream` requests to `http://127.0.0.1:8000`.

---

## Running Tests & Checks

```bash
# Backend E2E + WebSocket tests (uses isolated temp SQLite storage)
cd backend
python -m pytest -v

# Frontend lint, unit tests, and production build
cd frontend
npx oxlint -D suspicious -D correctness --deny-warnings
npm test
npm run build
```

---

## Notes on Deployment & Scope

- **Render / Docker Concurrency:** Keep Gunicorn at `-w 1` (`gunicorn -k uvicorn.workers.UvicornWorker -w 1 -b 0.0.0.0:$PORT app.main:app`) while using SQLite WAL so concurrent writes and in-memory state stay consistent. For static hosting on Render, set `VITE_API_BASE_URL=https://<backend-host>/api` before building.
- **What Is Simulated vs Live:** Core ML gesture prediction, SQLite persistence, Prune/Gemini routing, Gnani speech synthesis/STT, Adaption dataset calls, cough FFT/HNR DSP, and HL7 FHIR bundle generation run live. External ABDM government sandbox handshakes and disaster mesh node coordinates are simulated locally for standalone clinical demos.
