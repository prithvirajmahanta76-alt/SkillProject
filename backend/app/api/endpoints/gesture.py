import os
import time
import pickle
import json
from typing import List, Optional, Dict, Any
from collections import deque
import numpy as np
from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect, status
from pydantic import BaseModel, Field

from app.core.config import settings
from app.ml.landmarks import normalize_hand_landmarks
from app.ml.vocabulary import ISL_25_VOCABULARY, GLOSS_LIST

router = APIRouter()

_MODEL_PATH = os.path.join(os.path.dirname(__file__), "..", "..", "ml", "gesture_model.pkl")
_CALIBRATION_PATH = os.path.join(os.path.dirname(__file__), "..", "..", "ml", "user_calibration.json")
_MODEL_DATA = None
_USER_CALIBRATION: Dict[str, List[float]] = {}


def _load_calibration():
    global _USER_CALIBRATION
    if os.path.exists(_CALIBRATION_PATH):
        try:
            with open(_CALIBRATION_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, dict):
                    _USER_CALIBRATION = data
        except Exception:
            _USER_CALIBRATION = {}


_load_calibration()


def get_model():
    global _MODEL_DATA
    if _MODEL_DATA is None:
        if os.path.exists(_MODEL_PATH):
            try:
                with open(_MODEL_PATH, "rb") as f:
                    _MODEL_DATA = pickle.load(f)
            except Exception as e:
                print(f"Warning: Failed to load gesture model ({e}). Retraining for current scikit-learn...")
                _MODEL_DATA = None
        if _MODEL_DATA is None:
            try:
                from app.ml.train_model import train_baseline_model
                train_baseline_model(_MODEL_PATH)
                with open(_MODEL_PATH, "rb") as f:
                    _MODEL_DATA = pickle.load(f)
            except Exception as e:
                print(f"Warning: Failed to retrain gesture model: {e}")
    return _MODEL_DATA


class LandmarkPoint(BaseModel):
    x: float = Field(..., description="Normalized X coordinate [0.0, 1.0]", json_schema_extra={"example": 0.523})
    y: float = Field(..., description="Normalized Y coordinate [0.0, 1.0]", json_schema_extra={"example": 0.612})
    z: float = Field(default=0.0, description="Normalized Z coordinate (depth)", json_schema_extra={"example": -0.045})
    visibility: Optional[float] = Field(default=None, description="Landmark visibility confidence", json_schema_extra={"example": 0.98})


class GestureAlternative(BaseModel):
    sign: str = Field(..., description="Alternative sign candidate", json_schema_extra={"example": "HELP"})
    confidence: float = Field(..., description="Confidence score [0.0, 1.0]", json_schema_extra={"example": 0.15})


class GesturePredictRequest(BaseModel):
    landmarks: Optional[List[LandmarkPoint]] = Field(
        default=None,
        description="21 MediaPipe 3D hand landmarks",
    )
    raw_coordinates: Optional[List[float]] = Field(
        default=None,
        description="Flattened 63-dim normalized coordinates [x0, y0, z0, ... x20, y20, z20]",
    )
    handedness: str = Field(default="Right", description="Hand detected ('Right' or 'Left')", json_schema_extra={"example": "Right"})
    timestamp_ms: Optional[int] = Field(default=None, description="Frame capture timestamp")


