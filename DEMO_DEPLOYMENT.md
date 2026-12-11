# SignBridge AI — Deployment & HackOdisha 6.0 Live Demo Guide

## 1. Environment Configuration (`.env`)

Create or update `backend/.env` before starting the server:

```env
GEMINI_API_KEY=your_actual_gemini_api_key
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

> **Note:** When `GEMINI_API_KEY` is omitted or offline, live Gemini Vision prescription OCR is disabled and speech synthesis gracefully falls back to client-side `window.speechSynthesis` when neural TTS is unreachable. Setting a valid `GEMINI_API_KEY` enables cloud Vision OCR on uploaded prescription images.

---

## 2. HTTPS & External Device Access (`getUserMedia`)

Browsers block webcam access (`navigator.mediaDevices.getUserMedia`) on non-localhost insecure HTTP origins.

- **Local Demo (Single Laptop):** `http://127.0.0.1:5173` or `http://localhost:5173` are treated as secure contexts by Chromium/Edge/Firefox—webcam tracking works immediately without TLS certificates.
- **External LAN / Judges' Phones / Cloud VM:** Terminate TLS in front of Vite + FastAPI (Nginx HTTPS reverse proxy or Docker gateway) OR expose via a quick TLS tunnel during live stage judging:
  ```powershell
  cloudflared tunnel --url http://127.0.0.1:5173
  ```
- **WebSocket Routing:** In production/proxy setups, configure `VITE_API_BASE_URL` (HTTP/HTTPS) and forward `/api/gesture/ws/stream` with `Upgrade` and `Connection: upgrade` headers (`wss://` is automatically derived from `https://`).

---

## 3. Browser Regional Voice Verification (`hi-IN` / `or-IN`)

1. Open the Frontend (`http://127.0.0.1:5173`).
2. Confirm browser speech synthesis voices for English (`en-IN`), Hindi (`hi-IN`), and Odia (`or-IN`) are installed in Windows Settings (`Time & Language -> Speech`) if demonstrating offline audio fallback without internet access to Microsoft Edge TTS.

---

## 4. Two-Minute HackOdisha 6.0 Live Demo Script

1. **Select Active Patient Profile & Allergy Guardrail (0:00 – 0:25)**
   - Select or register an outpatient (e.g., *Priya Nayak* with Penicillin/Sulfa allergies or *Rahul Sahoo* with Ibuprofen allergy) in **Hospital Kiosk**.
   - Show live SQLite persistence and allergy alert triggers when a conflicting drug is entered.
2. **Live Camera ISL Signing & Calibration (0:25 – 0:55)**
   - Click **Start Camera** -> switch to **WS Stream** (`WS /api/gesture/ws/stream`).
   - Perform **Calibrate Hand** (10-frame cosine-similarity live calibration via `POST /api/gesture/calibrate`) for exact lighting/camera fit during stage setup, then demonstrate real-time sign recognition appending clinical glosses (`HEADACHE`, `FEVER`).
3. **Clinical Translation + Regional Speech + 21-Joint ISL Player (0:55 – 1:25)**
   - Translate tokens into regional clinical phrasing (English / Hindi / Odia) and play audio output.
   - Enter doctor instructions (e.g., *"Take fever medicine after meal"*), trigger **Translate to ISL**, and showcase the **60 FPS 21-joint animated hand-skeleton canvas** (`IslSignAvatarCanvas`) driven by real 21-landmark prototypes.
4. **Save Encounter & Issue Official ABDM OPD Slip (1:25 – 2:00)**
   - Click **Save Consultation & Issue Official OPD Slip**.
   - Inspect the dynamically generated **OPD Slip Modal** showing live SQLite patient demographics, ABHA ID, chief complaint, ICD-10 diagnosis, allergy clearance status, and prescribed medications.
