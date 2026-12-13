import asyncio
import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.ml.train_model import ISL_PROTOTYPES, _build_prototype
from app.ml.vocabulary import GLOSS_LIST


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture(autouse=True, scope="session")
def isolated_test_storage(tmp_path_factory):
    """Isolates SQLite DB and gesture calibration so tests bootstrap cleanly without mutating live files."""
    import app.api.endpoints.consultation as consultation_ep
    import app.api.endpoints.gesture as gesture_ep

    tmp_dir = tmp_path_factory.mktemp("signbridge_test_env")
    orig_db_path = consultation_ep.DB_PATH
    orig_wal_flag = consultation_ep._WAL_CONFIGURED
    orig_cal_path = gesture_ep._CALIBRATION_PATH

    consultation_ep.DB_PATH = str(tmp_dir / "test_signbridge.db")
    consultation_ep._WAL_CONFIGURED = False
    gesture_ep._CALIBRATION_PATH = str(tmp_dir / "test_calibration.json")
    gesture_ep._USER_CALIBRATION.clear()

    consultation_ep.init_db()
    yield

    consultation_ep.DB_PATH = orig_db_path
    consultation_ep._WAL_CONFIGURED = orig_wal_flag
    gesture_ep._CALIBRATION_PATH = orig_cal_path
    gesture_ep._USER_CALIBRATION.clear()


def _run(coro):
    return asyncio.run(coro)


async def _req(method: str, path: str, **kwargs):
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        return await client.request(method, path, **kwargs)


def test_health_and_readiness():
    r_health = _run(_req("GET", "/health"))
    assert r_health.status_code == 200
    assert r_health.json()["status"] == "healthy"
    assert r_health.headers.get("x-frame-options") == "SAMEORIGIN"
    assert r_health.headers.get("x-content-type-options") == "nosniff"
    assert r_health.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    assert "camera=(self)" in r_health.headers.get("permissions-policy", "")
    assert "frame-ancestors 'self'" in r_health.headers.get("content-security-policy", "")

    r_ready = _run(_req("GET", "/ready"))
    assert r_ready.status_code == 200
    assert r_ready.json()["database"] == "connected"


def test_isl_25_vocabulary_and_separable_predictions():
    r_vocab = _run(_req("GET", "/api/gesture/vocabulary"))
    assert r_vocab.status_code == 200
    assert r_vocab.json()["total_signs"] == 25

    # Verify previously colliding signs now predict distinctly
    for sign in ["PAIN", "YES", "INJECTION", "HELP", "BLOOD", "HOSPITAL", "FAMILY"]:
        assert sign in GLOSS_LIST
        coords = _build_prototype(ISL_PROTOTYPES[sign]).tolist()
        resp = _run(_req("POST", "/api/gesture/predict", json={"raw_coordinates": coords}))
        assert resp.status_code == 200
        body = resp.json()
        assert body["sign"] == sign, f"Expected {sign}, got {body['sign']}"
        assert body["is_confident"] is True


