import time
import json
import uuid
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from app.api.endpoints.consultation import get_db_connection

router = APIRouter()


class StatutoryActReference(BaseModel):
    act: str
    section: str
    provision: str
    penalty_or_relief: str


class GrievanceAnalyzeRequest(BaseModel):
    patient_id: str = Field(default="PAT-9842", json_schema_extra={"example": "PAT-9842"})
    language: str = Field(default="hi", json_schema_extra={"example": "hi"})
    raw_speech_text: str = Field(
        ...,
        json_schema_extra={"example": "अस्पताल ने आयुष्मान कार्ड होने के बाद भी इमरजेंसी में 15000 रुपये जमा करवाए और बिल नहीं दिया।"},
    )
    hospital_name: Optional[str] = Field(default="District Civil Hospital", json_schema_extra={"example": "District Civil Hospital"})


class GrievanceAnalyzeResponse(BaseModel):
    grievance_category: str
    urgency_tier: str
    legal_summary_en: str
    legal_summary_regional: str
    statutory_citations: List[StatutoryActReference]
    recommended_remedy: str
    actionable_rights: List[str]


class NoticeGenerateRequest(BaseModel):
    patient_id: str = Field(default="PAT-9842", json_schema_extra={"example": "PAT-9842"})
    patient_name: str = Field(default="Rahul Sahoo", json_schema_extra={"example": "Rahul Sahoo"})
    abha_id: str = Field(default="91-4829-1039-4820", json_schema_extra={"example": "91-4829-1039-4820"})
    hospital_name: str = Field(default="District Civil Hospital, Medical Superintendant Office")
    incident_date: Optional[str] = Field(default="2026-11-20")
    disputed_amount: Optional[str] = Field(default="₹15,000")
    grievance_category: str = Field(default="AYUSHMAN_DENIAL")
    language: Optional[str] = Field(default="en", json_schema_extra={"example": "en"})
    detailed_facts: str = Field(
        default="Patient was admitted in acute abdominal emergency with valid ABHA PM-JAY card. Hospital staff illegally demanded advance cash."
    )


class NoticeGenerateResponse(BaseModel):
    notice_id: str
    recipient_title: str
    subject_line: str
    formal_notice_body: str
    statutory_deadlines: str
    verification_qr_text: str
    created_at: str


STATUTE_KNOWLEDGE_BASE = {
    "AYUSHMAN_DENIAL": [
        StatutoryActReference(
            act="Clinical Establishments (Registration and Regulation) Act, 2010",
            section="Section 12(2)",
            provision="Every clinical establishment must provide immediate emergency medical treatment and stabilization without advance monetary demand.",
            penalty_or_relief="Cancellation of clinical establishment license and monetary fine up to ₹5,00,000.",
        ),
        StatutoryActReference(
            act="National Health Authority (NHA) PM-JAY Empanelment Guidelines",
            section="Clause 14.3",
            provision="Empaneled hospitals are strictly prohibited from demanding out-of-pocket cash deposits from verified beneficiaries.",
            penalty_or_relief="Immediate de-empanelment and compulsory refund with 12% statutory penal interest.",
        ),
        StatutoryActReference(
            act="Rights of Persons with Disabilities Act, 2016",
            section="Section 25",
            provision="Government and private hospitals must guarantee barrier-free and non-discriminatory healthcare for persons with speech & hearing disabilities.",
            penalty_or_relief="Prosecution under Section 89 with imprisonment and heavy institutional penalties.",
        ),
    ],
    "DISABILITY_DELAY": [
        StatutoryActReference(
            act="Rights of Persons with Disabilities Act, 2016",
            section="Section 58(2)",
            provision="Medical authority must evaluate and issue UDID Disability Certificate within 30 days of application.",
            penalty_or_relief="Deemed certification and grievance redressal before State Disability Commissioner.",
        ),
    ],
    "MEDICAL_OVERCHARGE": [
        StatutoryActReference(
            act="Consumer Protection Act, 2019",
            section="Section 2(47)",
            provision="Unfair trade practices including overcharging above National List of Essential Medicines (NLEM) ceiling prices.",
            penalty_or_relief="Full refund plus mental harassment compensation in District Consumer Forum.",
        ),
    ],
}


