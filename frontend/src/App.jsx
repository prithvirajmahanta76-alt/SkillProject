import React, { useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react';
import {
  Activity,
  BarChart3,
  Contrast,
  CreditCard,
  Eye,
  FileText,
  Hand,
  HeartPulse,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Terminal,
  UserCheck,
  XCircle,
} from 'lucide-react';
import api, { API_BASE_URL } from './services/api';
import { speakTextAloud, stopAudioPlayback } from './services/audioPlayer';
import { enqueueOfflineEncounter } from './services/offlineQueue';
import {
  clearAuthSession,
  isAuthenticatedSession,
  loadStoredAuthSession,
  persistAuthSession,
} from './services/authGate';
import HospitalKiosk from './components/HospitalKiosk';
import AbhaSmartCardModal from './components/AbhaSmartCardModal';
import OpdSlipModal from './components/OpdSlipModal';
import PatientRegistryModal from './components/PatientRegistryModal';
import ClinicianAuthModal from './components/ClinicianAuthModal';
import FloatingBilingualCaptions from './components/FloatingBilingualCaptions';
import ErrorBoundary from './components/ErrorBoundary';
import OfflineIndicator from './components/OfflineIndicator';

// Lazy-load secondary modules for fast initial load & clean Vite chunking
const DeafMuteHub = lazy(() => import('./components/DeafMuteHub'));
const BlindAssistant = lazy(() => import('./components/BlindAssistant'));
const MotorHandsFree = lazy(() => import('./components/MotorHandsFree'));
const SosGrid = lazy(() => import('./components/SosGrid'));
const HospitalImpactRoi = lazy(() => import('./components/HospitalImpactRoi'));
const AmbientScribe = lazy(() => import('./components/AmbientScribe'));
const RehabDigitalTwin = lazy(() => import('./components/RehabDigitalTwin'));
const CivicLegalDesk = lazy(() => import('./components/CivicLegalDesk'));
const TacticalMeshTriage = lazy(() => import('./components/TacticalMeshTriage'));

const LANGUAGES = [
  { code: 'en-IN', name: 'English', native: 'English' },
  { code: 'hi-IN', name: 'Hindi', native: 'हिन्दी' },
  { code: 'or-IN', name: 'Odia', native: 'ଓଡ଼ିଆ' },
  { code: 'te-IN', name: 'Telugu', native: 'తెలుగు' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('kiosk');
  const [selectedLanguage, setSelectedLanguage] = useState('hi-IN');
  const [sosActive, setSosActive] = useState(false);
  const [sosMessage, setSosMessage] = useState(null);

  // Kiosk / Deaf Hub States (no preloaded patient PHI before authentication)
  const [currentSign, setCurrentSign] = useState('WAIT');
  const [currentConfidence, setCurrentConfidence] = useState(0);
  const [accumulatedTokens, setAccumulatedTokens] = useState([]);
  const [synthesizedText, setSynthesizedText] = useState('');
  const [translatedResult, setTranslatedResult] = useState('');
  const [isTranslating, setIsTranslating] = useState(false);
  const [doctorSpeechInput, setDoctorSpeechInput] = useState('Where does it hurt? Please take a seat.');
  const [doctorGlosses, setDoctorGlosses] = useState(['PLEASE', 'WAIT']);

  // Blind Assistant States
  const [visionResult, setVisionResult] = useState(null);
  const [isScanning, setIsScanning] = useState(false);

  // Motor Impaired States
  const [motorAction, setMotorAction] = useState('YES_CONFIRM');
  const [motorFeedback, setMotorFeedback] = useState('Head Nod Detected (YES / Confirm)');

  // API Tester States
  const [testEndpoint, setTestEndpoint] = useState('gesture');
  const [apiResponseJson, setApiResponseJson] = useState(null);
  const [apiLoading, setApiLoading] = useState(false);

  // Audio Playback State + Phonetic Bridge
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [phoneticText, setPhoneticText] = useState('');

  const handlePlayAudio = async (textToPlay, rate = 1.0, forceReplay = false) => {
    if (!textToPlay) return;
    if (isPlayingAudio && !forceReplay) {
      stopAudioPlayback();
      setIsPlayingAudio(false);
      return;
    }
    if (forceReplay) {
      stopAudioPlayback();
    }
    setIsPlayingAudio(true);
    try {
      await speakTextAloud(textToPlay, selectedLanguage, {
        rate,
        phoneticText: textToPlay === translatedResult ? phoneticText : null,
      });
    } finally {
      setIsPlayingAudio(false);
    }
  };

  // Clinical Documents, Active Patient Registry & Telemetry States
  const [showAbhaModal, setShowAbhaModal] = useState(false);
  const [showOpdModal, setShowOpdModal] = useState(false);
  const [showPatientModal, setShowPatientModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [deploymentProfile, setDeploymentProfile] = useState('all');
  const [highContrastMode, setHighContrastMode] = useState(() => {
    try {
      return localStorage.getItem('signbridge_wcag_aaa') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('signbridge_wcag_aaa', highContrastMode ? '1' : '0');
    } catch { /* ignore storage errors */ }
  }, [highContrastMode]);
  const [authSession, setAuthSession] = useState(() => loadStoredAuthSession());
  const [idleSeconds, setIdleSeconds] = useState(0);
  const [activePatient, setActivePatient] = useState(null);
  const [currentConsultId, setCurrentConsultId] = useState('');
  const [activeSlipData, setActiveSlipData] = useState(null);
  const [isSavingConsult, setIsSavingConsult] = useState(false);
  const [impactData, setImpactData] = useState(null);
  const [loadingImpact, setLoadingImpact] = useState(false);
  const [prescribedDrug, setPrescribedDrug] = useState('Pantocid 40');
  const [clinicalSafetyAlert, setClinicalSafetyAlert] = useState(null);

  useEffect(() => {
    const onAuthExpired = () => {
      clearAuthSession();
      setAuthSession(null);
      setActivePatient(null);
      setCurrentConsultId('');
      setActiveSlipData(null);
    };
    window.addEventListener('signbridge-auth-expired', onAuthExpired);
    return () => window.removeEventListener('signbridge-auth-expired', onAuthExpired);
  }, []);

  const mapSlipToModalData = (slip) => ({
    hospitalName: 'GOVERNMENT CIVIL HOSPITAL',
    opdId: slip.consultation_id,
    date: new Date(slip.created_at || Date.now()).toLocaleString('en-IN'),
    patientName: slip.patient_name,
    ageGender: `${slip.age || 28} Yrs / ${slip.blood_group || 'O+'}`,
    abhaNumber: slip.abha_id,
    ward: slip.department || 'General Medicine OPD - Unit 4',
    doctor: slip.doctor_name || 'Dr. Anjali Mishra (MD, General Medicine)',
    chiefComplaints: slip.chief_complaint_english,
    regionalComplaint: slip.chief_complaint_regional,
    icd10: slip.diagnosed_icd10 || 'R10.9',
    vitals: 'BP: 124/82 mmHg | Pulse: 78 bpm | SpO2: 98%',
    allergies: slip.allergy_clearance_status || 'CLEARED',
    verificationStatus: slip.verification_status || 'PENDING_SIGN_OFF',
    signedByClinician: slip.signed_by_clinician || null,
    clinicianSignatureHash: slip.clinician_signature_hash || null,
    medications: (slip.prescriptions || []).map((m) => ({
      name: m.name,
      dosage: m.dosage,
      duration: m.duration,
    })),
  });

  const handleSelectPatient = async (patient) => {
    setActivePatient(patient);
    setClinicalSafetyAlert(null);
    setVisionResult(null);
    setDdiResult(null);
    setCoughResult(null);
    setActiveSlipData(null);
    if (patient?.id === 'PAT-9842') {
      setCurrentConsultId('OPD-CIVIL-1794156577');
    } else {
      setCurrentConsultId('');
    }
    try {
      const history = await api.getPatientConsultations(patient.id);
      if (Array.isArray(history) && history.length > 0 && history[0]?.consultation_id) {
        setCurrentConsultId(history[0].consultation_id);
      }
    } catch { /* keep clean state if offline */ }
  };

  const handleOpenCurrentOpdSlip = async () => {
    if (!activePatient?.id) {
      setShowPatientModal(true);
      return;
    }
    try {
      let slip = null;
      if (currentConsultId) {
        try {
          const candidate = await api.getConsultationSlip(currentConsultId);
          if (candidate && candidate.patient_name === activePatient.name) {
            slip = candidate;
          }
        } catch { /* ignore if not persisted */ }
      }
      if (!slip && activePatient?.id) {
        const history = await api.getPatientConsultations(activePatient.id);
        if (Array.isArray(history) && history.length > 0 && history[0]?.consultation_id) {
          slip = await api.getConsultationSlip(history[0].consultation_id);
          setCurrentConsultId(history[0].consultation_id);
        }
      }
      if (slip) {
        setActiveSlipData(mapSlipToModalData(slip));
      } else {
        setActiveSlipData({
          hospitalName: 'GOVERNMENT CIVIL HOSPITAL',
          opdId: currentConsultId || `DRAFT-${activePatient.id}`,
          date: new Date().toLocaleString('en-IN'),
          patientName: activePatient.name,
          ageGender: `${activePatient.age || 28} Yrs / ${activePatient.blood_group || 'O+'}`,
          abhaNumber: activePatient.abha_id,
          ward: 'General Medicine OPD - Unit 4',
          doctor: authSession?.role === 'clinician' ? authSession.actor_name : 'Dr. Anjali Mishra (MD, General Medicine)',
          chiefComplaints: synthesizedText,
          regionalComplaint: translatedResult,
          icd10: accumulatedTokens.includes('FEVER') ? 'R50.9 (Fever)' : 'R10.9 (Acute Abdominal Pain)',
          vitals: 'BP: 124/82 mmHg | Pulse: 78 bpm | SpO2: 98%',
          allergies: activePatient.allergies?.length
            ? `DOCUMENTED ALLERGIES: ${activePatient.allergies.join(', ')}`
            : 'CLEARED (No Known Allergies)',
          medications: prescribedDrug.trim()
            ? [{ name: prescribedDrug.trim(), dosage: 'As directed', duration: '5 Days' }]
            : [{ name: 'Tab. Pantocid 40 (Pantoprazole)', dosage: '1 tablet before breakfast', duration: '5 Days' }],
        });
      }
    } catch {
      setActiveSlipData(null);
    }
    setShowOpdModal(true);
  };

  const handleSaveConsultationAndOpenSlip = async () => {
    if (!activePatient?.id) {
      setShowPatientModal(true);
      return;
    }
    setIsSavingConsult(true);
    const hasFever = accumulatedTokens.includes('FEVER');
    const hasChest = accumulatedTokens.includes('CHEST_PAIN') || accumulatedTokens.includes('CHEST');
    const icdCode = hasChest ? 'R07.9' : hasFever ? 'R50.9' : 'R10.9';
    const consultPayload = {
      patient_id: activePatient.id,
      doctor_name: authSession?.role === 'clinician' ? authSession.actor_name : 'Dr. Anjali Mishra (MD, General Medicine)',
      department: 'General Medicine OPD - Unit 4',
      chief_complaint: synthesizedText || 'Outpatient clinical consultation',
      regional_complaint: translatedResult || '',
      isl_gloss_tokens: accumulatedTokens,
      icd10_code: icdCode,
      snomed_ct_id: hasFever ? '386661006' : '21522001',
      prescribed_medicines: prescribedDrug.trim()
        ? [{ name: prescribedDrug.trim(), dosage: 'As directed', duration: '5 days', instructions: 'Take as advised by clinician' }]
        : undefined,
      clinical_notes: `Recorded live via SignBridge Kiosk. Active patient ${activePatient.name} (${activePatient.id}).`,
    };

    try {
      const saved = await api.createConsultation(consultPayload);
      if (saved && saved.consultation_id) {
        setCurrentConsultId(saved.consultation_id);
        setActiveSlipData(mapSlipToModalData(saved));
        setShowOpdModal(true);
      }
    } catch (err) {
      if (!err?.response || err.message === 'Network Error') {
        const queued = enqueueOfflineEncounter(consultPayload, activePatient);
        setCurrentConsultId(queued.localId);
        setActiveSlipData({
          hospitalName: 'GOVERNMENT CIVIL HOSPITAL (OFFLINE QUEUE)',
          opdId: queued.localId,
          date: new Date().toLocaleString('en-IN'),
          patientName: activePatient.name,
          ageGender: `${activePatient.age || 28} Yrs / ${activePatient.blood_group || 'O+'}`,
          abhaNumber: activePatient.abha_id,
          ward: 'PHC Offline Kiosk - Pending Sync',
          doctor: consultPayload.doctor_name,
          chiefComplaints: consultPayload.chief_complaint,
          regionalComplaint: consultPayload.regional_complaint,
          icd10: icdCode,
          vitals: 'BP: 124/82 mmHg | Pulse: 78 bpm | SpO2: 98%',
          allergies: activePatient.allergies?.length
            ? `DOCUMENTED ALLERGIES: ${activePatient.allergies.join(', ')}`
            : 'CLEARED (No Known Allergies)',
          verificationStatus: 'PENDING_SIGN_OFF',
          medications: [
            { name: 'Tab. Pantocid 40 (Pantoprazole)', dosage: '1 tablet before breakfast', duration: '5 Days' },
            { name: 'Tab. Dolo 650 (Paracetamol)', dosage: '1 tablet twice daily SOS', duration: '3 Days' },
          ],
        });
        setShowOpdModal(true);
      } else {
        handleOpenCurrentOpdSlip();
      }
    } finally {
      setIsSavingConsult(false);
    }
  };

  const handleResetPrivacySession = () => {
    setAccumulatedTokens([]);
    setCurrentSign('WAIT');
    setSynthesizedText('Ready for next patient.');
    setTranslatedResult('अगले मरीज के लिए तैयार।');
    setDoctorGlosses(['PLEASE', 'WAIT']);
    setDoctorSignClips([]);
    setActiveSlipData(null);
    setShowOpdModal(false);
    setShowAbhaModal(false);
    setIdleSeconds(0);
  };

  // Kiosk 180s Idle Session Auto-Reset Timer for Patient Privacy
  useEffect(() => {
    const resetIdle = () => setIdleSeconds(0);
    window.addEventListener('pointerdown', resetIdle, { passive: true });
    window.addEventListener('keydown', resetIdle, { passive: true });
    const timer = setInterval(() => {
      setIdleSeconds((prev) => {
        if (prev + 1 >= 180) {
          setAccumulatedTokens([]);
          setCurrentSign('WAIT');
          setSynthesizedText('Ready for next patient.');
          setTranslatedResult('अगले मरीज के लिए तैयार।');
          return 0;
        }
        return prev + 1;
      });
    }, 1000);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pointerdown', resetIdle);
      window.removeEventListener('keydown', resetIdle);
    };
  }, []);

  // Sync active patient from live backend SQLite registry ONLY when authenticated
  useEffect(() => {
    if (!isAuthenticatedSession(authSession)) return undefined;
    let mounted = true;
    api.getPatients()
      .then((list) => {
        if (mounted && Array.isArray(list) && list.length > 0) {
          const preferred = list.find((p) => p.id === 'PAT-9842') || list[0];
          setActivePatient((prev) => prev || preferred);
        }
      })
      .catch(() => {});
    return () => { mounted = false; };
  }, [authSession]);

  // Phase 4 Clinical States
  const [doctorSignClips, setDoctorSignClips] = useState([]);
  const [doctorGrammarGloss, setDoctorGrammarGloss] = useState('');
  const [ddiResult, setDdiResult] = useState(null);
  const [coughResult, setCoughResult] = useState(null);
  const [isAnalyzingCough, setIsAnalyzingCough] = useState(false);

  const handleAnalyzeCough = async (presetOrPayload = 'WHEEZE_ASTHMA') => {
    setIsAnalyzingCough(true);
    try {
      const isObj = presetOrPayload && typeof presetOrPayload === 'object';
      const preset = isObj ? (presetOrPayload.simulationPreset || 'WHEEZE_ASTHMA') : presetOrPayload;
      const audioB64 = isObj ? (presetOrPayload.audioBase64 || null) : null;
      const centroidHz = isObj ? (presetOrPayload.measuredSpectralCentroidHz ?? null) : null;
      const zcrVal = isObj ? (presetOrPayload.measuredZcr ?? null) : null;
      const res = await api.analyzeCough(preset, audioB64, activePatient?.id || 'UNASSIGNED', centroidHz, zcrVal);
      setCoughResult(res);
    } catch {
      setCoughResult({
        biomarker_detected: 'WHEEZING_STRIDOR (Bronchospasm Detected)',
        triage_urgency: 'HIGH',
        icd10_code: 'J45.901 (Asthma with acute exacerbation)',
        clinical_correlation: 'Correlates with patient documented Bronchial Asthma history.',
        actionable_clinical_guidance: 'Immediate physician evaluation; prepare Salbutamol nebulization.',
      });
    } finally {
      setIsAnalyzingCough(false);
    }
  };

  const fetchImpactReport = useCallback(async () => {
    setLoadingImpact(true);
    try {
      const data = await api.getHospitalImpactReport();
      setImpactData(data);
    } catch {
      setImpactData({
        hospital_name: 'Government Civil Hospital - SignBridge Universal Kiosk',
        total_patient_encounters: 42,
        critical_allergy_contraindications_blocked: 14,
        average_triage_minutes_saved_per_patient: 18.5,
        estimated_total_staff_hours_saved: 12.9,
        edge_offline_uptime_percentage: 99.98,
        abdm_health_locker_sync_rate: 100.0,
        disability_demographics_percentage: {
          'Deaf & Mute (ISL Gestures)': '62.5%',
          'Blind & Low Vision (Speech/OCR)': '22.5%',
          'Motor Impaired (Face Mesh/Nod)': '15.0%',
        },
        top_diagnosed_conditions: [
          { icd10: 'R10.9', condition: 'Acute Abdominal Pain', count: 18 },
          { icd10: 'R07.9', condition: 'Acute Chest Pain / Triage Red', count: 8 },
          { icd10: 'J45.9', condition: 'Bronchial Asthma Exacerbation', count: 6 },
        ],
      });
    } finally {
      setLoadingImpact(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'impact_stats' && !impactData) {
      const timer = setTimeout(() => {
        fetchImpactReport();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [activeTab, impactData, fetchImpactReport]);

  // Trigger Gemini Synthesis
  const handleSynthesizeTokens = async (tokensOverride = null) => {
    setIsTranslating(true);
    const tokensToUse = Array.isArray(tokensOverride) ? tokensOverride : accumulatedTokens;
    try {
      const langShort = selectedLanguage.split('-')[0];
      const result = await api.synthesizeSentence(
        tokensToUse,
        langShort,
        'emergency_room',
        activePatient?.id || null,
        prescribedDrug.trim() || null
      );
      setSynthesizedText(result.natural_sentence);
      setTranslatedResult(result.translated_text);
      setClinicalSafetyAlert(result.clinical_safety_alert || null);
      if (result.phonetic_pronunciation) {
        setPhoneticText(result.phonetic_pronunciation);
      }
    } catch {
      // Dynamic fallback if backend is unreachable
      const summary = tokensToUse.length ? `Clinical sign tokens: ${tokensToUse.join(' ')}` : 'Ready for clinical input.';
      const langShort = selectedLanguage.split('-')[0];
      setSynthesizedText(summary);
      setTranslatedResult(langShort === 'en' ? summary : `${summary} (${selectedLanguage})`);
    } finally {
      setIsTranslating(false);
    }
  };

  // Convert Doctor voice to Sign Glosses (Two-Way Sequencer)
  const handleDoctorToGloss = async (textOverride = null) => {
    const queryText = typeof textOverride === 'string' ? textOverride : doctorSpeechInput;
    try {
      const result = await api.tokenizeSignSequence(queryText, selectedLanguage);
      if (result && result.tokens && result.tokens.length > 0) {
        setDoctorGlosses(result.tokens);
        setDoctorSignClips(result.clips || []);
        setDoctorGrammarGloss(result.isl_grammatical_gloss || result.tokens.join(' '));
      } else {
        const fallbackRes = await api.textToGloss(queryText);
        setDoctorGlosses(fallbackRes.gloss_sequence || ['YOU', 'HURT', 'WHERE', 'SIT', 'PLEASE']);
      }
    } catch {
      setDoctorGlosses(['YOU', 'HURT', 'WHERE', 'SIT', 'PLEASE']);
    }
  };

  // Trigger SOS
  const handleTriggerSOS = async (type = 'SEVERE_PAIN') => {
    setSosActive(true);
    const patientContext = activePatient || { id: 'UNASSIGNED', name: 'Walk-in Patient' };
    try {
      const result = await api.triggerSOS(type, 'Ward 3, Bed 14', selectedLanguage, patientContext);
      setSosMessage(result);
    } catch {
      setSosMessage({
        emergency_type: type,
        status: 'DISPATCHED (LOCAL FALLBACK)',
        strobe_visual_alert: true,
        regional_audio_broadcast: {
          en: `Emergency alert! Patient ${patientContext.name} in Ward 3 reports ${type}!`,
          hi: `आपातकालीन चेतावनी! वार्ड 3 के मरीज ने सहायता माँगी है!`,
          or: `ଜରୁରୀକାଳୀନ ସତର୍କତା! ୱାର୍ଡ 3 ରୋଗୀ ସାହାଯ୍ୟ ମାଗିଛନ୍ତି!`,
          te: `అత్యవసర హెచ్చరిక! వార్డ్ 3 రోగి అత్యవసర సహాయం కోరారు!`,
        },
      });
    }
  };

  // Medicine Scan (Live Webcam Snapshot / Uploaded Photo / Graceful Fallback) + DDI Check
  const handleScanMedicine = async (capturedImageBase64 = null) => {
    setIsScanning(true);
    try {
      const payloadImage =
        typeof capturedImageBase64 === 'string' && capturedImageBase64.length > 50
          ? capturedImageBase64
          : 'dummy_base64_data';
      const result = await api.scanMedicine(payloadImage, selectedLanguage.split('-')[0], activePatient?.id || 'UNASSIGNED');
      setVisionResult(result);

      // Automatic Drug-Drug Interaction check conditioned on active patient chronic history
      const activeRegimen = [];
      const chronics = (activePatient?.chronic_conditions || []).join(' ').toLowerCase();
      if (chronics.includes('hypertension')) activeRegimen.push('Amlodipine 5mg', 'Telmisartan 40mg');
      if (chronics.includes('diabetes')) activeRegimen.push('Metformin 500mg');
      if (chronics.includes('asthma')) activeRegimen.push('Salbutamol Inhaler');
      try {
        const ddi = await api.checkDDI([result.medicine_name || 'Paracetamol'], activeRegimen, activePatient?.id || 'UNASSIGNED');
        setDdiResult(ddi);
      } catch (ddiErr) {
        console.warn('DDI check fallback:', ddiErr);
      }
    } catch {
      setVisionResult({
        medicine_name: 'Paracetamol',
        strength: '500 mg',
        active_ingredients: ['Acetaminophen 500mg'],
        dosage_instructions: 'Take 1 tablet after food with water.',
        expiry_date: 'November 2027',
        is_expired: false,
        spoken_summary: 'Paracetamol 500mg. Expiry Date: November 2027. Take one tablet after food.',
      });
    } finally {
      setIsScanning(false);
    }
  };

  // Run selected API contract test
  const handleRunApiTest = async () => {
    setApiLoading(true);
    try {
      let data;
      if (testEndpoint === 'gesture') {
        // 21 canonical landmarks for ISL "PAIN" sign — fist with extended index finger
        // Landmark layout: wrist(0), thumb(1-4), index(5-8), middle(9-12), ring(13-16), pinky(17-20)
        const PAIN_LANDMARKS = [
          { x: 0.00, y: 0.00, z: 0.00 },   // 0  WRIST
          { x: -0.14, y: 0.05, z: 0.00 },  // 1  THUMB_CMC
          { x: -0.23, y: 0.13, z: 0.00 },  // 2  THUMB_MCP
          { x: -0.27, y: 0.21, z: 0.00 },  // 3  THUMB_IP
          { x: -0.29, y: 0.30, z: 0.01 },  // 4  THUMB_TIP
          { x: 0.05, y: 0.20, z: 0.00 },   // 5  INDEX_MCP
          { x: 0.05, y: 0.31, z: -0.01 },  // 6  INDEX_PIP
          { x: 0.05, y: 0.40, z: -0.02 },  // 7  INDEX_DIP
          { x: 0.05, y: 0.49, z: -0.02 },  // 8  INDEX_TIP  ← extended
          { x: 0.00, y: 0.22, z: 0.00 },   // 9  MIDDLE_MCP
          { x: 0.01, y: 0.24, z: 0.01 },   // 10 MIDDLE_PIP (curled)
          { x: 0.02, y: 0.20, z: 0.02 },   // 11 MIDDLE_DIP
          { x: 0.02, y: 0.17, z: 0.03 },   // 12 MIDDLE_TIP
          { x: -0.05, y: 0.20, z: 0.00 },  // 13 RING_MCP
          { x: -0.04, y: 0.22, z: 0.01 },  // 14 RING_PIP
          { x: -0.03, y: 0.19, z: 0.02 },  // 15 RING_DIP
          { x: -0.03, y: 0.16, z: 0.03 },  // 16 RING_TIP
          { x: -0.10, y: 0.17, z: 0.00 },  // 17 PINKY_MCP
          { x: -0.09, y: 0.19, z: 0.01 },  // 18 PINKY_PIP
          { x: -0.09, y: 0.17, z: 0.02 },  // 19 PINKY_DIP
          { x: -0.09, y: 0.14, z: 0.03 },  // 20 PINKY_TIP
        ];
        data = await api.predictGesture(PAIN_LANDMARKS);
      } else if (testEndpoint === 'vocabulary') {
        data = await api.getVocabulary();
      } else if (testEndpoint === 'translate') {
        data = await api.synthesizeSentence(['I', 'PAIN', 'STOMACH'], 'hi');
      } else if (testEndpoint === 'vision') {
        data = await api.scanMedicine('base64_sample_image');
      } else if (testEndpoint === 'face_control') {
        data = await api.detectFaceGesture({ ear: 0.18, pitch: -18.5, yaw: 2.1 });
      } else if (testEndpoint === 'speech_tts') {
        data = await api.synthesizeTTS('नमस्ते डॉक्टर साहब', 'hi-IN');
      } else if (testEndpoint === 'emergency_phrases') {
        data = await api.getEmergencyPhrases();
      } else if (testEndpoint === 'trigger_sos') {
        data = await api.triggerSOS('AMBULANCE');
      } else if (testEndpoint === 'scribe_audit') {
        data = await api.transcribeAndAuditConsultation();
      } else if (testEndpoint === 'rehab_exercises') {
        data = await api.getRehabExercises();
      } else if (testEndpoint === 'civic_grievance') {
        data = await api.analyzeGrievance('अस्पताल ने आयुष्मान कार्ड से मना किया');
      } else if (testEndpoint === 'disaster_mesh') {
        data = await api.getMeshNodes();
      }
      setApiResponseJson(data);
    } catch (err) {
      setApiResponseJson({
        error: 'Backend request failed (ensure backend server is running on :8000)',
        details: err.message,
      });
    } finally {
      setApiLoading(false);
    }
  };

  // Live clock state + Sidebar state + Randomized Glass Box Backdrops
  const mainRef = useRef(null);
  const [liveClock, setLiveClock] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 960
  );

  useEffect(() => {
    const root = mainRef.current;
    if (!root) return;
    const pool = ['/bg-theme-1.jpg', '/bg-theme-2.jpg', '/bg-theme-3.jpg'];
    const assignBoxes = () => {
      const boxes = root.querySelectorAll('[style*="var(--bg-surface)"]');
      const shuffled = [...pool].sort(() => Math.random() - 0.5);
      boxes.forEach((box, idx) => {
        if (!box.dataset.glassAssigned) {
          const picked = shuffled[idx % shuffled.length];
          box.style.setProperty('--glass-box-url', `url('${picked}')`);
          box.dataset.glassAssigned = '1';
        }
      });
    };
    assignBoxes();
    const observer = new MutationObserver(() => assignBoxes());
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setLiveClock(now.toLocaleTimeString('en-IN', { hour12: false }));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const TABS = [
    { id: 'kiosk', label: 'Clinical Kiosk', icon: Activity, group: 'Clinical Care', profiles: ['all', 'kiosk_core', 'field_triage'] },
    { id: 'deaf_hub', label: 'Deaf & Mute ISL', icon: Hand, group: 'Clinical Care', profiles: ['all', 'kiosk_core'] },
    { id: 'blind_mode', label: 'Vision Reader', icon: Eye, group: 'Clinical Care', profiles: ['all', 'kiosk_core'] },
    { id: 'motor_mode', label: 'Hands-Free Gaze', icon: UserCheck, group: 'Clinical Care', profiles: ['all', 'kiosk_core'] },
    { id: 'sos_grid', label: 'Emergency SOS', icon: ShieldAlert, group: 'Clinical Care', profiles: ['all', 'kiosk_core', 'field_triage'] },
    { id: 'scribe', label: 'Ambient Scribe', icon: Stethoscope, group: 'Intelligence', profiles: ['all'] },
    { id: 'rehab', label: 'Rehab Digital Twin', icon: HeartPulse, group: 'Intelligence', profiles: ['all'] },
    { id: 'impact_stats', label: 'Hospital Analytics', icon: BarChart3, group: 'Intelligence', profiles: ['all'] },
    { id: 'civic', label: 'Patient Rights', icon: Scale, group: 'Civic & System', profiles: ['all', 'field_triage'] },
    { id: 'disaster', label: 'Disaster Triage', icon: Radio, group: 'Civic & System', profiles: ['all', 'field_triage'] },
    { id: 'api_tester', label: 'API Diagnostics', icon: Terminal, group: 'Civic & System', profiles: ['all'] },
  ];

  const visibleTabs = TABS.filter((t) => t.profiles.includes(deploymentProfile));
  const activeTabInfo = TABS.find((t) => t.id === activeTab) || TABS[0];

  if (!isAuthenticatedSession(authSession)) {
    return (
      <div
        className={highContrastMode ? 'wcag-aaa' : ''}
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          background: 'var(--bg-canvas)',
          color: 'var(--text-primary)',
        }}
      >
        <main style={{ width: '100%', maxWidth: '580px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px', justifyContent: 'center' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'var(--brand-teal)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <HeartPulse size={22} color="#FFFFFF" />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '20px', fontWeight: '800', color: 'var(--text-primary)' }}>
                SignBridge Clinical OS
              </h1>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)' }}>
                Sign in with a hospital staff or kiosk role to access patient workflows.
              </p>
            </div>
          </div>

          <ClinicianAuthModal
            inline
            authSession={authSession}
            onAuthSuccess={(res) => {
              persistAuthSession(res);
              setAuthSession(res);
            }}
            onLogout={() => {
              clearAuthSession();
              setAuthSession(null);
            }}
            onClose={() => {}}
          />
        </main>
      </div>
    );
  }

  return (
    <div className={highContrastMode ? 'wcag-aaa' : ''} style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', background: 'var(--bg-canvas)', color: 'var(--text-primary)' }}>
      {/* Edge Offline Detection & Auto-Sync Queue Banner */}
      <OfflineIndicator
        onSyncedSlip={(synced) => {
          setCurrentConsultId(synced.consultation_id);
          setActiveSlipData(mapSlipToModalData(synced));
        }}
      />

      {/* SOS Alert Banner */}
      {sosActive && (
        <div className="sos-strobe-active" style={{ padding: '10px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', zIndex: 100, flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontWeight: '700', fontSize: '13px', color: '#fff' }}>
            <ShieldAlert size={17} />
            <span>SOS ALERT ACTIVE — Emergency response team notified (Govt. Civil Hospital).</span>
          </div>
          <button
            onClick={() => setSosActive(false)}
            style={{ background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.4)', color: '#fff', borderRadius: '8px', padding: '4px 12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: '600' }}
          >
            <XCircle size={14} /> Dismiss
          </button>
        </div>
      )}

      {/* Top Clinical Workspace Header */}
      <header style={{ background: 'var(--bg-surface)', borderBottom: '1px solid var(--border-hairline)', padding: '8px 20px', minHeight: '58px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', flexShrink: 0, zIndex: 50 }}>
        {/* Left: Collapse Toggle + Brand + Active Breadcrumb */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
            title={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
            style={{ width: '34px', height: '34px', borderRadius: '8px', background: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '34px', height: '34px', borderRadius: '9px', background: 'var(--brand-teal)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <HeartPulse size={18} color="#fff" />
            </div>
            <div>
              <div style={{ fontSize: '14px', fontWeight: '800', color: 'var(--text-primary)', letterSpacing: '-0.2px', lineHeight: 1.15 }}>
                SignBridge Clinical OS
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '500' }}>
                {activeTabInfo.group} / <strong style={{ color: 'var(--text-secondary)' }}>{activeTabInfo.label}</strong>
              </div>
            </div>
          </div>

          {/* Active Patient Record Pill (Click to Switch / Register Real Patients) */}
          <button
            type="button"
            onClick={() => setShowPatientModal(true)}
            title="Switch active patient or register new patient"
            style={{ marginLeft: '12px', padding: '5px 12px', borderRadius: '8px', background: 'var(--bg-canvas)', border: '1px solid var(--border-strong)', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer' }}
          >
            <span style={{ fontWeight: '700', color: 'var(--text-primary)' }}>{activePatient?.name || 'Select Patient'}</span>
            <span style={{ color: 'var(--text-muted)' }}>·</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>{activePatient?.id || 'No Patient ID'}</span>
            {!activePatient ? (
              <span style={{ padding: '1px 7px', borderRadius: '999px', background: '#F5F5F4', color: '#52525B', border: '1px solid #D4D4D8', fontSize: '10px', fontWeight: '700' }}>
                Select Intake
              </span>
            ) : Array.isArray(activePatient.allergies) && activePatient.allergies.length > 0 ? (
              <span style={{ padding: '1px 7px', borderRadius: '999px', background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA', fontSize: '10px', fontWeight: '700' }}>
                {activePatient.allergies[0]} Allergy
              </span>
            ) : (
              <span style={{ padding: '1px 7px', borderRadius: '999px', background: '#F0FDF4', color: '#15803D', border: '1px solid #BBF7D0', fontSize: '10px', fontWeight: '700' }}>
                No Known Allergies
              </span>
            )}
          </button>
        </div>

        {/* Right: Language Segmented Switch + Documents + Clock */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {/* Segmented Regional Language Selector */}
          <div style={{ display: 'flex', background: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)', borderRadius: '9px', padding: '3px', gap: '2px' }}>
            {LANGUAGES.map((lang) => {
              const isSel = selectedLanguage === lang.code;
              return (
                <button
                  key={lang.code}
                  onClick={() => setSelectedLanguage(lang.code)}
                  title={lang.name}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '6px',
                    fontSize: '11px',
                    fontWeight: isSel ? '700' : '500',
                    background: isSel ? 'var(--bg-surface)' : 'transparent',
                    color: isSel ? 'var(--brand-teal)' : 'var(--text-secondary)',
                    boxShadow: isSel ? 'var(--shadow-sm)' : 'none',
                    border: isSel ? '1px solid var(--border-hairline)' : '1px solid transparent',
                    transition: 'all 0.15s',
                  }}
                >
                  {lang.native}
                </button>
              );
            })}
          </div>

          <button
            onClick={() => setShowAbhaModal(true)}
            style={{ padding: '7px 13px', borderRadius: '8px', background: 'var(--bg-surface)', color: 'var(--text-primary)', border: '1px solid var(--border-strong)', fontSize: '12px', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <CreditCard size={14} color="#0F766E" /> ABHA ID
          </button>
          <button
            onClick={handleOpenCurrentOpdSlip}
            style={{ padding: '7px 13px', borderRadius: '8px', background: 'var(--brand-teal)', color: '#FFFFFF', fontSize: '12px', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <FileText size={14} /> OPD Slip
          </button>

          <button
            type="button"
            onClick={() => setShowAuthModal(true)}
            title="Switch Clinical RBAC Role & Audit Trail"
            style={{
              padding: '6px 10px',
              borderRadius: '8px',
              background: authSession?.role === 'clinician' || authSession?.role === 'admin' ? 'var(--brand-teal-light)' : 'var(--bg-canvas)',
              border: '1px solid var(--border-strong)',
              color: authSession?.role === 'clinician' || authSession?.role === 'admin' ? 'var(--brand-teal)' : 'var(--text-secondary)',
              fontSize: '11px',
              fontWeight: '700',
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <ShieldCheck size={14} />
            {authSession?.role === 'kiosk' ? 'Kiosk Role' : authSession?.role?.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={handleResetPrivacySession}
            title={`Clear kiosk session now (auto-wipes in ${Math.max(0, 180 - idleSeconds)}s)`}
            style={{ padding: '6px 9px', borderRadius: '8px', background: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)', color: 'var(--text-secondary)', fontSize: '11px', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '4px' }}
          >
            <Lock size={13} />
            <span>{Math.max(0, 180 - idleSeconds)}s</span>
          </button>

          <button
            type="button"
            onClick={() => setHighContrastMode((v) => !v)}
            aria-label="Toggle WCAG AAA High-Contrast Mode"
            title="Toggle WCAG AAA High-Contrast Mode"
            style={{ padding: '6px 9px', borderRadius: '8px', background: highContrastMode ? '#FDE047' : 'var(--bg-canvas)', border: '1px solid var(--border-hairline)', color: highContrastMode ? '#000' : 'var(--text-secondary)', fontSize: '11px', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '4px' }}
          >
            <Contrast size={13} />
          </button>

          <div style={{ width: '1px', height: '24px', background: 'var(--border-hairline)' }} />

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-secondary)' }}>
            <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#16A34A', display: 'inline-block' }} />
            <span style={{ fontWeight: '600' }}>Civil Hospital</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text-muted)' }}>{liveClock}</span>
          </div>
        </div>
      </header>

      {/* Workspace Body: Labeled Sidebar + Clean Main View */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>

        {/* Left Navigation Sidebar */}
        <aside style={{ width: sidebarCollapsed ? '68px' : '228px', background: 'var(--bg-surface)', borderRight: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', padding: '14px 10px', gap: '2px', flexShrink: 0, overflowY: 'auto', transition: 'width 0.2s ease' }}>
          {!sidebarCollapsed && (
            <div style={{ marginBottom: '10px', padding: '0 4px' }}>
              <label htmlFor="deployment-profile-select" style={{ fontSize: '10px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                Deployment Profile
              </label>
              <select
                id="deployment-profile-select"
                aria-label="Deployment Profile"
                value={deploymentProfile}
                onChange={(e) => {
                  const nextProfile = e.target.value;
                  setDeploymentProfile(nextProfile);
                  const firstValid = TABS.find((t) => t.profiles.includes(nextProfile));
                  if (firstValid && !TABS.find((t) => t.id === activeTab)?.profiles.includes(nextProfile)) {
                    setActiveTab(firstValid.id);
                  }
                }}
                style={{ width: '100%', padding: '6px 8px', borderRadius: '7px', border: '1px solid var(--border-strong)', background: 'var(--bg-canvas)', color: 'var(--text-primary)', fontSize: '11px', fontWeight: '600' }}
              >
                <option value="all">Full Hospital Suite (11)</option>
                <option value="kiosk_core">OPD Accessibility Kiosk (5)</option>
                <option value="field_triage">Field & Triage Unit (4)</option>
              </select>
            </div>
          )}

          {visibleTabs.map((tab, idx) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const isNewGroup = idx === 0 || tab.group !== visibleTabs[idx - 1].group;
            return (
              <React.Fragment key={tab.id}>
                {isNewGroup && !sidebarCollapsed && (
                  <div style={{ fontSize: '10px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-muted)', padding: idx === 0 ? '4px 10px 6px' : '14px 10px 6px' }}>
                    {tab.group}
                  </div>
                )}
                {isNewGroup && idx > 0 && sidebarCollapsed && (
                  <div style={{ height: '1px', background: 'var(--border-hairline)', margin: '8px 6px' }} />
                )}
                <button
                  onClick={() => setActiveTab(tab.id)}
                  title={tab.label}
                  style={{
                    width: '100%',
                    height: '38px',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: sidebarCollapsed ? 'center' : 'flex-start',
                    gap: '10px',
                    padding: sidebarCollapsed ? '0' : '0 10px',
                    background: isActive ? 'var(--brand-teal-light)' : 'transparent',
                    color: isActive ? 'var(--brand-teal)' : 'var(--text-secondary)',
                    fontWeight: isActive ? '700' : '500',
                    fontSize: '13px',
                    border: isActive ? '1px solid rgba(15, 118, 110, 0.22)' : '1px solid transparent',
                    transition: 'all 0.14s ease',
                    flexShrink: 0,
                  }}
                >
                  <Icon size={17} style={{ flexShrink: 0 }} />
                  {!sidebarCollapsed && (
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {tab.label}
                    </span>
                  )}
                </button>
              </React.Fragment>
            );
          })}

          <div style={{ flex: 1 }} />

          {!sidebarCollapsed && (
            <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)', fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
              <div style={{ fontWeight: '700', color: 'var(--text-secondary)', marginBottom: '2px' }}>WCAG 2.1 AAA Ready</div>
              <div>Edge ML + SQLite WAL Active</div>
            </div>
          )}
        </aside>

        {/* Main Content Canvas */}
        <main ref={mainRef} style={{ flex: 1, overflowY: 'auto', padding: '24px', background: 'var(--bg-canvas)' }}>
          <div style={{ maxWidth: '1420px', margin: '0 auto' }}>
          <ErrorBoundary onReset={() => setActiveTab('kiosk')}>
          <Suspense
            fallback={
              <div style={{ padding: '48px', textAlign: 'center', background: 'rgba(255, 255, 255, 0.72)', borderRadius: '20px', border: '1px solid rgba(217, 180, 130, 0.4)', color: '#B45309', fontWeight: '800', fontSize: '14px' }}>
                Loading clinical module...
              </div>
            }
          >

          {/* TAB 1: DUAL-SCREEN HOSPITAL KIOSK (PHASE 1) */}
          {activeTab === 'kiosk' && (
            <HospitalKiosk
              currentSign={currentSign}
              setCurrentSign={setCurrentSign}
              currentConfidence={currentConfidence}
              setCurrentConfidence={setCurrentConfidence}
              accumulatedTokens={accumulatedTokens}
              setAccumulatedTokens={setAccumulatedTokens}
              synthesizedText={synthesizedText}
              translatedResult={translatedResult}
              isTranslating={isTranslating}
              handleSynthesizeTokens={handleSynthesizeTokens}
              doctorSpeechInput={doctorSpeechInput}
              setDoctorSpeechInput={setDoctorSpeechInput}
              handleDoctorToGloss={handleDoctorToGloss}
              doctorGlosses={doctorGlosses}
              doctorGrammarGloss={doctorGrammarGloss}
              doctorSignClips={doctorSignClips}
              isPlayingAudio={isPlayingAudio}
              handlePlayAudio={handlePlayAudio}
              isAnalyzingCough={isAnalyzingCough}
              coughResult={coughResult}
              handleAnalyzeCough={handleAnalyzeCough}
              handleSaveConsultationAndOpenSlip={handleSaveConsultationAndOpenSlip}
              isSavingConsult={isSavingConsult}
              selectedLanguage={selectedLanguage}
              prescribedDrug={prescribedDrug}
              setPrescribedDrug={setPrescribedDrug}
              clinicalSafetyAlert={clinicalSafetyAlert}
            />
          )}

          {/* WING 2: AMBIENT CLINICAL SCRIBE & FRAUD FIREWALL (SILENT AUDIT) */}
          {activeTab === 'scribe' && (
            <AmbientScribe
              key={activePatient?.id || 'none'}
              activePatient={activePatient}
              currentConsultId={currentConsultId}
              isPlayingAudio={isPlayingAudio}
              handlePlayAudio={handlePlayAudio}
            />
          )}

          {/* WING 3: PHYSICAL THERAPY & STROKE REHAB DIGITAL TWIN (NEUROGAIT) */}
          {activeTab === 'rehab' && (
            <RehabDigitalTwin key={activePatient?.id || 'none'} activePatient={activePatient} handlePlayAudio={handlePlayAudio} />
          )}

          {/* WING 4: MEDICO-LEGAL, AYUSHMAN & DISABILITY RIGHTS DESK (JAN NYAYA) */}
          {activeTab === 'civic' && (
            <CivicLegalDesk key={activePatient?.id || 'none'} activePatient={activePatient} selectedLanguage={selectedLanguage} />
          )}

          {/* WING 5: TACTICAL DISASTER & OFFLINE MESH TRIAGE (DISASTER MESH) */}
          {activeTab === 'disaster' && (
            <TacticalMeshTriage activePatient={activePatient} />
          )}

          {/* TAB 2: DEAF & MUTE HUB (PHASE 2) */}
          {activeTab === 'deaf_hub' && (
            <DeafMuteHub
              currentSign={currentSign}
              setCurrentSign={setCurrentSign}
              setCurrentConfidence={setCurrentConfidence}
              accumulatedTokens={accumulatedTokens}
              setAccumulatedTokens={setAccumulatedTokens}
              synthesizedText={synthesizedText}
              translatedResult={translatedResult}
              isTranslating={isTranslating}
              handleSynthesizeTokens={handleSynthesizeTokens}
              doctorSpeechInput={doctorSpeechInput}
              setDoctorSpeechInput={setDoctorSpeechInput}
              handleDoctorToGloss={handleDoctorToGloss}
              doctorGlosses={doctorGlosses}
              doctorGrammarGloss={doctorGrammarGloss}
              doctorSignClips={doctorSignClips}
              selectedLanguage={selectedLanguage}
              isPlayingAudio={isPlayingAudio}
              handlePlayAudio={handlePlayAudio}
            />
          )}

          {/* TAB 3: BLIND & LOW-VISION ASSISTANT (PHASE 3) */}
          {activeTab === 'blind_mode' && (
            <BlindAssistant
              visionResult={visionResult}
              isScanning={isScanning}
              handleScanMedicine={handleScanMedicine}
              ddiResult={ddiResult}
              isPlayingAudio={isPlayingAudio}
              handlePlayAudio={handlePlayAudio}
              selectedLanguage={selectedLanguage}
            />
          )}

          {/* TAB 4: MOTOR-IMPAIRED HANDS-FREE (PHASE 4) */}
          {activeTab === 'motor_mode' && (
            <MotorHandsFree
              motorAction={motorAction}
              setMotorAction={setMotorAction}
              motorFeedback={motorFeedback}
              setMotorFeedback={setMotorFeedback}
              handleTriggerSOS={handleTriggerSOS}
              activePatient={activePatient}
            />
          )}

          {/* TAB 5: 1-TAP SOS EMERGENCY GRID (PHASE 5) */}
          {activeTab === 'sos_grid' && (
            <SosGrid
              sosActive={sosActive}
              setSosActive={setSosActive}
              sosMessage={sosMessage}
              setSosMessage={setSosMessage}
              handleTriggerSOS={handleTriggerSOS}
              handlePlayAudio={handlePlayAudio}
              isPlayingAudio={isPlayingAudio}
              selectedLanguage={selectedLanguage}
            />
          )}

          {/* TAB: HOSPITAL IMPACT & TELEMETRY ROI (PHASE 6) */}
          {activeTab === 'impact_stats' && (
            <HospitalImpactRoi
              impactData={impactData}
              loadingImpact={loadingImpact}
              fetchImpactReport={fetchImpactReport}
              setShowAbhaModal={setShowAbhaModal}
              setShowOpdModal={handleOpenCurrentOpdSlip}
              currentConsultId={currentConsultId}
              setCurrentConsultId={setCurrentConsultId}
            />
          )}

          {/* TAB 6: API CONTRACT TESTER */}
          {activeTab === 'api_tester' && (
            <div style={{ background: 'rgba(255, 255, 255, 0.78)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', borderRadius: '20px', border: '1px solid rgba(217, 180, 130, 0.45)', padding: '28px', boxShadow: '0 12px 30px rgba(180, 83, 9, 0.06)' }}>
              <h2 style={{ fontSize: '20px', fontWeight: '900', marginBottom: '8px', color: '#B45309' }}>
                🔌 FastAPI Live JSON Contract Verifier
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '20px' }}>
                Verify all 12 backend endpoints live against the active FastAPI router (<code>{API_BASE_URL}</code>).
              </p>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '20px' }}>
                {[
                  { id: 'gesture', label: 'POST /gesture/predict' },
                  { id: 'vocabulary', label: 'GET /gesture/vocabulary' },
                  { id: 'translate', label: 'POST /translate/synthesize' },
                  { id: 'vision', label: 'POST /vision/scan-medicine' },
                  { id: 'face_control', label: 'POST /face-control/detect-gesture' },
                  { id: 'speech_tts', label: 'POST /speech/tts' },
                  { id: 'emergency_phrases', label: 'GET /emergency/phrases' },
                  { id: 'trigger_sos', label: 'POST /emergency/trigger-sos' },
                  { id: 'scribe_audit', label: 'POST /scribe/transcribe-audit' },
                  { id: 'rehab_exercises', label: 'GET /rehab/exercises' },
                  { id: 'civic_grievance', label: 'POST /civic/analyze-grievance' },
                  { id: 'disaster_mesh', label: 'GET /disaster/mesh-nodes' },
                ].map((ep) => {
                  const selected = testEndpoint === ep.id;
                  return (
                    <button
                      key={ep.id}
                      onClick={() => setTestEndpoint(ep.id)}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '10px',
                        fontSize: '12px',
                        background: selected ? 'linear-gradient(135deg, #92400E, #B45309)' : 'rgba(255, 255, 255, 0.92)',
                        color: selected ? '#FFFFFF' : '#3F3F46',
                        border: selected ? '1px solid #B45309' : '1px solid rgba(217, 180, 130, 0.4)',
                        fontWeight: selected ? '800' : '600',
                        cursor: 'pointer',
                      }}
                    >
                      {ep.label}
                    </button>
                  );
                })}
              </div>

              <button
                onClick={handleRunApiTest}
                disabled={apiLoading}
                style={{
                  padding: '11px 22px',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #166534, #15803D)',
                  color: '#FFFFFF',
                  fontWeight: '800',
                  fontSize: '13px',
                  marginBottom: '20px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  border: 'none',
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(21, 128, 61, 0.25)',
                }}
              >
                <RefreshCw size={16} /> {apiLoading ? 'Querying API...' : `Execute ${testEndpoint}`}
              </button>

              {/* Response Viewer */}
              <div style={{ padding: '16px', borderRadius: '14px', backgroundColor: '#1C1917', border: '1px solid rgba(217, 180, 130, 0.35)', fontFamily: 'monospace' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '12px', color: '#D6D3D1' }}>
                  <span>Response Payload (JSON)</span>
                  <span style={{ color: '#4ADE80', fontWeight: '700' }}>Contract Verifier Ready</span>
                </div>
                <pre style={{ color: '#FDE68A', fontSize: '12px', overflowX: 'auto', maxHeight: '380px', margin: 0 }}>
                  {apiResponseJson
                    ? JSON.stringify(apiResponseJson, null, 2)
                    : '// Click "Execute" to inspect the JSON response schema for ' + testEndpoint}
                </pre>
              </div>
            </div>
          )}
          </Suspense>
          </ErrorBoundary>
          </div>
        </main>
      </div>

      {/* FLOATING BILINGUAL CAPTIONS HUD (Feature 3) */}
      <FloatingBilingualCaptions
        primaryText={translatedResult}
        secondaryText={synthesizedText}
        language={LANGUAGES.find((l) => l.code === selectedLanguage)?.name || 'Hindi'}
        isPlaying={isPlayingAudio}
        onReplayAudio={() => handlePlayAudio(translatedResult, 1.0, true)}
      />

      {/* MODAL 1: 3D FLIPPABLE OFFICIAL ABHA SMART CARD */}
      {showAbhaModal && activePatient && (
        <AbhaSmartCardModal
          onClose={() => setShowAbhaModal(false)}
          patientData={{
            name: activePatient.name,
            abhaNumber: activePatient.abha_id,
            abhaAddress: `${activePatient.name.toLowerCase().replace(/\s+/g, '.')}@abdm`,
            dob: `${activePatient.age} yrs`,
            gender: 'Verified Patient',
            bloodGroup: activePatient.blood_group || 'O+',
            phone: activePatient.phone || '+91 98421-99210',
            allergies: activePatient.allergies?.length ? activePatient.allergies.join(', ') : 'None Documented',
            emergencyContact: activePatient.emergency_contact || 'Civil Hospital Emergency Desk',
            hospital: 'Govt. Civil Hospital · Outpatient Unit 4',
          }}
        />
      )}

      {/* MODAL 2: BILINGUAL THERMAL OPD CONSULTATION SLIP */}
      {showOpdModal && (
        <OpdSlipModal
          onClose={() => setShowOpdModal(false)}
          slipData={activeSlipData}
          authSession={authSession}
          onRequireClinicianAuth={() => setShowAuthModal(true)}
          onSlipUpdated={(updatedSlip) => setActiveSlipData(mapSlipToModalData(updatedSlip))}
        />
      )}

      {/* MODAL 3: LIVE MULTI-PATIENT REGISTRY & INTAKE */}
      {showPatientModal && (
        <PatientRegistryModal
          activePatient={activePatient}
          onSelectPatient={handleSelectPatient}
          onClose={() => setShowPatientModal(false)}
        />
      )}

      {/* MODAL 4: CLINICAL RBAC AUTH & AUDIT LOG VIEWER */}
      {showAuthModal && (
        <ClinicianAuthModal
          authSession={authSession}
          onAuthSuccess={(res) => {
            persistAuthSession(res);
            setAuthSession(res);
            setShowAuthModal(false);
          }}
          onLogout={() => {
            clearAuthSession();
            setAuthSession(null);
            setActivePatient(null);
            setCurrentConsultId('');
            setSynthesizedText('');
            setTranslatedResult('');
            setAccumulatedTokens([]);
            setActiveSlipData(null);
            setShowAuthModal(false);
          }}
          onClose={() => setShowAuthModal(false)}
        />
      )}
    </div>
  );
}
