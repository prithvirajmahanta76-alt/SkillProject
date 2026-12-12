import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  Mic,
  MicOff,
  ShieldCheck,
  ShieldAlert,
  FileCheck2,
  Volume2,
  VolumeX,
  Stethoscope,
  CheckCircle2,
  Activity,
  RefreshCw,
} from 'lucide-react';
import api from '../services/api';
import { blobToDataUri } from '../services/audioPlayer';

const DEFAULT_TRANSCRIPT =
  "Doctor: Where is the pain located? Patient: Severe stomach pain since two days with nausea after meals. Doctor: Let's prescribe Pantoprazole 40mg before breakfast and Drotikind-M for spasm. Avoid Amoxicillin due to penicillin allergy.";

const DEFAULT_CANDIDATE_DRUGS = 'Pantocid 40, Drotikind-M, Amoxicillin 500mg';

const INITIAL_AUDIT = {
  consultation_id: 'OPD-CIVIL-1794156577',
  patient_id: 'PAT-9842',
  doctor_name: 'Dr. Anjali Mishra',
  soap_subjective:
    'Chief complaints extracted from ambient speech: Acute Gastritis / Abdominal Pain, Nausea & GI Upset.',
  soap_objective:
    'Observed vitals: BP 124/82 mmHg, HR 76 bpm, SpO2 98% RA. Clinical findings aligned with spoken physical exam dialogue.',
  soap_assessment:
    'Acute gastritis with functional dyspepsia (ICD-10 R10.9). Documented Penicillin sensitivity flagged (ICD-10 Z88.0).',
  soap_plan:
    '1. Pantocid 40 — Verified in spoken consultation (@00:38).\n2. Drotikind-M — Verified in spoken consultation (@00:46).',
  verified_drugs: [
    {
      drug: 'Pantocid 40',
      spoken_timestamp: '00:38',
      confidence: 0.98,
      status: 'VERIFIED_SPOKEN',
      reason: "Verbatim acoustic match ('pantoprazole') confirmed in spoken consultation.",
    },
    {
      drug: 'Drotikind-M',
      spoken_timestamp: '00:46',
      confidence: 0.98,
      status: 'VERIFIED_SPOKEN',
      reason: "Verbatim acoustic match ('drotikind') confirmed in spoken consultation.",
    },
  ],
  flagged_drugs: [
    {
      drug: 'Amoxicillin 500mg',
      spoken_timestamp: '00:52',
      confidence: 0.99,
      status: 'CONTRAINDICATED_ALLERGY',
      reason: "Contraindication / avoidance context detected near 'amoxicillin' in transcript.",
    },
  ],
  audit_score: 66.7,
  hallucination_detected: true,
  audit_verdict: 'SAFETY WARNING: 1 unverified/contraindicated drug(s) intercepted by firewall.',
  verification_hash: 'SB-AUDIT-98F4A21C00',
  created_at: new Date().toISOString(),
};