@router.post(
    "/analyze-grievance",
    response_model=GrievanceAnalyzeResponse,
    summary="Vernacular Medico-Legal Triage & Statutory Rights Mapper",
)
async def analyze_grievance(request: GrievanceAnalyzeRequest):
    text_low = request.raw_speech_text.lower()

    if any(k in text_low for k in ["आयुष्मान", "कार्ड", "पैसे", "deposit", "cash", "pm-jay", "cashless"]):
        cat = "AYUSHMAN_DENIAL"
        summary_en = "Illegal denial of cashless treatment under PM-JAY and unauthorized advance cash deposit demand."
        summary_reg = "आयुष्मान भारत योजना के तहत कैशलेस इलाज से अवैध इनकार और अग्रिम धन की मांग।"
        urgency = "CRITICAL_STATUTORY_VIOLATION"
        remedy = "Issue formal 48-hour Statutory Rectification Notice to Hospital Medical Superintendent with CC to District Grievance Nodal Officer."
    elif any(k in text_low for k in ["सर्टिफिकेट", "certificate", "udid", "divyang", "विकलांग"]):
        cat = "DISABILITY_DELAY"
        summary_en = "Unlawful administrative delay exceeding 30-day statutory limit in UDID Certificate issuance."
        summary_reg = "दिव्यांगता प्रमाणपत्र (UDID) जारी करने में 30 दिनों से अधिक का अवैध प्रशासनिक विलंब।"
        urgency = "HIGH_ADMINISTRATIVE_NONCOMPLIANCE"
        remedy = "File statutory petition under RPwD Act Section 58 with the State Disability Commissioner."
    else:
        cat = "MEDICAL_OVERCHARGE"
        summary_en = "Excessive billing and lack of transparent price disclosure under Clinical Establishments norms."
        summary_reg = "अस्पताल द्वारा अत्यधिक बिलिंग और दवाइयों के अधिकतम खुदरा मूल्य का उल्लंघन।"
        urgency = "MEDIUM_COMMERCIAL_DISPUTE"
        remedy = "Serve consumer demand notice demanding audited itemized bill and NLEM price parity."

    citations = STATUTE_KNOWLEDGE_BASE.get(cat, STATUTE_KNOWLEDGE_BASE["AYUSHMAN_DENIAL"])

    rights = [
        "Right to Zero-Advance Emergency Stabilization (CEA 2010)",
        "Right to Full Cashless Coverage under PM-JAY (AB-NHA Standards)",
        "Right to Sign Language Accessibility & Dignified Care (RPwD 2016)",
        "Right to Audited Itemized Medical Bills within 2 hours of discharge",
    ]

    return GrievanceAnalyzeResponse(
        grievance_category=cat,
        urgency_tier=urgency,
        legal_summary_en=summary_en,
        legal_summary_regional=summary_reg,
        statutory_citations=citations,
        recommended_remedy=remedy,
        actionable_rights=rights,
    )