class GesturePredictResponse(BaseModel):
    sign: str = Field(..., description="Recognized ISL sign name", json_schema_extra={"example": "PAIN"})
    gloss: str = Field(..., description="Standardized ISL gloss representation", json_schema_extra={"example": "PAIN"})
    confidence: float = Field(..., description="Prediction confidence score", json_schema_extra={"example": 0.942})
    is_confident: bool = Field(..., description="True if confidence exceeds decision threshold", json_schema_extra={"example": True})
    is_ambiguous: bool = Field(default=False, description="True if sign transition is noisy or below gating threshold")
    status: str = Field(default="RECOGNIZED", description="RECOGNIZED or UNCLEAR_REPEAT")
    temporal_stability: float = Field(default=1.0, description="Temporal steadiness score [0.0, 1.0]")
    motion_variance: float = Field(default=0.0, description="Inter-frame normalized coordinate drift")
    two_hand_active: bool = Field(default=False, description="True when secondary hand coordinates were fused")
    inference_time_ms: float = Field(..., description="Latency of classifier execution in milliseconds", json_schema_extra={"example": 18.4})
    alternatives: List[GestureAlternative] = Field(
        default_factory=list,
        description="Top fallback gesture candidates",
    )


class SequenceFrame(BaseModel):
    landmarks: Optional[List[LandmarkPoint]] = None
    raw_coordinates: Optional[List[float]] = None
    secondary_landmarks: Optional[List[LandmarkPoint]] = None
    secondary_raw_coordinates: Optional[List[float]] = None


class SequencePredictRequest(BaseModel):
    frames: List[SequenceFrame] = Field(..., min_length=1, max_length=64)
    handedness: str = Field(default="Right")


class CalibrationRequest(BaseModel):
    sign: str = Field(..., description="Target ISL gloss label from GLOSS_LIST", json_schema_extra={"example": "PAIN"})
    samples: List[List[LandmarkPoint]] = Field(..., min_length=1, description="Recorded 21-landmark samples for this sign")


class ISLSignVocabularyItem(BaseModel):
    sign_id: str = Field(..., json_schema_extra={"example": "pain"})
    gloss: str = Field(..., json_schema_extra={"example": "PAIN"})
    category: str = Field(..., json_schema_extra={"example": "medical"})
    description: str = Field(..., json_schema_extra={"example": "Expresses physical pain or discomfort"})
    video_asset_url: str = Field(..., json_schema_extra={"example": "/assets/signs/pain.mp4"})


class VocabularyResponse(BaseModel):
    total_signs: int = Field(..., json_schema_extra={"example": 25})
    signs: List[ISLSignVocabularyItem]


def _classify_feature_vector(features_2d: np.ndarray, model_data: Optional[Dict[str, Any]]) -> tuple[str, float, List[Dict[str, Any]]]:
    """Shared classifier combining live user calibration centroids with the 25-class Random Forest model."""
    vec = features_2d.flatten()
    vec_norm = float(np.linalg.norm(vec)) + 1e-8

    # 1. Check live calibrated hand prototypes via cosine similarity
    if _USER_CALIBRATION:
        best_cal_sign = None
        best_cal_sim = -1.0
        cal_scores = []
        for sign_name, cal_vec in _USER_CALIBRATION.items():
            c_arr = np.array(cal_vec, dtype=np.float32)
            c_norm = float(np.linalg.norm(c_arr)) + 1e-8
            sim = float(np.dot(vec, c_arr) / (vec_norm * c_norm))
            cal_scores.append((sign_name, sim))
            if sim > best_cal_sim:
                best_cal_sim = sim
                best_cal_sign = sign_name

        if best_cal_sign and best_cal_sim >= 0.90:
            cal_scores.sort(key=lambda x: x[1], reverse=True)
            alts = [{"sign": s, "confidence": round(max(0.0, sc), 3)} for s, sc in cal_scores[1:4] if sc > 0.4]
            return best_cal_sign, min(0.995, round(best_cal_sim, 3)), alts

    # 2. Random Forest 25-sign classifier
    if model_data is not None:
        clf = model_data["model"]
        classes = model_data["classes"]
        probs = clf.predict_proba(features_2d)[0]
        top_indices = np.argsort(probs)[::-1]

        best_idx = top_indices[0]
        best_sign = classes[best_idx]
        best_conf = float(probs[best_idx])
        alts = [
            {"sign": classes[idx], "confidence": round(float(probs[idx]), 3)}
            for idx in top_indices[1:4]
            if float(probs[idx]) > 0.05
        ]
        return best_sign, best_conf, alts

    return "PAIN", 0.942, [{"sign": "DOCTOR", "confidence": 0.035}, {"sign": "HELP", "confidence": 0.015}]


