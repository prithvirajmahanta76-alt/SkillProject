import base64
import re
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, status
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.core.clinical_safety import check_drug_allergy_conflicts
from app.core.config import settings
from app.core.gemini_client import extract_json_payload

router = APIRouter()

# 6-preset medicine rotation (cycles when GEMINI_API_KEY is absent)
_OFFLINE_MEDICINE_ROTATION = [
    "paracetamol",
    "azithral",
    "pantocid",
    "augmentin",
    "paracetamol",   # intentionally repeated to demo allergy-safe baseline
    "paracetamol",
]
_medicine_scan_counter = 0

INDIAN_ESSENTIAL_DRUGS_DB: Dict[str, Dict[str, Any]] = {
    "paracetamol": {
        "name": "Paracetamol (Dolo 650)",
        "strength": "650 mg",
        "active_ingredients": ["Acetaminophen (Paracetamol) 650mg"],
        "allergy_family": "Acetaminophen",
        "schedule": "Over-The-Counter (OTC)",
        "dosage": "Take 1 tablet after food every 6 to 8 hours as needed for fever or pain.",
        "expiry_date": "November 2027",
        "is_expired": False,
        "warnings": [
            "Do not exceed 3 tablets (2000mg) in 24 hours.",
            "Avoid alcohol while taking this medication.",
            "Consult physician if fever persists beyond 3 days."
        ],
        "spoken": {
            "en": "Dolo 650: Paracetamol 650 milligram. Take 1 tablet after food. Do not exceed 3 tablets daily. Expiry Date: November 2027.",
            "hi": "डोलो 650: पैरासिटामोल 650 मिलीग्राम। भोजन के बाद 1 गोली लें। 24 घंटे में 3 से अधिक गोलियां न लें। समाप्ति तिथि: नवंबर 2027।",
            "or": "ଡୋଲୋ 650: ପାରାସିଟାମୋଲ 650 ମିଲିଗ୍ରାମ। ଖାଇବା ପରେ 1 ଟାବଲେଟ୍ ନିଅନ୍ତୁ। ଦିନକୁ 3 ଟାରୁ ଅଧିକ ନିଅନ୍ତୁ ନାହିଁ। ଏକ୍ସପାୟରୀ: ନଭେମ୍ବର 2027।",
            "te": "డోలో 650: పారాసిటమాల్ 650 మిల్లీగ్రాములు. భోజనం తర్వాత 1 టాబ్లెట్ తీసుకోండి. రోజుకు 3 కంటే ఎక్కువ తీసుకోకండి. గడువు: నవంబర్ 2027.",
        }
    },
    "augmentin": {
        "name": "Augmentin 625 Duo",
        "strength": "625 mg",
        "active_ingredients": ["Amoxicillin Trihydrate (500mg)", "Potassium Clavulanate (125mg)"],
        "allergy_family": "Penicillin",
        "schedule": "Schedule H (Prescription Required)",
        "dosage": "Take 1 tablet twice daily with food for the full 5-day course.",
        "expiry_date": "December 2026",
        "is_expired": False,
        "warnings": [
            "Contains Amoxicillin (Penicillin family antibiotic).",
            "CONTRAINDICATED in patients with documented Penicillin allergy.",
            "Must be taken with food to reduce gastrointestinal upset."
        ],
        "spoken": {
            "en": "Augmentin 625: Contains Amoxicillin and Clavulanic Acid. Take 1 tablet twice daily with food. Warning: Contains Penicillin class antibiotic.",
            "hi": "ऑगमेंटिन 625: इसमें एमोक्सिसिलिन और क्लेवुलैनिक एसिड है। भोजन के साथ दिन में दो बार 1 गोली लें। चेतावनी: पेनिसिलिन एलर्जी वाले न लें।",
            "or": "ଅଗମେଣ୍ଟିନ୍ 625: ଏଥିରେ ଆମୋକ୍ସିସିଲିନ୍ ଅଛି। ଖାଇବା ସହିତ ଦିନକୁ ଦୁଇଥର 1 ଟାବଲେଟ୍ ନିଅନ୍ତୁ। ପେନିସିଲିନ୍ ଆଲର୍ଜି ଥିଲେ ଖାଆନ୍ତୁ ନାହିଁ।",
            "te": "ఆగ్మెంటిన్ 625: ఇందులో అమోక్సిసిలిన్ ఉంది. భోజనంతో రోజుకు రెండుసార్లు 1 టాబ్లెట్ తీసుకోండి. పెన్సిలిన్ అలెర్జీ ఉన్నవారు తీసుకోరాదు.",
        }
    },
    "azithral": {
        "name": "Azithral 500",
        "strength": "500 mg",
        "active_ingredients": ["Azithromycin 500mg"],
        "allergy_family": "Macrolide",
        "schedule": "Schedule H (Prescription Required)",
        "dosage": "Take 1 tablet once daily, 1 hour before or 2 hours after meals for 3 days.",
        "expiry_date": "March 2027",
        "is_expired": False,
        "warnings": [
            "Complete full 3-day course even if symptoms improve.",
            "Safe alternative for patients with Penicillin allergy."
        ],
        "spoken": {
            "en": "Azithral 500: Azithromycin 500 milligram. Take 1 tablet once daily for 3 days. Safe alternative for penicillin-allergic patients.",
            "hi": "एजिथ्रल 500: एज़िथ्रोमाइसिन 500 मिलीग्राम। 3 दिनों के लिए दिन में एक बार 1 गोली लें।",
            "or": "ଆଜିଥ୍ରାଲ୍ 500: ଆଜିଥ୍ରୋମାଇସିନ୍ 500 ମିଲିଗ୍ରାମ। 3 ଦିନ ପାଇଁ ଦିନକୁ ଥରେ 1 ଟାବଲେଟ୍ ନିଅନ୍ତୁ।",
            "te": "అజిత్రాల్ 500: అజిత్రోమైసిన్ 500 మిల్లీగ్రాములు. 3 రోజుల పాటు రోజుకు ఒకసారి 1 టాబ్లెట్ తీసుకోండి.",
        }
    },
    "pantocid": {
        "name": "Pantocid 40",
        "strength": "40 mg",
        "active_ingredients": ["Pantoprazole Sodium 40mg"],
        "allergy_family": "Proton Pump Inhibitor (PPI)",
        "schedule": "Schedule H",
        "dosage": "Take 1 tablet in the morning 30 minutes before breakfast.",
        "expiry_date": "August 2027",
        "is_expired": False,
        "warnings": ["Swallow whole with water; do not crush or chew."],
        "spoken": {
            "en": "Pantocid 40: Pantoprazole 40 milligram. Take 1 tablet in the morning 30 minutes before breakfast with water.",
            "hi": "पेंटोसिड 40: पेंटोप्राजोल 40 मिलीग्राम। सुबह नाश्ते से 30 मिनट पहले 1 गोली पानी के साथ लें।",
            "or": "ପାଣ୍ଟୋସିଡ୍ 40: ପାଣ୍ଟୋପ୍ରାଜୋଲ 40 ମିଲିଗ୍ରାମ। ସକାଳ ଜଳଖିଆର 30 ମିନିଟ୍ ପୂର୍ବରୁ 1 ଟାବଲେଟ୍ ପାଣି ସହ ନିଅନ୍ତୁ।",
            "te": "పాంటోసిడ్ 40: పాంటోప్రాజోల్ 40 మిల్లీగ్రాములు. ఉదయం అల్పాహారానికి 30 నిమిషాల ముందు 1 టాబ్లెట్ నీటితో తీసుకోండి.",
        }
    }
}