export default function AmbientScribe({
  activePatient = null,
  currentConsultId = 'OPD-CIVIL-1794156577',
  isPlayingAudio,
  handlePlayAudio,
}) {
  const activePatientId = activePatient?.id || 'PAT-9842';
  const [isRecording, setIsRecording] = useState(false);
  const [isAuditing, setIsAuditing] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState(DEFAULT_TRANSCRIPT);
  const [candidateDrugsInput, setCandidateDrugsInput] = useState(DEFAULT_CANDIDATE_DRUGS);
  const [micBars, setMicBars] = useState(() => new Array(18).fill(18));
  const [speechStatus, setSpeechStatus] = useState('Web Speech STT + Real Mic Analyser Ready');
  const [auditData, setAuditData] = useState(INITIAL_AUDIT);
  const activeConsultId = currentConsultId || `OPD-${activePatientId}`;
  const selectedConsultId = activeConsultId;
  const [activeTab, setActiveTab] = useState('soap');

  useEffect(() => {
    if (!currentConsultId || currentConsultId.startsWith('DRAFT-') || currentConsultId.startsWith('OFFLINE-')) {
      return undefined;
    }
    let active = true;
    api.getAmbientNotes(selectedConsultId)
      .then((res) => {
        if (!active || !res) return;
        const flagged = Array.isArray(res.flagged_drugs) ? res.flagged_drugs : [];
        const verified = Array.isArray(res.verified_drugs) ? res.verified_drugs : [];
        setAuditData({
          consultation_id: res.consultation_id || selectedConsultId,
          patient_id: res.patient_id || activePatientId,
          doctor_name: res.doctor_name || 'Dr. Anjali Mishra',
          soap_subjective: res.soap?.subjective || '',
          soap_objective: res.soap?.objective || '',
          soap_assessment: res.soap?.assessment || '',
          soap_plan: res.soap?.plan || '',
          verified_drugs: verified,
          flagged_drugs: flagged,
          audit_score: res.audit_score ?? 100,
          hallucination_detected: flagged.length > 0,
          audit_verdict: flagged.length > 0
            ? `SAFETY WARNING: ${flagged.length} unverified/contraindicated drug(s) intercepted by firewall.`
            : 'CLEARED: All prescribed drugs verified against spoken transcript & patient allergies.',
          verification_hash: res.id || 'SB-AUDIT-PERSISTED',
          created_at: res.created_at || new Date().toISOString(),
        });
        if (res.raw_transcript) {
          setLiveTranscript(res.raw_transcript);
        }
      })
      .catch(() => {
        if (!active) return;
        if (activePatientId === 'PAT-9842') {
          setAuditData(INITIAL_AUDIT);
        } else {
          setAuditData({
            ...INITIAL_AUDIT,
            consultation_id: selectedConsultId,
            patient_id: activePatientId,
            soap_subjective: `Ready to record consultation for patient ${activePatient?.name || activePatientId}.`,
            soap_assessment: 'Awaiting ambient microphone capture or transcript audit.',
            soap_plan: 'No audited prescription yet.',
            verified_drugs: [],
            flagged_drugs: [],
            audit_score: 100,
            hallucination_detected: false,
            audit_verdict: 'STANDBY: Click Record Ambient Dialogue or Audit to analyze consultation.',
          });
        }
      });
    return () => { active = false; };
  }, [currentConsultId, selectedConsultId, activePatientId, activePatient?.name]);

  const recognitionRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const audioCtxRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);

  const stopAudioCapture = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMicBars(new Array(18).fill(18));
  }, []);

  useEffect(() => {
    return () => {
      stopAudioCapture();
    };
  }, [stopAudioCapture]);

  const runDynamicAudit = useCallback(
    async (transcriptOverride = null) => {
      setIsAuditing(true);
      const textToAudit = transcriptOverride !== null ? transcriptOverride : liveTranscript;
      const drugsList = candidateDrugsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      try {
        const res = await api.transcribeAndAuditConsultation(
          selectedConsultId,
          activePatientId,
          'Dr. Anjali Mishra',
          textToAudit,
          null,
          drugsList.length > 0 ? drugsList : ['Pantocid 40']
        );
        setAuditData(res);
      } catch (err) {
        console.warn('Ambient audit fallback:', err);
      } finally {
        setIsAuditing(false);
      }
    },
    [selectedConsultId, activePatientId, liveTranscript, candidateDrugsInput]
  );

  const toggleRecording = async () => {
    if (isRecording) {
      let capturedTranscript = null;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        const rec = mediaRecorderRef.current;
        await new Promise((resolve) => {
          rec.onstop = resolve;
          rec.stop();
        });
        if (recordedChunksRef.current.length > 0) {
          try {
            const blob = new Blob(recordedChunksRef.current, { type: rec.mimeType || 'audio/webm' });
            const b64 = await blobToDataUri(blob);
            const sttRes = await api.transcribeSTT(b64, 'en-IN');
            if (sttRes?.transcript) {
              capturedTranscript = sttRes.transcript;
              setLiveTranscript(capturedTranscript);
            }
          } catch { /* fallback to current transcript */ }
        }
        mediaRecorderRef.current = null;
        recordedChunksRef.current = [];
      }
      stopAudioCapture();
      setIsRecording(false);
      setSpeechStatus('Capture stopped — running acoustic firewall audit...');
      await runDynamicAudit(capturedTranscript);
      setSpeechStatus('Audit completed from spoken transcript');
      return;
    }

    setIsRecording(true);
    setSpeechStatus('Listening via Microphone...');

    // 1. Live Web Audio API Waveform Metering
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      const freqData = new Uint8Array(analyser.frequencyBinCount);

      const updateBars = () => {
        analyser.getByteFrequencyData(freqData);
        const bars = [];
        for (let i = 0; i < 18; i++) {
          const val = freqData[i % freqData.length] || 0;
          bars.push(Math.max(15, Math.min(100, Math.round((val / 255) * 100))));
        }
        setMicBars(bars);
        rafRef.current = requestAnimationFrame(updateBars);
      };
      rafRef.current = requestAnimationFrame(updateBars);
    } catch {
      setSpeechStatus('Mic hardware unavailable — edit transcript below & click Audit.');
    }

    // 2. Browser SpeechRecognition (or cross-browser MediaRecorder -> /api/speech/stt fallback)
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec) {
      const recognition = new SpeechRec();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-IN';
      recognition.onresult = (event) => {
        let finalSeg = '';
        for (let i = 0; i < event.results.length; i++) {
          finalSeg += event.results[i][0].transcript + ' ';
        }
        if (finalSeg.trim()) {
          setLiveTranscript(finalSeg.trim());
        }
      };
      recognition.onerror = () => {
        setSpeechStatus('Speech API paused — you can edit transcript directly and audit.');
      };
      try {
        recognition.start();
        recognitionRef.current = recognition;
      } catch {
        // Ignore start errors
      }
    } else if (streamRef.current && typeof MediaRecorder !== 'undefined') {
      try {
        recordedChunksRef.current = [];
        const rec = new MediaRecorder(streamRef.current);
        rec.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
        };
        rec.start();
        mediaRecorderRef.current = rec;
        setSpeechStatus('Recording audio via MediaRecorder (backend Gemini STT on Stop)...');
      } catch {
        setSpeechStatus('Browser STT unavailable — edit transcript below & click Audit.');
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header Banner */}
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-hairline)',
          borderRadius: '14px',
          padding: '18px 22px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '16px',
              background: 'linear-gradient(135deg, #B45309, #D97706)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FFFFFF',
              boxShadow: '0 4px 14px rgba(180, 83, 9, 0.3)',
            }}
          >
            <Stethoscope size={26} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h2 style={{ fontSize: '20px', fontWeight: '900', color: '#1C1917', margin: 0 }}>
                SilentAudit — Ambient Clinical Scribe & Fraud Firewall
              </h2>
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: '800',
                  padding: '3px 8px',
                  borderRadius: '999px',
                  background: 'rgba(21, 128, 61, 0.15)',
                  color: '#15803D',
                  border: '1px solid rgba(21, 128, 61, 0.3)',
                }}
              >
                Live Acoustic Verification
              </span>
            </div>
            <p style={{ fontSize: '13px', color: '#78716C', margin: '4px 0 0 0' }}>
              Real-time speech capture + SOAP synthesis with strict acoustic ground-truth firewall against hallucinated prescriptions.
            </p>
          </div>
        </div>

        {/* Live Mic Action */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <button
            onClick={toggleRecording}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '12px 20px',
              borderRadius: '14px',
              background: isRecording
                ? 'linear-gradient(135deg, #DC2626, #EF4444)'
                : 'linear-gradient(135deg, #B45309, #D97706)',
              color: '#FFFFFF',
              fontWeight: '800',
              fontSize: '13px',
              border: 'none',
              cursor: 'pointer',
              boxShadow: isRecording
                ? '0 4px 16px rgba(220, 38, 38, 0.4)'
                : '0 4px 14px rgba(180, 83, 9, 0.25)',
              animation: isRecording ? 'pulse-live 1.5s infinite' : 'none',
              transition: 'all 0.2s',
            }}
          >
            {isRecording ? <MicOff size={18} /> : <Mic size={18} />}
            {isRecording ? 'Stop & Run Firewall Audit' : 'Start Live Mic Consultation'}
          </button>
        </div>
      </div>

      {/* Main Grid: 2 Columns */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '20px' }}>
        {/* Left Column: Real Mic Waveform + Editable Live Speech Transcript */}
        <div
          style={{
            background: 'rgba(255, 255, 255, 0.75)',
            backdropFilter: 'blur(20px)',
            borderRadius: '20px',
            border: '1px solid rgba(217, 180, 130, 0.4)',
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            boxShadow: '0 8px 24px rgba(180, 83, 9, 0.04)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Activity size={18} color="#B45309" />
              <h3 style={{ fontSize: '15px', fontWeight: '800', color: '#1C1917', margin: 0 }}>
                Live Acoustic Stream & Transcript
              </h3>
            </div>
            <span
              style={{
                fontSize: '11px',
                fontWeight: '700',
                color: isRecording ? '#DC2626' : '#15803D',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: isRecording ? '#DC2626' : '#15803D',
                  animation: isRecording ? 'pulse-live 1s infinite' : 'none',
                }}
              />
              {isRecording ? 'LIVE MIC ACTIVE' : 'READY'}
            </span>
          </div>

          {/* Live Microphone FFT Equalizer */}
          <div
            style={{
              padding: '12px 14px',
              borderRadius: '14px',
              background: 'rgba(28, 25, 23, 0.04)',
              border: '1px solid rgba(217, 180, 130, 0.3)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{ fontSize: '11px', fontWeight: '800', color: '#B45309', width: '74px' }}>
                MIC INPUT:
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '3px', flex: 1, height: '26px' }}>
                {micBars.map((val, idx) => (
                  <div
                    key={idx}
                    style={{
                      flex: 1,
                      background: isRecording ? '#DC2626' : '#B45309',
                      borderRadius: '2px',
                      height: `${val}%`,
                      transition: 'height 0.08s ease',
                    }}
                  />
                ))}
              </div>
            </div>
            <div style={{ fontSize: '11px', color: '#78716C', fontWeight: '600' }}>{speechStatus}</div>
          </div>

          {/* Editable Spoken Dialogue Input */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '11px', fontWeight: '800', color: '#78716C', textTransform: 'uppercase' }}>
              Spoken / Live Transcript (Speak or Edit to Test Dynamic Parsing)
            </label>
            <textarea
              value={liveTranscript}
              onChange={(e) => setLiveTranscript(e.target.value)}
              rows={5}
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '12px',
                background: 'rgba(255, 255, 255, 0.92)',
                border: '1px solid rgba(217, 180, 130, 0.45)',
                fontSize: '12px',
                color: '#1C1917',
                fontFamily: 'inherit',
                lineHeight: 1.5,
                resize: 'vertical',
              }}
            />
          </div>

          {/* Candidate Rx Drugs to Verify Against Spoken Audio */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '11px', fontWeight: '800', color: '#78716C', textTransform: 'uppercase' }}>
              Generated Rx Drugs to Verify (Try adding an unspoken drug like Ibuprofen)
            </label>
            <input
              type="text"
              value={candidateDrugsInput}
              onChange={(e) => setCandidateDrugsInput(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '10px',
                background: 'rgba(255, 255, 255, 0.92)',
                border: '1px solid rgba(217, 180, 130, 0.45)',
                fontSize: '12px',
                fontWeight: '700',
                color: '#1C1917',
              }}
            />
          </div>

          <button
            onClick={() => runDynamicAudit()}
            disabled={isAuditing}
            style={{
              padding: '11px 16px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #0F766E, #14B8A6)',
              color: '#FFFFFF',
              fontWeight: '800',
              fontSize: '13px',
              border: 'none',
              cursor: isAuditing ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              boxShadow: '0 4px 12px rgba(15, 118, 110, 0.25)',
            }}
          >
            <RefreshCw size={15} className={isAuditing ? 'animate-spin' : ''} />
            {isAuditing ? 'Running SOAP & Firewall Audit...' : 'Generate Dynamic SOAP & Audit Rx'}
          </button>
        </div>

        {/* Right Column: SOAP Notes & Hallucination Firewall Guard */}
        <div
          style={{
            background: 'rgba(255, 255, 255, 0.75)',
            backdropFilter: 'blur(20px)',
            borderRadius: '20px',
            border: '1px solid rgba(217, 180, 130, 0.4)',
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            boxShadow: '0 8px 24px rgba(180, 83, 9, 0.04)',
          }}
        >
          {/* Sub Navigation Bar */}
          <div
            style={{
              display: 'flex',
              gap: '6px',
              padding: '4px',
              borderRadius: '12px',
              background: 'rgba(28, 25, 23, 0.05)',
            }}
          >
            {[
              { id: 'soap', label: 'SOAP Note', icon: FileCheck2 },
              { id: 'firewall', label: 'Hallucination Firewall', icon: ShieldCheck },
            ].map((tab) => {
              const Icon = tab.icon;
              const isAct = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: isAct ? 'linear-gradient(135deg, #B45309, #D97706)' : 'transparent',
                    color: isAct ? '#FFFFFF' : '#78716C',
                    fontWeight: isAct ? '800' : '600',
                    fontSize: '12px',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.15s',
                  }}
                >
                  <Icon size={14} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: Structured SOAP Notes */}
          {activeTab === 'soap' && auditData && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: 'rgba(255, 255, 255, 0.9)',
                  border: '1px solid rgba(217, 180, 130, 0.35)',
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: '800', color: '#B45309', textTransform: 'uppercase', marginBottom: '4px' }}>
                  [S] Subjective (Chief Complaint & History)
                </div>
                <div style={{ fontSize: '12px', color: '#292524', lineHeight: 1.5 }}>
                  {auditData.soap_subjective}
                </div>
              </div>

              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: 'rgba(255, 255, 255, 0.9)',
                  border: '1px solid rgba(217, 180, 130, 0.35)',
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: '800', color: '#0F766E', textTransform: 'uppercase', marginBottom: '4px' }}>
                  [O] Objective (Physical Examination & Vitals)
                </div>
                <div style={{ fontSize: '12px', color: '#292524', lineHeight: 1.5 }}>
                  {auditData.soap_objective}
                </div>
              </div>

              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: 'rgba(255, 255, 255, 0.9)',
                  border: '1px solid rgba(217, 180, 130, 0.35)',
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: '800', color: '#92400E', textTransform: 'uppercase', marginBottom: '4px' }}>
                  [A] Assessment (Clinical Diagnosis & ICD-10)
                </div>
                <div style={{ fontSize: '12px', color: '#292524', lineHeight: 1.5 }}>
                  {auditData.soap_assessment}
                </div>
              </div>

              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: 'rgba(255, 255, 255, 0.9)',
                  border: '1px solid rgba(217, 180, 130, 0.35)',
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: '800', color: '#15803D', textTransform: 'uppercase', marginBottom: '4px' }}>
                  [P] Plan (Verified Rx Regimen)
                </div>
                <pre
                  style={{
                    fontSize: '12px',
                    color: '#292524',
                    lineHeight: 1.5,
                    fontFamily: 'inherit',
                    margin: 0,
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {auditData.soap_plan}
                </pre>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
                <button
                  onClick={() =>
                    handlePlayAudio(
                      `${auditData.soap_subjective} Diagnosis: ${auditData.soap_assessment}. Regimen: ${auditData.soap_plan}`
                    )
                  }
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    padding: '10px',
                    borderRadius: '10px',
                    background: 'rgba(255, 255, 255, 0.9)',
                    border: '1px solid rgba(217, 180, 130, 0.5)',
                    color: '#57534E',
                    fontWeight: '700',
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  {isPlayingAudio ? <VolumeX size={15} color="#DC2626" /> : <Volume2 size={15} />}
                  {isPlayingAudio ? 'Stop Voice Note' : 'Listen Clinical Audio Note'}
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: Hallucination Firewall & Fraud Audit */}
          {activeTab === 'firewall' && auditData && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div
                style={{
                  padding: '16px',
                  borderRadius: '14px',
                  background: auditData.hallucination_detected
                    ? 'linear-gradient(135deg, rgba(245, 158, 11, 0.14) 0%, rgba(254, 243, 199, 0.85) 100%)'
                    : 'linear-gradient(135deg, rgba(21, 128, 61, 0.12) 0%, rgba(240, 253, 244, 0.8) 100%)',
                  border: auditData.hallucination_detected
                    ? '1px solid rgba(217, 119, 6, 0.45)'
                    : '1px solid rgba(21, 128, 61, 0.35)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ fontSize: '11px', fontWeight: '800', color: auditData.hallucination_detected ? '#B45309' : '#15803D', textTransform: 'uppercase' }}>
                    Acoustic Ground-Truth Score
                  </div>
                  <div style={{ fontSize: '24px', fontWeight: '900', color: auditData.hallucination_detected ? '#B45309' : '#15803D', marginTop: '2px' }}>
                    {auditData.audit_score}% VERIFIED
                  </div>
                  <div style={{ fontSize: '11px', color: '#57534E', marginTop: '4px' }}>
                    {auditData.audit_verdict}
                  </div>
                </div>
                <div
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '50%',
                    background: auditData.hallucination_detected ? '#D97706' : '#15803D',
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <ShieldCheck size={24} />
                </div>
              </div>

              <div>
                <div style={{ fontSize: '12px', fontWeight: '800', color: '#1C1917', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <CheckCircle2 size={15} color="#15803D" /> Spoken & Acoustically Validated Drugs ({auditData.verified_drugs.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {auditData.verified_drugs.map((d, i) => (
                    <div
                      key={i}
                      style={{
                        padding: '10px 14px',
                        borderRadius: '10px',
                        background: 'rgba(255, 255, 255, 0.85)',
                        border: '1px solid rgba(21, 128, 61, 0.3)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '13px', fontWeight: '800', color: '#1C1917' }}>{d.drug}</div>
                        <div style={{ fontSize: '11px', color: '#78716C', marginTop: '2px' }}>{d.reason}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '10px', fontWeight: '700', padding: '2px 8px', borderRadius: '6px', background: 'rgba(21, 128, 61, 0.1)', color: '#15803D', border: '1px solid rgba(21, 128, 61, 0.3)' }}>
                          @{d.spoken_timestamp}
                        </span>
                        <span style={{ fontSize: '10px', fontWeight: '800', padding: '2px 8px', borderRadius: '6px', background: '#15803D', color: '#FFFFFF' }}>
                          VERIFIED
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {auditData.flagged_drugs.length > 0 && (
                <div>
                  <div style={{ fontSize: '12px', fontWeight: '800', color: '#DC2626', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <ShieldAlert size={15} color="#DC2626" /> Intercepted Unsafe or Hallucinated Drugs ({auditData.flagged_drugs.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {auditData.flagged_drugs.map((d, i) => (
                      <div
                        key={i}
                        style={{
                          padding: '10px 14px',
                          borderRadius: '10px',
                          background: 'rgba(254, 242, 242, 0.9)',
                          border: '1px solid rgba(220, 38, 38, 0.4)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '13px', fontWeight: '800', color: '#DC2626' }}>{d.drug}</div>
                          <div style={{ fontSize: '11px', color: '#991B1B', marginTop: '2px' }}>{d.reason}</div>
                        </div>
                        <span style={{ fontSize: '10px', fontWeight: '800', padding: '3px 8px', borderRadius: '6px', background: '#DC2626', color: '#FFFFFF' }}>
                          INTERCEPTED
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div
                style={{
                  fontSize: '11px',
                  fontFamily: 'monospace',
                  color: '#78716C',
                  textAlign: 'right',
                  padding: '6px 0',
                }}
              >
                Audit Hash: {auditData.verification_hash}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