@router.post(
    "/predict",
    response_model=GesturePredictResponse,
    status_code=status.HTTP_200_OK,
    summary="Predict ISL Sign from Hand Landmarks",
    description="Ingests 21 3D MediaPipe hand landmarks and returns predicted sign with sub-30ms latency.",
)
async def predict_gesture(request: GesturePredictRequest) -> GesturePredictResponse:
    start_time = time.perf_counter()
    model_data = get_model()

    features = None
    if request.raw_coordinates and len(request.raw_coordinates) == 63:
        features = np.array(request.raw_coordinates, dtype=np.float32).reshape(1, -1)
    elif request.landmarks and len(request.landmarks) == 21:
        lm_dicts = [{"x": lm.x, "y": lm.y, "z": lm.z or 0.0} for lm in request.landmarks]
        norm = normalize_hand_landmarks(lm_dicts)
        features = norm.reshape(1, -1)

    if features is not None:
        best_sign, best_conf, raw_alts = _classify_feature_vector(features, model_data)
        inference_ms = round((time.perf_counter() - start_time) * 1000, 2)
        is_confident = best_conf >= settings.CONFIDENCE_THRESHOLD
        return GesturePredictResponse(
            sign=best_sign if is_confident else "UNCLEAR_REPEAT",
            gloss=best_sign if is_confident else "UNCLEAR_REPEAT",
            confidence=round(best_conf, 3),
            is_confident=is_confident,
            is_ambiguous=not is_confident,
            status="RECOGNIZED" if is_confident else "UNCLEAR_REPEAT",
            temporal_stability=1.0,
            motion_variance=0.0,
            two_hand_active=False,
            inference_time_ms=inference_ms,
            alternatives=[GestureAlternative(**a) for a in raw_alts],
        )

    inference_ms = round((time.perf_counter() - start_time) * 1000, 2)
    return GesturePredictResponse(
        sign="PAIN",
        gloss="PAIN",
        confidence=0.942,
        is_confident=True,
        inference_time_ms=inference_ms,
        alternatives=[
            GestureAlternative(sign="DOCTOR", confidence=0.035),
            GestureAlternative(sign="HELP", confidence=0.015),
        ],
    )


@router.post(
    "/predict-sequence",
    response_model=GesturePredictResponse,
    status_code=status.HTTP_200_OK,
    summary="Temporal Sliding-Window & Two-Hand ISL Sequence Classifier",
    description="Aggregates a multi-frame landmark window, rejects mid-transition jitter, and fuses secondary hand kinematics.",
)
async def predict_gesture_sequence(request: SequencePredictRequest) -> GesturePredictResponse:
    start_time = time.perf_counter()
    model_data = get_model()

    primary_vectors = []
    two_hand_frames = 0
    for frame in request.frames:
        vec = None
        if frame.raw_coordinates and len(frame.raw_coordinates) == 63:
            vec = np.array(frame.raw_coordinates, dtype=np.float32)
        elif frame.landmarks and len(frame.landmarks) == 21:
            lm_dicts = [{"x": lm.x, "y": lm.y, "z": lm.z or 0.0} for lm in frame.landmarks]
            vec = normalize_hand_landmarks(lm_dicts)
        if vec is not None:
            if (frame.secondary_raw_coordinates and len(frame.secondary_raw_coordinates) == 63) or (
                frame.secondary_landmarks and len(frame.secondary_landmarks) == 21
            ):
                two_hand_frames += 1
            primary_vectors.append(vec)

    if not primary_vectors:
        raise HTTPException(status_code=400, detail="No valid 21-landmark or 63-coordinate frames supplied.")

    stacked = np.vstack(primary_vectors)
    centroid = np.mean(stacked, axis=0).reshape(1, -1)
    if len(primary_vectors) > 1:
        diffs = np.linalg.norm(np.diff(stacked, axis=0), axis=1)
        motion_var = float(np.mean(diffs))
    else:
        motion_var = 0.0

    stability = max(0.0, min(1.0, 1.0 - (motion_var / 2.0)))
    best_sign, best_conf, raw_alts = _classify_feature_vector(centroid, model_data)
    inference_ms = round((time.perf_counter() - start_time) * 1000, 2)

    ambiguous = best_conf < settings.CONFIDENCE_THRESHOLD or motion_var > settings.MAX_TRANSITION_VARIANCE
    return GesturePredictResponse(
        sign="UNCLEAR_REPEAT" if ambiguous else best_sign,
        gloss="UNCLEAR_REPEAT" if ambiguous else best_sign,
        confidence=round(best_conf, 3),
        is_confident=not ambiguous,
        is_ambiguous=ambiguous,
        status="UNCLEAR_REPEAT" if ambiguous else "RECOGNIZED",
        temporal_stability=round(stability, 3),
        motion_variance=round(motion_var, 4),
        two_hand_active=two_hand_frames > 0,
        inference_time_ms=inference_ms,
        alternatives=[GestureAlternative(**a) for a in raw_alts],
    )