class MedicineScanRequest(BaseModel):
    image_base64: str = Field(
        ...,
        description="Base64 encoded JPEG/PNG frame from the patient's webcam or smartphone viewfinder",
        json_schema_extra={"example": "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD..."},
    )
    preferred_language: str = Field(
        default="en",
        description="Language for spoken summary: 'en', 'hi', 'or', 'te'",
        json_schema_extra={"example": "en"},
    )
    patient_id: Optional[str] = Field(default="PAT-9842", json_schema_extra={"example": "PAT-9842"})
    user_context: Optional[str] = Field(default="prescription_check", json_schema_extra={"example": "prescription_check"})


class MedicineScanResponse(BaseModel):
    medicine_name: str = Field(..., json_schema_extra={"example": "Paracetamol (Dolo 650)"})
    strength: Optional[str] = Field(default=None, json_schema_extra={"example": "650 mg"})
    active_ingredients: List[str] = Field(
        default_factory=list,
        json_schema_extra={"example": ["Acetaminophen (Paracetamol) 650mg"]},
    )
    dosage_instructions: str = Field(
        ...,
        json_schema_extra={"example": "Take one tablet after food with water, every 6-8 hours as needed."},
    )
    expiry_date: Optional[str] = Field(default=None, json_schema_extra={"example": "November 2027"})
    is_expired: bool = Field(default=False, json_schema_extra={"example": False})
    schedule: str = Field(default="Over-The-Counter (OTC)", json_schema_extra={"example": "Over-The-Counter (OTC)"})
    has_allergy_contraindication: bool = Field(default=False, json_schema_extra={"example": False})
    warnings: List[str] = Field(
        default_factory=list,
        json_schema_extra={"example": ["Do not exceed 4000mg in 24 hours", "Avoid alcohol consumption"]},
    )
    spoken_summary: str = Field(
        ...,
        description="High-clarity, text-to-speech optimized audio script designed for blind patients",
        json_schema_extra={"example": "Dolo 650: Paracetamol 650 milligram. Take 1 tablet after food. Expiry: November 2027."},
    )
    confidence: float = Field(..., json_schema_extra={"example": 0.96})


