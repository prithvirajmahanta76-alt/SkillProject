# Graph Report - SkillProject  (2026-12-13)

## Corpus Check
- 65 files · ~84,869 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: (none) 2, .bat 2, .example 1)

## Summary
- 649 nodes · 1456 edges · 21 communities (16 shown, 5 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 6 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ddf69999`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- App.jsx
- consultation.py
- test_api_e2e.py
- civic.py
- gesture.py
- backend
- speech.py
- translate.py
- emergency.py
- package.json
- main.py
- SignBridge Universal
- compilerOptions
- SignBridge AI — Deployment & HackOdisha 6.0 Live Demo Guide
- .oxlintrc.json
- frontend.test.mjs
- ErrorBoundary
- React + Vite

## God Nodes (most connected - your core abstractions)
1. `get_db_connection()` - 41 edges
2. `react` - 25 edges
3. `_run()` - 24 edges
4. `_req()` - 23 edges
5. `lucide-react` - 23 edges
6. `App()` - 22 edges
7. `has_llm_credentials()` - 16 edges
8. `transcribe_and_audit()` - 15 edges
9. `check_drug_allergy_conflicts()` - 14 edges
10. `generate_clinical_json()` - 14 edges

## Surprising Connections (you probably didn't know these)
- `login_role()` --calls--> `create_access_token()`  [EXTRACTED]
  backend/app/api/endpoints/auth.py → backend/app/core/security.py
- `_build_category_notice()` --calls--> `generate_clinical_json()`  [EXTRACTED]
  backend/app/api/endpoints/civic.py → backend/app/core/gemini_client.py
- `generate_notice()` --calls--> `get_db_connection()`  [EXTRACTED]
  backend/app/api/endpoints/civic.py → backend/app/api/endpoints/consultation.py
- `get_grievances()` --calls--> `get_db_connection()`  [EXTRACTED]
  backend/app/api/endpoints/civic.py → backend/app/api/endpoints/consultation.py
- `evaluate_start_triage()` --calls--> `get_db_connection()`  [EXTRACTED]
  backend/app/api/endpoints/disaster.py → backend/app/api/endpoints/consultation.py

## Import Cycles
- None detected.

## Communities (21 total, 5 thin omitted)

### Community 0 - "App.jsx"
Cohesion: 0.05
Nodes (60): AmbientScribe, App(), BlindAssistant, CivicLegalDesk, DeafMuteHub, HospitalImpactRoi, LANGUAGES, MotorHandsFree (+52 more)

### Community 1 - "consultation.py"
Cohesion: 0.07
Nodes (48): abdm_consent_request(), abdm_link_hip_record(), abdm_verify_abha(), ABDMConsentHIURequest, ABDMConsentHIUResponse, ABDMHIPLinkRequest, ABDMHIPLinkResponse, ABHAVerifyRequest (+40 more)

### Community 2 - "test_api_e2e.py"
Cohesion: 0.13
Nodes (29): get_prune_telemetry(), _build_prototype(), anyio_backend(), isolated_test_storage(), _req(), _run(), test_abdm_strict_lookup_and_real_sqlite_analytics(), test_active_alerts_scribe_auto_drugs_and_fhir_encounter() (+21 more)

### Community 3 - "civic.py"
Cohesion: 0.06
Nodes (39): analyze_grievance(), _build_category_notice(), generate_notice(), get_grievances(), GrievanceAnalyzeRequest, GrievanceAnalyzeResponse, NoticeGenerateRequest, NoticeGenerateResponse (+31 more)

### Community 4 - "gesture.py"
Cohesion: 0.10
Nodes (18): calibrate_sign(), CalibrationRequest, _classify_feature_vector(), gesture_stream_websocket(), GestureAlternative, GesturePredictRequest, GesturePredictResponse, get_model() (+10 more)

### Community 5 - "backend"
Cohesion: 0.05
Nodes (43): build, condition, container_name, deploy, environment, healthcheck, networks, restart (+35 more)

### Community 6 - "speech.py"
Cohesion: 0.08
Nodes (28): AcousticMetrics, analyze_cough_biomarkers(), _compute_wav_dsp(), CoughAnalysisRequest, CoughAnalysisResponse, _decode_audio_b64(), _get_graphify_summary(), get_sign_dictionary() (+20 more)

### Community 7 - "translate.py"
Cohesion: 0.05
Nodes (53): resolve_patient_profile(), AdaptionInventRequest, _check_allergy_contraindications(), ClinicalOntologyItem, ClinicalSafetyAlert, FHIREncounterRequest, generate_fhir_encounter(), get_adaption_clinical_datasets() (+45 more)

### Community 8 - "emergency.py"
Cohesion: 0.26
Nodes (13): ClinicalTriageRequest, ClinicalTriageResponse, EmergencyPhrase, EmergencyPhrasesResponse, _ensure_emergency_table(), evaluate_clinical_triage(), get_active_alerts(), get_emergency_phrases() (+5 more)

### Community 9 - "package.json"
Cohesion: 0.07
Nodes (34): dependencies, axios@^1.21.0, lucide-react@^1.70.0, @mediapipe/camera_utils@^0.3.1675466862, @mediapipe/face_mesh@^0.4.1633559619, @mediapipe/hands@^0.4.1675469240, react@^19.3.1, react-dom@^19.3.1 (+26 more)

### Community 10 - "main.py"
Cohesion: 0.06
Nodes (17): _expected_pin_for_role(), get_auth_config(), get_current_actor(), login_role(), LoginRequest, LoginResponse, init_db(), _load_env_files() (+9 more)

### Community 12 - "SignBridge Universal"
Cohesion: 0.12
Nodes (15): 1. Environment Setup, 1. Two-Way Hospital Kiosk & Deaf/Mute Hub, 2. Blind & Low-Vision Assistant (`/api/vision`), 2. Start Backend, 3. Motor-Impaired Hands-Free Control (`/api/face-control`), 3. Start Frontend, 4. Emergency SOS, Triage & Clinical Workflows, AI, Voice & Dataset Integrations (+7 more)

### Community 15 - "compilerOptions"
Cohesion: 0.20
Nodes (9): compilerOptions, allowImportingTsExtensions, checkJs, jsx, module, moduleResolution, target, exclude (+1 more)

### Community 16 - "SignBridge AI — Deployment & HackOdisha 6.0 Live Demo Guide"
Cohesion: 0.33
Nodes (5): 1. Environment Configuration (`.env`), 2. HTTPS & External Device Access (`getUserMedia`), 3. Browser Regional Voice Verification (`hi-IN` / `or-IN`), 4. Two-Minute HackOdisha 6.0 Live Demo Script, SignBridge AI — Deployment & HackOdisha 6.0 Live Demo Guide

### Community 17 - ".oxlintrc.json"
Cohesion: 0.33
Nodes (5): plugins, rules, react/only-export-components, react/rules-of-hooks, $schema

### Community 21 - "React + Vite"
Cohesion: 0.50
Nodes (3): Expanding the Oxlint configuration, React Compiler, React + Vite

## Knowledge Gaps
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `get_db_connection()` connect `consultation.py` to `emergency.py`, `main.py`, `civic.py`?**
  _High betweenness centrality (0.035) - this node is a cross-community bridge._
- **Should `App.jsx` be split into smaller, more focused modules?**
  _Cohesion score 0.052360338074623786 - nodes in this community are weakly interconnected._
- **Why does `check_drug_allergy_conflicts()` connect `translate.py` to `consultation.py`, `test_api_e2e.py`, `civic.py`, `speech.py`?**
  _High betweenness centrality (0.023) - this node is a cross-community bridge._
- **Should `consultation.py` be split into smaller, more focused modules?**
  _Cohesion score 0.07199297629499561 - nodes in this community are weakly interconnected._
- **Why does `has_llm_credentials()` connect `translate.py` to `test_api_e2e.py`, `main.py`, `civic.py`, `speech.py`?**
  _High betweenness centrality (0.018) - this node is a cross-community bridge._
- **Should `test_api_e2e.py` be split into smaller, more focused modules?**
  _Cohesion score 0.12912912912912913 - nodes in this community are weakly interconnected._
- **Should `civic.py` be split into smaller, more focused modules?**
  _Cohesion score 0.056338028169014086 - nodes in this community are weakly interconnected._