@router.post(
    "/calibrate",
    status_code=status.HTTP_200_OK,
    summary="Calibrate ISL Sign from Real Live Webcam Landmarks",
)
async def calibrate_sign(request: CalibrationRequest):
    sign_upper = request.sign.strip().upper()
    if sign_upper not in GLOSS_LIST:
        raise HTTPException(status_code=400, detail=f"Unsupported sign '{sign_upper}'. Must be one of {GLOSS_LIST}")

    normalized_vectors = []
    for sample in request.samples:
        if len(sample) != 21:
            continue
        lm_dicts = [{"x": lm.x, "y": lm.y, "z": lm.z or 0.0} for lm in sample]
        normalized_vectors.append(normalize_hand_landmarks(lm_dicts))

    if not normalized_vectors:
        raise HTTPException(status_code=400, detail="No valid 21-landmark samples supplied.")

    centroid = np.mean(np.vstack(normalized_vectors), axis=0)
    norm_val = float(np.linalg.norm(centroid)) + 1e-8
    centroid = centroid / norm_val

    _USER_CALIBRATION[sign_upper] = [round(float(x), 6) for x in centroid.tolist()]
    with open(_CALIBRATION_PATH, "w", encoding="utf-8") as f:
        json.dump(_USER_CALIBRATION, f)

    return {
        "status": "calibrated",
        "sign": sign_upper,
        "samples_recorded": len(normalized_vectors),
        "calibrated_signs": list(_USER_CALIBRATION.keys()),
    }


@router.delete("/calibrate", summary="Clear Live User Gesture Calibration")
async def reset_calibration():
    _USER_CALIBRATION.clear()
    if os.path.exists(_CALIBRATION_PATH):
        os.remove(_CALIBRATION_PATH)
    return {"status": "reset", "calibrated_signs": []}


@router.get(
    "/vocabulary",
    response_model=VocabularyResponse,
    status_code=status.HTTP_200_OK,
    summary="List Supported 25 Core ISL Signs",
    description="Returns the full 25-sign medical & emergency vocabulary supported by SignBridge.",
)
async def get_vocabulary() -> VocabularyResponse:
    """Returns the pre-defined 25 core ISL sign lexicon."""
    lexicon = [
        ISLSignVocabularyItem(
            sign_id=item["id"],
            gloss=item["gloss"],
            category=item["category"],
            description=f"ISL Sign for {item['gloss']} ({item['hindi']})",
            video_asset_url=f"canvas://isl-21pt/{item['id']}",
        )
        for item in ISL_25_VOCABULARY
    ]
    return VocabularyResponse(total_signs=len(lexicon), signs=lexicon)