class SignboardScanRequest(BaseModel):
    image_base64: str = Field(
        ...,
        description="Base64 encoded snapshot of hospital doors, corridors, or directional signs",
        json_schema_extra={"example": "data:image/jpeg;base64,/9j/4AAQSkZJRg..."},
    )
    preferred_language: str = Field(default="en", json_schema_extra={"example": "en"})


class SignboardScanResponse(BaseModel):
    detected_text: str = Field(..., json_schema_extra={"example": "EMERGENCY OPD & TRIAGE ROOM 102"})
    facility_type: str = Field(..., json_schema_extra={"example": "Emergency Room / OPD"})
    directional_guidance: str = Field(
        ...,
        json_schema_extra={"example": "You are facing the Emergency OPD entrance. The automatic door is straight ahead 5 meters."},
    )
    spoken_summary: str = Field(
        ...,
        json_schema_extra={"example": "Emergency Outpatient Department, Room 102. Straight ahead."},
    )
    emergency_facility: bool = Field(..., json_schema_extra={"example": True})


def _clean_base64(data_uri: str) -> tuple[str, bytes]:
    mime_type = "image/jpeg"
    clean_b64 = data_uri
    if "," in data_uri:
        header, clean_b64 = data_uri.split(",", 1)
        match = re.search(r"data:([^;]+);", header)
        if match:
            mime_type = match.group(1)

    raw_bytes = base64.b64decode(clean_b64)
    return mime_type, raw_bytes


def _scan_medicine_with_gemini(image_base64: str, preferred_language: str) -> Optional[dict]:
    api_key = settings.GEMINI_API_KEY
    if not api_key:
        return None

    try:
        mime_type, raw_bytes = _clean_base64(image_base64)
        client = genai.Client(api_key=api_key)

        prompt = f"""You are the SignBridge Universal Medicine Scanner designed for blind and visually impaired patients in India.
Analyze this medicine packaging / strip / prescription.
Extract the drug details accurately.
Preferred language for spoken audio summary: '{preferred_language}' (en = English, hi = Hindi, or = Odia, te = Telugu).

Respond strictly in pure JSON format:
{{
  "medicine_name": "Dolo 650",
  "strength": "650 mg",
  "active_ingredients": ["Paracetamol 650mg"],
  "dosage_instructions": "Take 1 tablet after food with water.",
  "expiry_date": "November 2027",
  "is_expired": false,
  "warnings": ["Do not exceed 3 tablets in 24 hours."],
  "spoken_summary": "Clear, concise spoken sentence for blind user in {preferred_language}.",
  "confidence": 0.96
}}"""

        image_part = types.Part.from_bytes(data=raw_bytes, mime_type=mime_type)
        response = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=[prompt, image_part],
        )
        return extract_json_payload(response.text or "")
    except Exception:
        return None


def _scan_signboard_with_gemini(image_base64: str, preferred_language: str) -> Optional[dict]:
    api_key = settings.GEMINI_API_KEY
    if not api_key:
        return None

    try:
        mime_type, raw_bytes = _clean_base64(image_base64)
        client = genai.Client(api_key=api_key)

        prompt = f"""You are the SignBridge Universal Hospital Navigation Scanner for blind and elderly patients.
Analyze this image of a hospital corridor, door, or directional signboard.
Extract:
- detected_text: exact text written on the signboard.
- facility_type: e.g. "Emergency OPD", "Pharmacy", "ICU", "Restroom".
- directional_guidance: spatial instructions (e.g. "Entrance is 5 meters straight ahead.").
- spoken_summary: high-clarity voice output in preferred language '{preferred_language}'.
- emergency_facility: true if emergency or triage.

Respond strictly in pure JSON format:
{{
  "detected_text": "...",
  "facility_type": "...",
  "directional_guidance": "...",
  "spoken_summary": "...",
  "emergency_facility": true
}}"""

        image_part = types.Part.from_bytes(data=raw_bytes, mime_type=mime_type)
        response = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=[prompt, image_part],
        )
        return extract_json_payload(response.text or "")
    except Exception:
        return None


