import asyncio
import pytest
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.ml.train_model import ISL_PROTOTYPES, _build_prototype
from app.ml.vocabulary import GLOSS_LIST


@pytest.fixture
def anyio_backend():
    return "asyncio"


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