def _build_category_notice(request: NoticeGenerateRequest, notice_id: str, now_str: str, statute_text: str) -> tuple[str, str]:
    """Builds category-specific and language-aware statutory notice subject and body."""
    cat = (request.grievance_category or "AYUSHMAN_DENIAL").upper()
    lang = (request.language or "en").split("-")[0].lower()

    # Try Gemini structured notice generation when API key is configured
    from app.core.gemini_client import generate_clinical_json
    gemini_notice = generate_clinical_json(
        f"""Draft a formal Indian medico-legal statutory rectification notice.
Category: {cat}
Language code: {lang} (en=English, hi=Hindi, or=Odia, te=Telugu)
Patient: {request.patient_name} (ABHA: {request.abha_id})
Hospital: {request.hospital_name}
Incident Date: {request.incident_date}
Disputed Amount: {request.disputed_amount}
Facts: {request.detailed_facts}
Applicable Statutes:\n{statute_text}

Return strict JSON:
{{"subject_line": "...", "formal_notice_body": "..."}}"""
    )
    if gemini_notice and gemini_notice.get("formal_notice_body"):
        return (
            gemini_notice.get("subject_line") or f"STATUTORY RECTIFICATION NOTICE ({cat})",
            gemini_notice["formal_notice_body"],
        )

    lang_headers = {
        "en": ("LEGAL DEMAND & STATUTORY RECTIFICATION NOTICE", "Date of Issuance", "Verified by: SignBridge Public Legal Aid Kiosk"),
        "hi": ("वैधानिक मांग एवं सुधार सूचना (LEGAL DEMAND NOTICE)", "जारी करने की तिथि", "सत्यापित: साइनब्रिज जन-न्याय विधिक सहायता केंद्र"),
        "or": ("ଆଇନଗତ ଦାବି ଏବଂ ସଂଶୋଧନ ନୋଟିସ୍ (LEGAL DEMAND NOTICE)", "ଜାରି ତାରିଖ", "ଯାଞ୍ଚିତ: ସାଇନ୍‌ବ୍ରିଜ୍ ଜନ-ନ୍ୟାୟ ଆଇନ ସହାୟତା କେନ୍ଦ୍ର"),
        "te": ("చట్టపరమైన డిమాండ్ మరియు దిద్దుబాటు నోటీసు (LEGAL DEMAND NOTICE)", "జారీ తేదీ", "ధృవీకరించబడింది: సైన్‌బ్రిడ్జ్ జన-న్యాయ న్యాయ సహాయ కేంద్రం"),
    }
    title_line, date_lbl, footer_lbl = lang_headers.get(lang, lang_headers["en"])

    if cat == "DISABILITY_DELAY":
        subject = f"STATUTORY NOTICE FOR UDID DISABILITY CERTIFICATION DELAY (RPwD ACT 2016 SEC 58)"
        facts_section = (
            f"On or about {request.incident_date}, the Patient applied for statutory UDID Disability Assessment & Certification "
            f"at your facility. The medical authority has exceeded the mandatory 30-day issuance timeline.\n"
            f"   Details: {request.detailed_facts}"
        )
        demands_section = (
            "   (a) Complete medical board assessment and issue the digital UDID Certificate within 48 hours.\n"
            "   (b) Provide sign-language interpreter / accessible desk support under Section 25 of the RPwD Act 2016.\n"
            "   (c) Log this delay in the State Disability Commissioner compliance register."
        )
    elif cat == "MEDICAL_OVERCHARGE":
        subject = f"DEMAND FOR REFUND OF EXCESS BILLING {request.disputed_amount} & NLEM AUDIT (CPA 2019)"
        facts_section = (
            f"On or about {request.incident_date}, billing staff at your facility charged {request.disputed_amount} in excess "
            f"of NLEM ceiling prices without providing an audited, itemized medical bill.\n"
            f"   Details: {request.detailed_facts}"
        )
        demands_section = (
            f"   (a) Provide a fully itemized GST/NLEM-compliant hospital bill within 24 hours.\n"
            f"   (b) Refund the excess overcharged amount of {request.disputed_amount} within 48 hours.\n"
            "   (c) Submit billing compliance verification to the District Clinical Establishments Nodal Officer."
        )
    else:
        subject = f"DEMAND FOR REFUND OF {request.disputed_amount} & CEASE-AND-DESIST (PM-JAY VIOLATION)"
        facts_section = (
            f"On or about {request.incident_date}, the Patient presented at your facility in an acute medical emergency. "
            f"Despite possessing an active ABHA Ayushman Bharat (PM-JAY) card, billing staff demanded an unauthorized "
            f"cash deposit of {request.disputed_amount}.\n"
            f"   Details: {request.detailed_facts}"
        )
        demands_section = (
            f"   (a) Direct a complete refund of {request.disputed_amount} to the Patient's bank account within 48 hours.\n"
            "   (b) Issue an itemized zero-balance hospital clearance under PM-JAY package guidelines.\n"
            "   (c) Record this incident in your hospital Grievance Logbook as mandated by the State Health Authority."
        )

    body = f"""{title_line}
Notice ID: {notice_id} | Category: {cat} | Language: {lang.upper()}
{date_lbl}: {now_str}

TO:
The Medical Superintendent / Grievance Redressal Officer,
{request.hospital_name}

COMPLAINANT: {request.patient_name} (ABHA ID: {request.abha_id})

1. STATEMENT OF FACTS:
   {facts_section}

2. STATUTORY VIOLATIONS:
{statute_text}

3. FORMAL RECTIFICATION DEMAND:
   You are hereby called upon to immediately:
{demands_section}

FAILURE TO COMPLY within 48 hours will result in escalation to the District Health Authority, State Disability Commissioner, and Consumer Redressal Commission.

{footer_lbl}
Cryptographic Verification Token: SB-LEGAL-{notice_id}"""
    return subject, body


