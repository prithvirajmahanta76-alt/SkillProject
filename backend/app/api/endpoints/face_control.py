from typing import Optional, Dict
from fastapi import APIRouter, status
from pydantic import BaseModel, Field

from app.api.endpoints.consultation import load_calibrations, save_calibration

router = APIRouter()

# In-memory cache backed by SQLite user_calibrations table
_CALIBRATED_BASELINES: Dict[str, Dict[str, float]] = {}


class FaceMetricsRequest(BaseModel):
    ear: float = Field(
        ...,
        description="Eye Aspect Ratio (EAR). Typical open eye ~0.30, closed eye < 0.20",
        json_schema_extra={"example": 0.18},
    )
    pitch: float = Field(
        ...,
        description="Head vertical pitch angle in degrees (+up, -down)",
        json_schema_extra={"example": -18.5},
    )
    yaw: float = Field(
        ...,
        description="Head horizontal yaw angle in degrees (+right, -left)",
        json_schema_extra={"example": 2.1},
    )
    roll: Optional[float] = Field(default=0.0, description="Head roll tilt angle in degrees", json_schema_extra={"example": 0.5})
    blink_duration_ms: Optional[float] = Field(
        default=0.0,
        description="Duration eyes have been continuously below EAR threshold in ms",
        json_schema_extra={"example": 650.0},
    )
    consecutive_blinks: Optional[int] = Field(
        default=0,
        description="Count of rapid deliberate blinks detected within 1.5s window",
        json_schema_extra={"example": 2},
    )
    patient_id: Optional[str] = Field(default="PAT-MOTOR-01", json_schema_extra={"example": "PAT-MOTOR-01"})
    pitch_threshold: Optional[float] = Field(
        default=12.0,
        description="Pitch angle threshold in degrees for head nod detection",
        json_schema_extra={"example": 12.0},
    )
    yaw_threshold: Optional[float] = Field(
        default=15.0,
        description="Yaw angle threshold in degrees for head shake detection",
        json_schema_extra={"example": 15.0},
    )

    model_config = {
        "json_schema_extra": {
            "example": {
                "ear": 0.18,
                "pitch": -18.5,
                "yaw": 2.1,
                "blink_duration_ms": 650.0,
                "consecutive_blinks": 2,
                "patient_id": "PAT-MOTOR-01",
            }
        }
    }


class FaceActionResponse(BaseModel):
    action: str = Field(
        ...,
        description="Detected control action: 'YES_CONFIRM', 'NO_CANCEL', 'DOUBLE_BLINK_EMERGENCY', 'IDLE'",
        json_schema_extra={"example": "YES_CONFIRM"},
    )
    confidence: float = Field(..., json_schema_extra={"example": 0.92})
    emergency_alarm: bool = Field(..., description="True if emergency trigger sequence detected", json_schema_extra={"example": False})
    metrics_summary: Dict[str, float] = Field(
        ...,
        json_schema_extra={"example": {"ear": 0.18, "pitch": -18.5, "yaw": 2.1}},
    )
    feedback_message: str = Field(
        ...,
        json_schema_extra={"example": "Head Nod Detected (YES / Confirm)"},
    )


class CalibrationRequest(BaseModel):
    baseline_ear: float = Field(..., json_schema_extra={"example": 0.31})
    baseline_pitch: float = Field(..., json_schema_extra={"example": 0.0})
    baseline_yaw: float = Field(..., json_schema_extra={"example": 0.0})
    patient_id: str = Field(..., json_schema_extra={"example": "PAT-MOTOR-01"})


class CalibrationResponse(BaseModel):
    status: str = Field(..., json_schema_extra={"example": "calibrated"})
    ear_threshold: float = Field(..., json_schema_extra={"example": 0.20})
    nod_threshold_degrees: float = Field(..., json_schema_extra={"example": 15.0})
    shake_threshold_degrees: float = Field(..., json_schema_extra={"example": 18.0})
    message: str = Field(..., json_schema_extra={"example": "Baseline calibrated successfully."})


@router.post(
    "/detect-gesture",
    response_model=FaceActionResponse,
    status_code=status.HTTP_200_OK,
    summary="Detect Motor Actions via Head Nod, Shake, or Eye Blink",
    description="Classifies motor intent from MediaPipe Face Mesh head angles and EAR calculation.",
)
async def detect_face_gesture(metrics: FaceMetricsRequest) -> FaceActionResponse:
    """Classifies motor intent using calibrated neutral baseline offsets and sensitivity thresholds."""
    pid = metrics.patient_id or "PAT-MOTOR-01"
    baseline = _CALIBRATED_BASELINES.get(pid) or load_calibrations("face").get(pid)
    adj_pitch = metrics.pitch - (baseline["pitch"] if baseline else 0.0)
    adj_yaw = metrics.yaw - (baseline["yaw"] if baseline else 0.0)
    pitch_thresh = metrics.pitch_threshold if metrics.pitch_threshold is not None else 12.0
    yaw_thresh = metrics.yaw_threshold if metrics.yaw_threshold is not None else 15.0

    if metrics.consecutive_blinks and metrics.consecutive_blinks >= 2:
        return FaceActionResponse(
            action="DOUBLE_BLINK_EMERGENCY",
            confidence=0.98,
            emergency_alarm=True,
            metrics_summary={"ear": metrics.ear, "pitch": round(adj_pitch, 2), "yaw": round(adj_yaw, 2)},
            feedback_message="Sustained Double Blink: Emergency Alarm Activated!",
        )
    elif adj_pitch < -pitch_thresh or adj_pitch > pitch_thresh:
        return FaceActionResponse(
            action="YES_CONFIRM",
            confidence=0.91,
            emergency_alarm=False,
            metrics_summary={"ear": metrics.ear, "pitch": round(adj_pitch, 2), "yaw": round(adj_yaw, 2)},
            feedback_message="Head Nod Detected: YES / Confirm",
        )
    elif abs(adj_yaw) > yaw_thresh:
        return FaceActionResponse(
            action="NO_CANCEL",
            confidence=0.89,
            emergency_alarm=False,
            metrics_summary={"ear": metrics.ear, "pitch": round(adj_pitch, 2), "yaw": round(adj_yaw, 2)},
            feedback_message="Head Shake Detected: NO / Cancel",
        )

    return FaceActionResponse(
        action="IDLE",
        confidence=0.95,
        emergency_alarm=False,
        metrics_summary={"ear": metrics.ear, "pitch": round(adj_pitch, 2), "yaw": round(adj_yaw, 2)},
        feedback_message="Awaiting deliberate nod, shake, or blink.",
    )


@router.post(
    "/calibrate",
    response_model=CalibrationResponse,
    status_code=status.HTTP_200_OK,
    summary="Calibrate Resting Face Position for Patient",
    description="Registers baseline eye openness and head posture for customized motor navigation.",
)
async def calibrate_face_baseline(request: CalibrationRequest) -> CalibrationResponse:
    """Stores per-patient resting neutral face baseline for offset-adjusted gesture detection."""
    baseline_entry = {
        "ear": float(request.baseline_ear),
        "pitch": float(request.baseline_pitch),
        "yaw": float(request.baseline_yaw),
    }
    _CALIBRATED_BASELINES[request.patient_id] = baseline_entry
    save_calibration("face", request.patient_id, baseline_entry)
    return CalibrationResponse(
        status="calibrated",
        ear_threshold=round(request.baseline_ear * 0.65, 3),
        nod_threshold_degrees=15.0,
        shake_threshold_degrees=18.0,
        message=f"Patient {request.patient_id} baseline calibrated successfully.",
    )