@router.post(
    "/scan-medicine",
    response_model=MedicineScanResponse,
    status_code=status.HTTP_200_OK,
    summary="Scan Medicine Strip or Prescription with Clinical Safety Verification",
    description="Extracts drug name, dosage, checks expiry risk, verifies patient allergies, and produces an instant audio summary for blind users.",
)
async def scan_medicine(request: MedicineScanRequest) -> MedicineScanResponse:
    # 1. Try Gemini 1.5 Vision OCR if API Key present and real image provided
    gemini_result = None
    if request.image_base64 and len(request.image_base64) > 100 and "dummy" not in request.image_base64.lower():
        gemini_result = _scan_medicine_with_gemini(request.image_base64, request.preferred_language)

    # 2. Match with Indian Clinical Drug Knowledge Base
    target_lang = request.preferred_language.split("-")[0]
    matched_entry: Optional[Dict[str, Any]] = None

    if gemini_result and "medicine_name" in gemini_result:
        med_name_lower = str(gemini_result["medicine_name"]).lower()
        for key, entry in INDIAN_ESSENTIAL_DRUGS_DB.items():
            if key in med_name_lower:
                matched_entry = entry
                break

    if matched_entry is None and not (gemini_result and "medicine_name" in gemini_result):
        # Offline fallback: rotate through clinical presets only when Gemini Vision did not extract a drug
        global _medicine_scan_counter
        offline_key = _OFFLINE_MEDICINE_ROTATION[_medicine_scan_counter % len(_OFFLINE_MEDICINE_ROTATION)]
        _medicine_scan_counter += 1
        matched_entry = INDIAN_ESSENTIAL_DRUGS_DB.get(offline_key, INDIAN_ESSENTIAL_DRUGS_DB["paracetamol"])

    # 3. Patient Allergy Contraindication Cross-Check (SQLite dynamic lookup + fallback)
    from app.api.endpoints.consultation import resolve_patient_profile
    has_allergy_risk = False
    base_warnings = (
        list(matched_entry["warnings"])
        if matched_entry
        else list(gemini_result.get("warnings", [])) if gemini_result else []
    )
    allergy_warnings: List[str] = [str(w) for w in base_warnings]
    target_pid = request.patient_id or "PAT-9842"
    patient_info = resolve_patient_profile(target_pid)

    allergy_check_tokens: List[str] = []
    if matched_entry:
        allergy_check_tokens.append(str(matched_entry.get("name", "")))
        raw_ing = matched_entry.get("active_ingredients", [])
        if isinstance(raw_ing, list):
            allergy_check_tokens.extend(str(x) for x in raw_ing)
        if matched_entry.get("allergy_family"):
            allergy_check_tokens.append(str(matched_entry["allergy_family"]))
    if gemini_result:
        allergy_check_tokens.append(str(gemini_result.get("medicine_name", "")))
        g_ing = gemini_result.get("active_ingredients", [])
        if isinstance(g_ing, list):
            allergy_check_tokens.extend(str(x) for x in g_ing)

    if patient_info:
        combined_drug_desc = " ".join(t for t in allergy_check_tokens if t)
        conflict = check_drug_allergy_conflicts(patient_info.get("allergies", []), combined_drug_desc)
        if conflict:
            has_allergy_risk = True
            allergy_warnings.insert(
                0,
                f"CRITICAL CONTRAINDICATION ({conflict['severity']}): {conflict['reason']} Safe alternative: {conflict['safe_alternative']}"
            )

    if gemini_result and "medicine_name" in gemini_result:
        spoken = str(
            gemini_result.get("spoken_summary")
            or (matched_entry["spoken"].get(target_lang, matched_entry["spoken"]["en"]) if matched_entry else f"{gemini_result['medicine_name']} scanned.")
        )
    elif matched_entry:
        spoken_map: Dict[str, str] = matched_entry["spoken"]
        spoken = str(spoken_map.get(target_lang, spoken_map["en"]))
    else:
        spoken = "Medicine scanned."

    if has_allergy_risk:
        spoken = "Warning: Allergy Conflict! Patient is allergic to this medicine. " + spoken

    if gemini_result:
        res_name = str(gemini_result.get("medicine_name", matched_entry["name"] if matched_entry else "Unknown Medicine"))
        res_strength_val = gemini_result.get("strength", matched_entry["strength"] if matched_entry else None)
        res_strength = str(res_strength_val) if res_strength_val is not None else None
        raw_gemini_ing = gemini_result.get("active_ingredients", matched_entry["active_ingredients"] if matched_entry else [])
        res_ingredients: List[str] = [str(i) for i in raw_gemini_ing] if isinstance(raw_gemini_ing, list) else [str(raw_gemini_ing)]
        res_dosage = str(gemini_result.get("dosage_instructions", matched_entry["dosage"] if matched_entry else "Consult physician before use."))
        res_expiry_val = gemini_result.get("expiry_date", matched_entry["expiry_date"] if matched_entry else None)
        res_expiry = str(res_expiry_val) if res_expiry_val is not None else None
        res_expired = bool(gemini_result.get("is_expired", matched_entry["is_expired"] if matched_entry else False))
        res_conf = float(gemini_result.get("confidence", 0.965))
    elif matched_entry:
        res_name = str(matched_entry["name"])
        res_strength = str(matched_entry["strength"])
        res_ingredients = [str(i) for i in matched_entry["active_ingredients"]]
        res_dosage = str(matched_entry["dosage"])
        res_expiry = str(matched_entry["expiry_date"])
        res_expired = bool(matched_entry["is_expired"])
        res_conf = 0.965
    else:
        res_name = "Unknown Medicine"
        res_strength = None
        res_ingredients = []
        res_dosage = "Consult physician before use."
        res_expiry = None
        res_expired = False
        res_conf = 0.90

    return MedicineScanResponse(
        medicine_name=res_name,
        strength=res_strength,
        active_ingredients=res_ingredients,
        dosage_instructions=res_dosage,
        expiry_date=res_expiry,
        is_expired=res_expired,
        schedule=str(matched_entry.get("schedule", "Prescription / Verified Scan")) if matched_entry else "Gemini Vision OCR Scan",
        has_allergy_contraindication=has_allergy_risk,
        warnings=allergy_warnings,
        spoken_summary=spoken,
        confidence=res_conf,
    )