def test_translate_odia_and_allergy_guard():
    resp = _run(
        _req(
            "POST",
            "/api/translate/synthesize",
            json={
                "tokens": ["I", "PAIN", "STOMACH"],
                "target_language": "or",
                "patient_id": "PAT-9842",
                "doctor_prescribed_drug": "Amoxicillin 500mg",
            },
        )
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["clinical_safety_alert"]["has_allergy_conflict"] is True
    assert data["clinical_safety_alert"]["allergen_detected"] == "Amoxicillin"
    assert len(data["translated_text"]) > 0


def test_ambient_scribe_dynamic_firewall():
    resp = _run(
        _req(
            "POST",
            "/api/scribe/transcribe-audit",
            json={
                "raw_transcript": "Doctor: Patient reports high fever and persistent cough. Prescribe Dolo 650 twice daily.",
                "prescribed_drugs": ["Paracetamol 650mg", "Ibuprofen 400mg"],
            },
        )
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "Fever" in data["soap_assessment"]
    verified = [d["drug"] for d in data["verified_drugs"]]
    flagged = [d["drug"] for d in data["flagged_drugs"]]
    assert "Paracetamol 650mg" in verified
    assert "Ibuprofen 400mg" in flagged
    assert data["hallucination_detected"] is True


def test_rehab_3d_pose_biomechanics():
    # Construct 33 landmarks where indices 24 (hip), 12 (shoulder), 14 (elbow) form an exact 90-degree angle
    landmarks = [{"x": 0.5, "y": 0.5, "z": 0.0} for _ in range(33)]
    landmarks[24] = {"x": 0.5, "y": 0.8, "z": 0.0}  # hip below shoulder
    landmarks[12] = {"x": 0.5, "y": 0.4, "z": 0.0}  # shoulder vertex
    landmarks[14] = {"x": 0.9, "y": 0.4, "z": 0.0}  # elbow extended horizontally

    resp = _run(
        _req(
            "POST",
            "/api/rehab/evaluate-pose",
            json={
                "exercise_id": "SHOULDER_ABDUCTION_RIGHT",
                "landmarks": landmarks,
                "target_angle": 90.0,
                "current_reps": 2,
            },
        )
    )
    assert resp.status_code == 200
    data = resp.json()
    assert 88.0 <= data["measured_angle"] <= 92.0
    assert data["is_target_achieved"] is True
    assert data["new_reps"] == 3


def test_civic_and_disaster_endpoints():
    r_civic = _run(
        _req(
            "POST",
            "/api/civic/analyze-grievance",
            json={"raw_speech_text": "Hospital denied cashless PM-JAY card and demanded deposit."},
        )
    )
    assert r_civic.status_code == 200
    assert r_civic.json()["grievance_category"] == "AYUSHMAN_DENIAL"

    r_red = _run(
        _req(
            "POST",
            "/api/disaster/evaluate-triage",
            json={
                "casualty_tag": "Casualty-Test",
                "can_walk": False,
                "spontaneous_breathing": True,
                "respiratory_rate": 36,
                "radial_pulse_present": True,
                "follows_simple_commands": True,
            },
        )
    )
    assert r_red.status_code == 200
    assert r_red.json()["triage_color"] == "RED_IMMEDIATE"

    r_green = _run(
        _req(
            "POST",
            "/api/disaster/evaluate-triage",
            json={"casualty_tag": "Walking-Test", "can_walk": True},
        )
    )
    assert r_green.status_code == 200
    assert r_green.json()["triage_color"] == "GREEN_MINOR"


def test_seeded_consultation_and_speech_tts_flag():
    r_slip = _run(_req("GET", "/api/consultation/slip/OPD-CIVIL-1794156577"))
    assert r_slip.status_code == 200
    assert r_slip.json()["consultation_id"] == "OPD-CIVIL-1794156577"
    assert r_slip.json()["abha_id"] == "91-4829-1039-4820"

    r_tts = _run(
        _req(
            "POST",
            "/api/speech/tts",
            json={"text": "ନମସ୍କାର", "language": "or-IN"},
        )
    )
    assert r_tts.status_code == 200
    assert "is_live_audio" in r_tts.json()


def test_dynamic_patient_registration_and_allergy_propagation():
    r_create = _run(
        _req(
            "POST",
            "/api/consultation/patients",
            json={
                "name": "Meera Nair",
                "age": 41,
                "blood_group": "A+",
                "disability_type": "Blind / Low-Vision",
                "allergies": ["Ibuprofen"],
                "chronic_conditions": ["Hypertension"],
            },
        )
    )
    assert r_create.status_code == 201
    created = r_create.json()
    new_pid = created["id"]
    assert created["name"] == "Meera Nair"
    assert "Ibuprofen" in created["allergies"]

    # Confirm patient appears in live SQLite directory
    r_list = _run(_req("GET", "/api/consultation/patients"))
    assert r_list.status_code == 200
    assert any(p["id"] == new_pid for p in r_list.json())

    # Confirm newly registered patient's Ibuprofen allergy blocks Ibuprofen in /translate/synthesize
    r_synth = _run(
        _req(
            "POST",
            "/api/translate/synthesize",
            json={
                "tokens": ["I", "HEADACHE"],
                "target_language": "en",
                "patient_id": new_pid,
                "doctor_prescribed_drug": "Ibuprofen 400mg",
            },
        )
    )
    assert r_synth.status_code == 200
    alert = r_synth.json()["clinical_safety_alert"]
    assert alert is not None
    assert alert["has_allergy_conflict"] is True
    assert alert["allergen_detected"] == "Ibuprofen"


def test_create_consultation_persists_dynamic_opd_slip():
    r_pat = _run(
        _req(
            "POST",
            "/api/consultation/patients",
            json={
                "name": "Aarav Panda",
                "age": 34,
                "blood_group": "B+",
                "disability_type": "Deaf & Hard of Hearing",
                "allergies": ["Penicillin"],
                "chronic_conditions": [],
            },
        )
    )
    assert r_pat.status_code == 201
    pid = r_pat.json()["id"]

    r_consult = _run(
        _req(
            "POST",
            "/api/consultation/create",
            json={
                "patient_id": pid,
                "chief_complaint": "High fever for 3 days",
                "regional_complaint": "३ दिन से तेज बुखार है।",
                "isl_gloss_tokens": ["I", "FEVER"],
                "icd10_code": "R50.9",
            },
        )
    )
    assert r_consult.status_code == 201
    slip = r_consult.json()
    assert slip["patient_name"] == "Aarav Panda"
    assert slip["diagnosed_icd10"] == "R50.9 (Fever, Unspecified)"
    assert "Penicillin" in slip["allergy_clearance_status"]
    assert len(slip["prescriptions"]) >= 1

    r_fetch = _run(_req("GET", f"/api/consultation/slip/{slip['consultation_id']}"))
    assert r_fetch.status_code == 200
    assert r_fetch.json()["patient_name"] == "Aarav Panda"


def test_speech_tokenize_signs_includes_21_hand_landmarks():
    r = _run(
        _req(
            "POST",
            "/api/speech/tokenize-signs",
            json={"text": "Take medicine after food", "language": "en"},
        )
    )
    assert r.status_code == 200
    data = r.json()
    assert len(data["clips"]) >= 1
    for clip in data["clips"]:
        assert "hand_landmarks" in clip
        assert len(clip["hand_landmarks"]) == 21
        for pt in clip["hand_landmarks"]:
            assert len(pt) == 3


def test_live_webcam_calibration_and_reset():
    # Generate a distinct 21-point synthetic hand landmark pose
    sample = [
        {
            "x": round(0.4 + 0.015 * i, 4),
            "y": round(0.8 - 0.025 * (i % 5) - 0.004 * i, 4),
            "z": round(-0.02 * (i % 4), 4),
        }
        for i in range(21)
    ]
    try:
        r_cal = _run(
            _req(
                "POST",
                "/api/gesture/calibrate",
                json={"sign": "FEVER", "samples": [sample, sample]},
            )
        )
        assert r_cal.status_code == 200
        cal_data = r_cal.json()
        assert cal_data["status"] == "calibrated"
        assert "FEVER" in cal_data["calibrated_signs"]

        r_pred = _run(
            _req(
                "POST",
                "/api/gesture/predict",
                json={"landmarks": sample, "handedness": "Right"},
            )
        )
        assert r_pred.status_code == 200
        pred = r_pred.json()
        assert pred["sign"] == "FEVER"
        assert pred["confidence"] >= 0.90
    finally:
        r_del = _run(_req("DELETE", "/api/gesture/calibrate"))
        assert r_del.status_code == 200
        assert r_del.json()["calibrated_signs"] == []


def test_gesture_websocket_stream_63_floats():
    from starlette.testclient import TestClient

    coords = _build_prototype(ISL_PROTOTYPES["DOCTOR"]).tolist()
    with TestClient(app) as client:
        with client.websocket_connect("/api/gesture/ws/stream") as ws:
            ws.send_json({"raw_coordinates": coords, "handedness": "Right"})
            resp = ws.receive_json()
            assert resp["event"] == "landmark_frame_processed"
            assert resp["predicted_sign"] == "DOCTOR"
            assert resp["predicted_gloss"] == "DOCTOR"
            assert resp["confidence"] >= 0.70


def test_temporal_sequence_and_ambiguous_gating():
    help_coords = _build_prototype(ISL_PROTOTYPES["HELP"]).tolist()
    r_stable = _run(
        _req(
            "POST",
            "/api/gesture/predict-sequence",
            json={"frames": [{"raw_coordinates": help_coords}, {"raw_coordinates": help_coords}, {"raw_coordinates": help_coords}]},
        )
    )
    assert r_stable.status_code == 200
    d_stable = r_stable.json()
    assert d_stable["status"] == "RECOGNIZED"
    assert d_stable["sign"] == "HELP"
    assert d_stable["temporal_stability"] >= 0.9

    # Alternating opposite frames should trigger ambiguous transition gating
    family_coords = _build_prototype(ISL_PROTOTYPES["FAMILY"]).tolist()
    r_jitter = _run(
        _req(
            "POST",
            "/api/gesture/predict-sequence",
            json={"frames": [{"raw_coordinates": help_coords}, {"raw_coordinates": family_coords}, {"raw_coordinates": help_coords}]},
        )
    )
    assert r_jitter.status_code == 200
    d_jitter = r_jitter.json()
    assert d_jitter["is_ambiguous"] is True
    assert d_jitter["status"] == "UNCLEAR_REPEAT"


def test_rbac_auth_audit_logs_and_permissions():
    # Invalid clinician PIN rejected
    r_bad = _run(_req("POST", "/api/auth/login", json={"role": "clinician", "pin": "0000"}))
    assert r_bad.status_code == 401

    # Kiosk login succeeds but cannot view audit logs (403)
    r_kiosk = _run(_req("POST", "/api/auth/login", json={"role": "kiosk"}))
    assert r_kiosk.status_code == 200
    kiosk_token = r_kiosk.json()["access_token"]
    r_forbidden = _run(
        _req("GET", "/api/consultation/audit-logs", headers={"Authorization": f"Bearer {kiosk_token}"})
    )
    assert r_forbidden.status_code == 403

    # Clinician login succeeds and accesses audit trail
    r_clin = _run(_req("POST", "/api/auth/login", json={"role": "clinician", "actor_name": "Dr. K. Sen", "pin": "4421"}))
    assert r_clin.status_code == 200
    clin_token = r_clin.json()["access_token"]

    r_me = _run(_req("GET", "/api/auth/me", headers={"Authorization": f"Bearer {clin_token}"}))
    assert r_me.status_code == 200
    assert r_me.json()["role"] == "clinician"

    r_aud = _run(_req("GET", "/api/consultation/audit-logs", headers={"Authorization": f"Bearer {clin_token}"}))
    assert r_aud.status_code == 200
    assert "entries" in r_aud.json()


def test_class_based_allergy_cross_reactivity_and_clinician_signoff():
    # PAT-9842 has Penicillin allergy: same-class Piperacillin & cross-reactive Ceftriaxone must flag
    r_same = _run(
        _req(
            "POST",
            "/api/translate/synthesize",
            json={"tokens": ["I", "FEVER"], "target_language": "en", "patient_id": "PAT-9842", "doctor_prescribed_drug": "Piperacillin Tazobactam"},
        )
    )
    assert r_same.status_code == 200
    assert r_same.json()["clinical_safety_alert"]["has_allergy_conflict"] is True
    assert r_same.json()["clinical_safety_alert"]["severity"] == "CRITICAL"

    r_cross = _run(
        _req(
            "POST",
            "/api/translate/synthesize",
            json={"tokens": ["I", "FEVER"], "target_language": "en", "patient_id": "PAT-9842", "doctor_prescribed_drug": "Ceftriaxone 1g"},
        )
    )
    assert r_cross.status_code == 200
    assert r_cross.json()["clinical_safety_alert"]["has_allergy_conflict"] is True
    assert r_cross.json()["clinical_safety_alert"]["severity"] == "HIGH"

    # Kiosk encounter creates PENDING_SIGN_OFF, Clinician token locks it as VERIFIED_SIGNED
    r_consult = _run(
        _req(
            "POST",
            "/api/consultation/create",
            json={"patient_id": "PAT-9842", "chief_complaint": "Mild throat irritation", "icd10_code": "R50.9"},
        )
    )
    assert r_consult.status_code == 201
    cid = r_consult.json()["consultation_id"]
    assert r_consult.json()["verification_status"] == "PENDING_SIGN_OFF"

    r_clin = _run(_req("POST", "/api/auth/login", json={"role": "clinician", "actor_name": "Dr. S. Biswas", "pin": "4421"}))
    clin_token = r_clin.json()["access_token"]

    r_sign = _run(
        _req("POST", f"/api/consultation/{cid}/sign-off", headers={"Authorization": f"Bearer {clin_token}"})
    )
    assert r_sign.status_code == 200
    signed_data = r_sign.json()
    assert signed_data["verification_status"] == "VERIFIED_SIGNED"
    assert signed_data["signed_by_clinician"] == "Dr. S. Biswas"
    assert signed_data["clinician_signature_hash"]


def test_hl7_fhir_r4_complete_bundle_export():
    r_fhir = _run(_req("GET", "/api/consultation/fhir/OPD-CIVIL-1794156577"))
    assert r_fhir.status_code == 200
    bundle = r_fhir.json()
    assert bundle["resourceType"] == "Bundle"
    resource_types = {entry["resource"]["resourceType"] for entry in bundle["entry"]}
    assert {"Patient", "Encounter", "Condition", "AllergyIntolerance", "MedicationRequest"}.issubset(resource_types)


def test_tts_engine_odia_transliteration_and_chunking_unit():
    from app.core.tts_engine import odia_to_phonetic_devanagari, _chunk_text
    from app.core.clinical_safety import check_drug_allergy_conflicts

    deva = odia_to_phonetic_devanagari("ନମସ୍କାର")
    assert all("\u0900" <= ch <= "\u097F" for ch in deva)
    chunks = _chunk_text("Word " * 80, max_len=60)
    assert len(chunks) > 1
    assert all(len(c) <= 60 for c in chunks)

    # Sulfa & NSAID cross-reactivity unit tests
    sulfa_hit = check_drug_allergy_conflicts(["Sulfa"], "Sulfamethoxazole Trimethoprim")
    assert sulfa_hit is not None and sulfa_hit["severity"] == "CRITICAL"
    nsaid_hit = check_drug_allergy_conflicts(["Ibuprofen"], "Diclofenac 50mg")
    assert nsaid_hit is not None and nsaid_hit["severity"] == "CRITICAL"


def test_cough_analyze_real_wav_dsp():
    import base64
    import io
    import math
    import struct
    import wave

    # Synthesize a real 16-bit PCM sine wave at 2650 Hz (wheeze frequency range)
    sr = 16000
    n_samples = 4000
    frames = struct.pack(
        "<" + "h" * n_samples,
        *[int(12000 * math.sin(2 * math.pi * 2650 * i / sr)) for i in range(n_samples)],
    )
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(frames)
    b64_wav = base64.b64encode(buf.getvalue()).decode("ascii")

    r_wheeze = _run(_req("POST", "/api/speech/analyze-cough", json={"audio_base64": b64_wav, "patient_id": "PAT-9842"}))
    assert r_wheeze.status_code == 200
    d_wheeze = r_wheeze.json()
    assert d_wheeze["analysis_source"] == "live_microphone_dsp"
    assert d_wheeze["acoustic_features"]["spectral_centroid_hz"] > 2200
    assert "WHEEZING_STRIDOR" in d_wheeze["biomarker_detected"]

    r_quiet = _run(
        _req(
            "POST",
            "/api/speech/analyze-cough",
            json={"measured_spectral_centroid_hz": 420.0, "measured_zcr": 0.03, "patient_id": "PAT-9842"},
        )
    )
    assert r_quiet.status_code == 200
    assert r_quiet.json()["analysis_source"] == "live_microphone_dsp"
    assert "CLEAR_NORMAL_RESPIRATION" in r_quiet.json()["biomarker_detected"]


def test_abdm_strict_lookup_and_real_sqlite_analytics():
    # Bogus ABHA ID must 404 strictly (never fall back to PAT-9842)
    r_bad = _run(_req("POST", "/api/consultation/abdm/v1/verify-abha", json={"abha_id": "99-0000-0000-9999"}))
    assert r_bad.status_code == 404

    r_ok = _run(_req("POST", "/api/consultation/abdm/v1/verify-abha", json={"abha_id": "91-4829-1039-4820"}))
    assert r_ok.status_code == 200
    assert r_ok.json()["patient_id"] == "PAT-9842"

    r_rep = _run(_req("GET", "/api/consultation/analytics/impact-report"))
    assert r_rep.status_code == 200
    rep = r_rep.json()
    assert rep["reporting_period"] == "Live SQLite Hospital Registry Aggregate"
    assert rep["total_patient_encounters"] >= 1


def test_emergency_sos_persists_to_sqlite():
    r_sos = _run(
        _req(
            "POST",
            "/api/emergency/trigger-sos",
            json={"emergency_type": "DOCTOR_NEEDED", "patient_id": "PAT-9842", "location_tag": "Ward 2 Bed 5"},
        )
    )
    assert r_sos.status_code == 200
    sos_id = r_sos.json()["sos_id"]
    assert r_sos.json()["dispatch_notifications"]["nursing_station"] == "PERSISTED_TO_SQLITE"

    r_list = _run(_req("GET", "/api/emergency/alerts"))
    assert r_list.status_code == 200
    assert any(a["sos_id"] == sos_id for a in r_list.json()["alerts"])


def test_gemini_client_json_parser_and_pruned_model():
    from app.core.gemini_client import extract_json_payload
    from app.api.endpoints.gesture import get_model

    parsed = extract_json_payload('```json\n{"natural_sentence": "Patient reports fever.", "urgency_level": "medium"}\n```')
    assert parsed == {"natural_sentence": "Patient reports fever.", "urgency_level": "medium"}
    assert extract_json_payload("not valid json") is None

    m = get_model()
    assert m is not None
    assert len(m["classes"]) == 25
    assert m["model"].ccp_alpha > 0


def test_vision_signboard_localized_presets():
    r_pharm = _run(
        _req(
            "POST",
            "/api/vision/scan-signboard",
            json={"image_base64": "signboard_preset_PHARMACY", "preferred_language": "hi"},
        )
    )
    assert r_pharm.status_code == 200
    d_pharm = r_pharm.json()
    assert "PHARMACY" in d_pharm["detected_text"]
    assert d_pharm["emergency_facility"] is False
    assert "फार्मेसी" in d_pharm["spoken_summary"]

    r_rest = _run(
        _req(
            "POST",
            "/api/vision/scan-signboard",
            json={"image_base64": "signboard_preset_RESTROOM", "preferred_language": "or"},
        )
    )
    assert r_rest.status_code == 200
    assert "RESTROOM" in r_rest.json()["detected_text"]
    assert r_rest.json()["emergency_facility"] is False


def test_patient_contact_fields_auth_config_and_face_calibration():
    r_cfg = _run(_req("GET", "/api/auth/config"))
    assert r_cfg.status_code == 200
    assert "show_demo_pins" in r_cfg.json()

    r_pat = _run(
        _req(
            "POST",
            "/api/consultation/patients",
            json={
                "name": "Kiran Mohanty",
                "age": 29,
                "blood_group": "O+",
                "phone": "+91 99370-12345",
                "emergency_contact": "Smt. Mohanty (+91 99370-54321)",
            },
        )
    )
    assert r_pat.status_code == 201
    pat = r_pat.json()
    assert pat["phone"] == "+91 99370-12345"
    assert pat["emergency_contact"] == "Smt. Mohanty (+91 99370-54321)"

    r_fcal = _run(
        _req(
            "POST",
            "/api/face-control/calibrate",
            json={"baseline_ear": 0.30, "baseline_pitch": 12.0, "baseline_yaw": 0.0, "patient_id": pat["id"]},
        )
    )
    assert r_fcal.status_code == 200
    from app.api.endpoints.face_control import _CALIBRATED_BASELINES
    _CALIBRATED_BASELINES.clear()  # Force read from SQLite user_calibrations table
    r_fdet = _run(
        _req(
            "POST",
            "/api/face-control/detect-gesture",
            json={"ear": 0.30, "pitch": 13.0, "yaw": 0.0, "patient_id": pat["id"]},
        )
    )
    assert r_fdet.status_code == 200
    assert r_fdet.json()["action"] == "IDLE"


def test_active_alerts_scribe_auto_drugs_and_fhir_encounter():
    r_active = _run(_req("GET", "/api/emergency/active-alerts"))
    assert r_active.status_code == 200
    assert "total_active_alerts" in r_active.json()

    # Empty prescribed_drugs triggers transcript auto-detection (previously raised NameError: text_low)
    r_scribe = _run(
        _req(
            "POST",
            "/api/scribe/transcribe-audit",
            json={"raw_transcript": "Doctor: Give Dolo 650 twice daily for fever.", "prescribed_drugs": []},
        )
    )
    assert r_scribe.status_code == 200
    assert any("Paracetamol" in d["drug"] for d in r_scribe.json()["verified_drugs"])

    # Legacy /fhir-encounter resolves patient via shared resolve_patient_profile
    r_fhir = _run(
        _req(
            "POST",
            "/api/translate/fhir-encounter",
            json={"patient_id": "PAT-9842", "chief_complaint": "Stomach pain", "clinical_signs": ["PAIN", "STOMACH"]},
        )
    )
    assert r_fhir.status_code == 200
    assert r_fhir.json()["resourceType"] == "Bundle"

    # Canonical ISL 25-sign tokens map to ESI-1 (RED), ESI-2 (ORANGE), ESI-3 (YELLOW)
    assert _run(_req("POST", "/api/emergency/triage-evaluate", json={"isl_tokens": ["I", "BREATHE"]})).json()["triage_color"] == "RED"
    assert _run(_req("POST", "/api/emergency/triage-evaluate", json={"isl_tokens": ["CHEST", "PAIN"]})).json()["triage_color"] == "ORANGE"
    assert _run(_req("POST", "/api/emergency/triage-evaluate", json={"isl_tokens": ["I", "PAIN", "STOMACH"]})).json()["triage_color"] == "YELLOW"


def test_prune_gateway_and_gnani_vachana_providers():
    from app.core.gemini_client import _extract_prune_text, get_prune_telemetry, has_llm_credentials

    assert _extract_prune_text({"choices": [{"message": {"content": '{"ok": true}'}}]}) == '{"ok": true}'
    assert (
        _extract_prune_text({"candidates": [{"content": {"parts": [{"text": '{"ok": true}'}]}}]})
        == '{"ok": true}'
    )
    assert isinstance(has_llm_credentials(), bool)
    assert "gateway_configured" in get_prune_telemetry()

    r_prov = _run(_req("GET", "/api/speech/providers"))
    assert r_prov.status_code == 200
    prov = r_prov.json()
    assert prov["gnani_vachana"]["tts_model"] == "timbre-v3.0"
    assert prov["gnani_vachana"]["stt_model"] == "prisma-v3.0"
    assert "or-IN" in prov["gnani_vachana"]["supported_locales"]
    assert "adaption_labs" in prov
    assert prov["adaption_labs"]["domains"] == ["medical", "language"]
    assert "featherless_ai" in prov
    assert prov["featherless_ai"]["model"] == "Qwen/Qwen2.5-7B-Instruct"
    assert "graphify" in prov
    assert prov["graphify"]["graph_path"] == "graphify-out/graph.json"
    if prov["graphify"]["available"]:
        assert prov["graphify"]["nodes"] > 100
        assert prov["graphify"]["edges"] > 100

    r_dom = _run(_req("GET", "/api/translate/adaption/domains"))
    assert r_dom.status_code == 200
    assert any(d["code"] == "medical" for d in r_dom.json()["clinical_domains"])

    r_inv = _run(
        _req(
            "POST",
            "/api/translate/adaption/invent-dataset",
            json={"rows": 20, "estimate": True, "name": "SignBridge_Test_Eval"},
        )
    )
    assert r_inv.status_code == 200
    inv = r_inv.json()
    assert inv["rows"] == 20
    assert inv["estimate"] is True
    assert "medical" in inv["domains"]

    r_root = _run(_req("GET", "/"))
    assert r_root.status_code == 200
    assert "voice_ai_provider" in r_root.json()
    assert "dataset_adaptation_provider" in r_root.json()
    assert "prune_telemetry" in r_root.json()