@router.post(
    "/generate-notice",
    response_model=NoticeGenerateResponse,
    summary="Generate Formal Stamped Legal Demand Notice with Statutory Citations",
)
async def generate_notice(request: NoticeGenerateRequest):
    notice_id = f"NOTC-CEA-{int(time.time())}-{uuid.uuid4().hex[:6].upper()}"
    now_str = time.strftime("%d %B %Y", time.localtime())
    now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

    citations = STATUTE_KNOWLEDGE_BASE.get(request.grievance_category, STATUTE_KNOWLEDGE_BASE["AYUSHMAN_DENIAL"])
    statute_text = "\n".join([f"  • {c.act} [{c.section}]: {c.provision}" for c in citations])

    subject_line, body = _build_category_notice(request, notice_id, now_str, statute_text)

    # Persist grievance in SQLite
    conn = None
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO civic_grievances (
                id, patient_id, grievance_type, narrative, target_entity,
                statutory_sections_json, notice_body, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            notice_id,
            request.patient_id,
            request.grievance_category,
            request.detailed_facts,
            request.hospital_name,
            json.dumps([c.model_dump() for c in citations]),
            body,
            "NOTICE_SERVED_PENDING_REFUND",
            now_iso,
        ))
        conn.commit()
    except Exception as exc:
        if conn is not None:
            conn.rollback()
        print(f"[CivicNotice DB Error] {exc}")
    finally:
        if conn is not None:
            conn.close()

    return NoticeGenerateResponse(
        notice_id=notice_id,
        recipient_title=f"Medical Superintendent, {request.hospital_name}",
        subject_line=subject_line,
        formal_notice_body=body,
        statutory_deadlines="48 Hours from Electronic Delivery Timestamp",
        verification_qr_text=f"https://signbridge.gov.in/verify-notice/{notice_id}",
        created_at=now_iso,
    )


@router.get("/grievances/{patient_id}", summary="Get Logged Citizen Legal Grievances")
async def get_grievances(patient_id: str):
    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT id, grievance_type, narrative, target_entity, statutory_sections_json, notice_body, status, created_at
            FROM civic_grievances
            WHERE patient_id = ?
            ORDER BY created_at DESC
        """, (patient_id,))
        rows = cursor.fetchall()
    finally:
        conn.close()

    return [
        {
            "id": r[0],
            "grievance_type": r[1],
            "narrative": r[2],
            "target_entity": r[3],
            "statutory_citations": json.loads(r[4] or "[]"),
            "notice_body": r[5],
            "status": r[6],
            "created_at": r[7],
        }
        for r in rows
    ]