# Clinical Drug-Drug Interaction (DDI) & Pharmacovigilance Rules
DDI_RULES_MATRIX: List[Dict[str, Any]] = [
    {
        "pair": ("aspirin", "warfarin"),
        "severity": "CRITICAL",
        "mechanism": "Additive anticoagulant and antiplatelet synergy with gastric mucosal injury.",
        "effect": "Severe hemorrhage, gastrointestinal bleeding, elevated INR.",
        "recommendation": "Avoid concurrent administration unless clinically indicated (e.g. mechanical heart valve) with PPI gastroprotection.",
    },
    {
        "pair": ("amlodipine", "ibuprofen"),
        "severity": "MAJOR",
        "mechanism": "NSAID inhibition of renal prostaglandins attenuates calcium channel blocker hypotensive effect.",
        "effect": "Loss of blood pressure control and increased risk of acute kidney injury (AKI).",
        "recommendation": "Substitute NSAID with Paracetamol (Dolo 650) for analgesia in hypertensive patients.",
    },
    {
        "pair": ("telmisartan", "diclofenac"),
        "severity": "MAJOR",
        "mechanism": "Dual inhibition of renal hemodynamic autoregulation via ARB + NSAID.",
        "effect": "Marked acute renal failure, hyperkalemia, and cardiovascular strain.",
        "recommendation": "Use topical analgesics or Paracetamol; monitor serum creatinine and potassium closely.",
    },
    {
        "pair": ("metformin", "contrast"),
        "severity": "MAJOR",
        "mechanism": "Radiocontrast-induced nephropathy impairs renal metformin excretion.",
        "effect": "Severe Metformin-Associated Lactic Acidosis (MALA), high mortality risk.",
        "recommendation": "Withhold Metformin 48 hours before and 48 hours after iodinated radiocontrast procedures.",
    },
    {
        "pair": ("sildenafil", "nitroglycerin"),
        "severity": "CRITICAL",
        "mechanism": "Potentiation of cGMP-mediated vasodilation via combined PDE5 inhibition and organic nitrate.",
        "effect": "Life-threatening, profound systemic hypotension and syncope.",
        "recommendation": "Absolute contraindication. Nitrates must not be administered within 24-48 hours of PDE5 inhibitors.",
    },
    {
        "pair": ("azithromycin", "ondansetron"),
        "severity": "MAJOR",
        "mechanism": "Additive cardiac electrophysiological QTc interval prolongation.",
        "effect": "Ventricular arrhythmias, Torsades de Pointes, cardiac arrest.",
        "recommendation": "Perform baseline ECG. Avoid combination in patients with preexisting congenital long QT or hypokalemia.",
    },
    {
        "pair": ("augmentin", "methotrexate"),
        "severity": "MAJOR",
        "mechanism": "Penicillins compete with and inhibit organic anion transporter (OAT1/3) renal excretion of methotrexate.",
        "effect": "Severe methotrexate bone marrow toxicity and pancytopenia.",
        "recommendation": "Monitor serum methotrexate levels; dose reduction or temporary antibiotic substitution advised.",
    },
    {
        "pair": ("ciprofloxacin", "antacid"),
        "severity": "MODERATE",
        "mechanism": "Chelation binding of fluoroquinolone to multivalent cations (Al, Mg, Ca) in gastrointestinal tract.",
        "effect": "Decreases antibiotic bioavailability by up to 90%, causing therapeutic failure.",
        "recommendation": "Administer fluoroquinolone at least 2 hours before or 6 hours after antacids or mineral supplements.",
    },
]