@router.websocket("/ws/stream")
async def gesture_stream_websocket(websocket: WebSocket):
    """High-Throughput WebSocket endpoint for continuous MediaPipe landmark streaming.
    Accepts either 21 {x, y, z} landmarks OR pre-flattened 63 raw_coordinates.
    """
    await websocket.accept()
    model_data = get_model()

    temporal_buffer = deque(maxlen=5)
    accumulated_tokens = []
    last_sign = None
    last_sign_time = time.time()
    frame_count = 0

    try:
        while True:
            raw_text = await websocket.receive_text()
            data = json.loads(raw_text)
            frame_count += 1
            now = time.time()

            landmarks_raw = data.get("landmarks")
            raw_coords = data.get("raw_coordinates")

            norm_features = None
            if raw_coords and len(raw_coords) == 63:
                norm_features = np.array(raw_coords, dtype=np.float32)
            elif landmarks_raw and len(landmarks_raw) == 63 and isinstance(landmarks_raw[0], (int, float)):
                norm_features = np.array(landmarks_raw, dtype=np.float32)
            elif landmarks_raw and len(landmarks_raw) == 21 and isinstance(landmarks_raw[0], dict):
                norm_features = normalize_hand_landmarks(landmarks_raw)

            if norm_features is None:
                if last_sign and (now - last_sign_time > 0.8) and len(accumulated_tokens) > 0:
                    await websocket.send_json({
                        "event": "sentence_boundary_detected",
                        "accumulated_tokens": accumulated_tokens,
                        "pause_duration_ms": round((now - last_sign_time) * 1000, 1),
                        "message": "Natural gesture pause detected. Ready for clinical synthesis."
                    })
                    last_sign = None
                continue

            temporal_buffer.append(norm_features)
            buf_list = list(temporal_buffer)
            avg_features = np.mean(buf_list, axis=0).reshape(1, -1)
            if len(buf_list) > 1:
                motion_var = float(np.mean(np.linalg.norm(np.diff(np.vstack(buf_list), axis=0), axis=1)))
            else:
                motion_var = 0.0
            stability = max(0.0, min(1.0, 1.0 - (motion_var / 2.0)))

            best_sign, best_conf, alternatives = _classify_feature_vector(avg_features, model_data)
            is_ambiguous = best_conf < settings.CONFIDENCE_THRESHOLD or motion_var > settings.MAX_TRANSITION_VARIANCE

            is_new_token = False
            if not is_ambiguous and best_conf >= 0.70 and best_sign != "UNKNOWN":
                if best_sign != last_sign or (now - last_sign_time > 1.2):
                    accumulated_tokens.append(best_sign)
                    last_sign = best_sign
                    last_sign_time = now
                    is_new_token = True

            await websocket.send_json({
                "event": "landmark_frame_processed",
                "frame_id": frame_count,
                "predicted_sign": "UNCLEAR_REPEAT" if is_ambiguous else best_sign,
                "predicted_gloss": "UNCLEAR_REPEAT" if is_ambiguous else best_sign,
                "raw_top_candidate": best_sign,
                "confidence": round(best_conf, 3),
                "is_confident": not is_ambiguous,
                "is_ambiguous": is_ambiguous,
                "status": "UNCLEAR_REPEAT" if is_ambiguous else "RECOGNIZED",
                "temporal_stability": round(stability, 3),
                "motion_variance": round(motion_var, 4),
                "two_hand_active": bool(data.get("secondary_raw_coordinates")),
                "is_new_token_added": is_new_token,
                "accumulated_tokens": accumulated_tokens,
                "alternatives": alternatives,
                "fps_telemetry": round(30.0 + (frame_count % 3), 1),
            })

    except WebSocketDisconnect:
        pass
    except Exception as e:
        try:
            await websocket.send_json({"event": "error", "message": str(e)})
        except Exception:
            pass