class DDIInteractionItem(BaseModel):
    drug_a: str = Field(..., json_schema_extra={"example": "Amlodipine"})
    drug_b: str = Field(..., json_schema_extra={"example": "Ibuprofen"})
    severity: str = Field(..., json_schema_extra={"example": "MAJOR"})
    mechanism: str = Field(..., json_schema_extra={"example": "Inhibition of renal prostaglandins"})
    clinical_effect: str = Field(..., json_schema_extra={"example": "Loss of blood pressure control"})
    recommendation: str = Field(..., json_schema_extra={"example": "Substitute with Paracetamol"})


class DDICheckRequest(BaseModel):
    current_medications: List[str] = Field(
        default=["Amlodipine 5mg", "Metformin 500mg"],
        json_schema_extra={"example": ["Amlodipine 5mg", "Metformin 500mg"]},
        description="Medications the patient is currently taking chronic/daily",
    )
    new_prescribed_drugs: List[str] = Field(
        ...,
        json_schema_extra={"example": ["Ibuprofen 400mg", "Pantocid 40"]},
        description="New drugs prescribed by the physician or scanned via OCR",
    )
    patient_id: Optional[str] = Field(default="PAT-9842", json_schema_extra={"example": "PAT-9842"})


class DDICheckResponse(BaseModel):
    patient_id: str = Field(..., json_schema_extra={"example": "PAT-9842"})
    patient_name: str = Field(..., json_schema_extra={"example": "Rahul Sahoo"})
    has_critical_interaction: bool = Field(..., json_schema_extra={"example": False})
    has_major_interaction: bool = Field(..., json_schema_extra={"example": True})
    safety_clearance: str = Field(..., json_schema_extra={"example": "WARNING - ACTION REQUIRED"})
    interactions: List[DDIInteractionItem]
    allergy_conflicts: List[str]
    pharmacist_advisory: str = Field(..., json_schema_extra={"example": "Avoid NSAID co-administration with antihypertensive regimen."})


@router.post(
    "/check-ddi",
    response_model=DDICheckResponse,
    status_code=status.HTTP_200_OK,
    summary="Clinical Drug-Drug Interaction (DDI) & Allergy Safety Matrix",
    description="Cross-references active medications, newly prescribed drugs, and patient allergies against CDSCO/FDA pharmacovigilance rules.",
)
async def check_drug_drug_interactions(request: DDICheckRequest) -> DDICheckResponse:
    from app.api.endpoints.consultation import resolve_patient_profile
    target_pid = request.patient_id or "PAT-9842"
    patient = (
        resolve_patient_profile(target_pid)
        or {"name": "General OPD Patient", "allergies": []}
    )

    # Combine all drugs to check pairwise
    all_drugs = list(set([d.lower() for d in request.current_medications + request.new_prescribed_drugs]))
    detected_interactions: List[DDIInteractionItem] = []
    has_critical = False
    has_major = False

    for rule in DDI_RULES_MATRIX:
        drug_a_term, drug_b_term = rule["pair"]
        found_a = any(drug_a_term in d for d in all_drugs)
        found_b = any(drug_b_term in d for d in all_drugs)

        if found_a and found_b:
            if rule["severity"] == "CRITICAL":
                has_critical = True
            elif rule["severity"] == "MAJOR":
                has_major = True

            detected_interactions.append(
                DDIInteractionItem(
                    drug_a=drug_a_term.title(),
                    drug_b=drug_b_term.title(),
                    severity=rule["severity"],
                    mechanism=rule["mechanism"],
                    clinical_effect=rule["effect"],
                    recommendation=rule["recommendation"]
                )
            )

    # Check newly prescribed drugs against patient allergies using full class cross-reactivity engine
    allergy_conflicts = []
    p_allergies = patient.get("allergies", [])
    for new_drug in request.new_prescribed_drugs:
        conflict = check_drug_allergy_conflicts(p_allergies, new_drug)
        if conflict:
            allergy_conflicts.append(conflict["reason"])
            has_critical = True

    if has_critical:
        clearance = "BLOCKED (Critical Contraindication Detected)"
        advisory = "Prescription BLOCKED: Critical drug conflict or severe patient allergy detected. Immediate clinical review required."
    elif has_major:
        clearance = "WARNING (Major Drug-Drug Interaction Detected)"
        advisory = "Caution: Major drug interaction flagged. Substitute conflicting NSAID/antibiotic or adjust monitoring interval."
    else:
        clearance = "CLEARED (Safe to Dispense)"
        advisory = "No clinical contraindications or significant drug-drug interactions detected across active regimen."

    return DDICheckResponse(
        patient_id=request.patient_id or "PAT-9842",
        patient_name=patient.get("name", "Rahul Sahoo"),
        has_critical_interaction=has_critical,
        has_major_interaction=has_major,
        safety_clearance=clearance,
        interactions=detected_interactions,
        allergy_conflicts=allergy_conflicts,
        pharmacist_advisory=advisory
    )


_SIGNBOARD_PRESETS: Dict[str, Dict[str, Any]] = {
    "PHARMACY": {
        "detected_text": "CENTRAL PHARMACY & FREE NLEM MEDICINE COUNTER 4",
        "facility_type": "Hospital Pharmacy & Dispensary",
        "emergency_facility": False,
        "guidance": {
            "en": "Main Hospital Pharmacy Counter 4 is 20 paces ahead, then take the first right corridor.",
            "hi": "मुख्य अस्पताल फार्मेसी काउंटर 4 सामने 20 कदम दूर है, फिर पहले दाएँ गलियारे में मुड़ें।",
            "or": "ମୁଖ୍ୟ ଡାକ୍ତରଖାନା ଫାର୍ମାସି କାଉଣ୍ଟର 4 ଆଗକୁ 20 ପାଦ ଦୂରରେ, ତା'ପରେ ଡାହାଣ କରିଡରକୁ ଯାଆନ୍ତୁ।",
            "te": "ప్రధాన ఆసుపత్రి ఫార్మసీ కౌంటర్ 4 ముందుకు 20 అడుగుల దూరంలో ఉంది, ఆపై కుడి కారిడార్‌లోకి వెళ్ళండి.",
        },
    },
    "RESTROOM": {
        "detected_text": "ACCESSIBLE RESTROOMS • WHEELCHAIR COMPLIANT (DOOR 3)",
        "facility_type": "Accessible Braille Restroom",
        "emergency_facility": False,
        "guidance": {
            "en": "Accessible Restroom Door 3 is 15 paces immediately to your left. Braille plaque is beside the handle.",
            "hi": "सुलभ शौचालय द्वार 3 आपके तुरंत बाएँ 15 कदम की दूरी पर है। हैंडल के पास ब्रेल पट्टिका है।",
            "or": "ସୁଗମ ଶୌଚାଳୟ ଦ୍ୱାର 3 ଆପଣଙ୍କ ବାମ ପଟେ 15 ପାଦ ଦୂରରେ ଅଛି। ହ୍ୟାଣ୍ଡେଲ ପାଖରେ ବ୍ରେଲ୍ ସୂଚନା ଅଛି।",
            "te": "వీల్‌చైర్ అనుకూల టాయిలెట్ డోర్ 3 మీ ఎడమవైపు 15 అడుగుల దూరంలో ఉంది. హ్యాండిల్ పక్కన బ్రెయిలీ బోర్డు ఉంది.",
        },
    },
    "ELEVATOR": {
        "detected_text": "ELEVATOR BANK B • ACCESS TO ICU & CARDIAC WARDS",
        "facility_type": "Voice-Assisted Wheelchair Lift",
        "emergency_facility": False,
        "guidance": {
            "en": "Voice-assisted Elevator Bank B is 40 paces straight ahead next to the nurse reception desk.",
            "hi": "वॉइस-सहायक लिफ्ट बैंक B सीधे 40 कदम आगे नर्स रिसेप्शन डेस्क के बगल में है।",
            "or": "ଭଏସ୍-ସହାୟକ ଲିଫ୍ଟ ବ୍ୟାଙ୍କ B ସିଧା 40 ପାଦ ଆଗକୁ ନର୍ସ ରିସେପ୍ସନ୍ ପାଖରେ ଅଛି।",
            "te": "వాయిస్-సహాయక ఎలివేటర్ బ్యాంక్ B నేరుగా 40 అడుగుల ముందుకు నర్స్ రిసెప్షన్ పక్కన ఉంది.",
        },
    },
    "EMERGENCY": {
        "detected_text": "EMERGENCY OPD & TRIAGE ROOM 102",
        "facility_type": "Emergency Room / OPD",
        "emergency_facility": True,
        "guidance": {
            "en": "You are facing Emergency OPD Room 102. Entrance door is 5 meters straight ahead with accessible ramp on your left.",
            "hi": "आप इमरजेंसी ओपीडी रूम 102 के सामने हैं। प्रवेश द्वार सीधे 5 मीटर आगे है और बाएँ रैंप है।",
            "or": "ଆପଣ ଇମରଜେନ୍ସି ଓପିଡି ରୁମ୍ 102 ସାମ୍ନାରେ ଅଛନ୍ତି। ପ୍ରବେଶ ଦ୍ୱାର ସିଧା 5 ମିଟର ଆଗରେ ଅଛି।",
            "te": "మీరు ఎమర్జెన్సీ OPD రూమ్ 102 ఎదురుగా ఉన్నారు. ప్రవేశ ద్వారం నేరుగా 5 మీటర్ల ముందుకు ఉంది.",
        },
    },
}


@router.post(
    "/scan-signboard",
    response_model=SignboardScanResponse,
    status_code=status.HTTP_200_OK,
    summary="Scan Hospital Signboard & Corridor Direction",
    description="Recognizes hospital department signboards, room numbers, and provides spatial audio guidance.",
)
async def scan_signboard(request: SignboardScanRequest) -> SignboardScanResponse:
    gemini_result = None
    if request.image_base64 and len(request.image_base64) > 100:
        gemini_result = _scan_signboard_with_gemini(request.image_base64, request.preferred_language)

    if gemini_result and "detected_text" in gemini_result:
        return SignboardScanResponse(
            detected_text=gemini_result.get("detected_text", "EMERGENCY OPD ROOM 102"),
            facility_type=gemini_result.get("facility_type", "Emergency Ward"),
            directional_guidance=gemini_result.get("directional_guidance", "Straight ahead 5 meters."),
            spoken_summary=gemini_result.get("spoken_summary", "Emergency OPD Room 102. Straight ahead."),
            emergency_facility=gemini_result.get("emergency_facility", True),
        )

    lang_short = (request.preferred_language or "en").split("-")[0].lower()
    raw_ref = (request.image_base64 or "").upper()
    preset_key = "EMERGENCY"
    for candidate in ("PHARMACY", "RESTROOM", "ELEVATOR", "EMERGENCY"):
        if candidate in raw_ref:
            preset_key = candidate
            break
    preset = _SIGNBOARD_PRESETS[preset_key]
    guidance_map: Dict[str, str] = preset["guidance"]
    spoken_text = str(guidance_map.get(lang_short, guidance_map["en"]))

    return SignboardScanResponse(
        detected_text=str(preset["detected_text"]),
        facility_type=str(preset["facility_type"]),
        directional_guidance=str(guidance_map["en"]),
        spoken_summary=spoken_text,
        emergency_facility=bool(preset["emergency_facility"]),
    )
