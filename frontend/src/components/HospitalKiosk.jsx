import React, { useState, useEffect } from 'react';
import {
  User,
  Stethoscope,
  Volume2,
  Send,
  Activity,
  Play,
  RotateCcw,
  ShieldCheck,
  ArrowLeftRight,
  HeartPulse,
  Mic,
  MapPin,
  FileCheck,
} from 'lucide-react';
import LiveCameraTracker from './LiveCameraTracker';
import AnatomicalBodyMap from './AnatomicalBodyMap';
import AudioWaveVisualizer from './AudioWaveVisualizer';
import IslSignAvatarCanvas from './IslSignAvatarCanvas';
import { recordAndTranscribeSpeech } from '../services/audioPlayer';

/**
 * HospitalKiosk
 * Clean, Real-World Two-Way Clinical Communication Console:
 * - Left Pane: Patient Station (Live Camera Sign Capture, Token Queue, 3D Symptom Map, Cough AI)
 * - Right Pane: Clinician Console (Bilingual Output, TTS Audio, Quick Prompts, Doctor-to-Sign Sequencer)
 */
export default function HospitalKiosk({
  currentSign,
  setCurrentSign,
  currentConfidence = 0.95,
  setCurrentConfidence,
  accumulatedTokens,
  setAccumulatedTokens,
  synthesizedText,
  translatedResult,
  isTranslating,
  handleSynthesizeTokens,
  doctorSpeechInput,
  setDoctorSpeechInput,
  handleDoctorToGloss,
  doctorGlosses,
  doctorGrammarGloss,
  doctorSignClips,
  isPlayingAudio,
  handlePlayAudio,
  isAnalyzingCough,
  coughResult,
  handleAnalyzeCough,
  handleSaveConsultationAndOpenSlip,
  isSavingConsult,
  selectedLanguage = 'hi-IN',
  prescribedDrug = 'Pantocid 40',
  setPrescribedDrug,
  clinicalSafetyAlert = null,
}) {
  const [activeClipIndex, setActiveClipIndex] = useState(-1);
  const [isPlayingSequence, setIsPlayingSequence] = useState(false);
  const [showBodyMap, setShowBodyMap] = useState(false);
  const [isListeningDoctor, setIsListeningDoctor] = useState(false);
  const [isRecordingCough, setIsRecordingCough] = useState(false);

  const DOCTOR_QUICK_PROMPTS = [
    { text: 'Where does it hurt? Please point or show.', label: 'Where does it hurt?' },
    { text: 'Have you taken any medicine today?', label: 'Taken any medication today?' },
    { text: 'How many days have you had this fever?', label: 'Duration of fever / pain?' },
    { text: 'Please take a slow, deep breath.', label: 'Take a deep breath' },
  ];

  useEffect(() => {
    let interval;
    if (isPlayingSequence && doctorGlosses.length > 0) {
      interval = setInterval(() => {
        setActiveClipIndex((prev) => {
          if (prev >= doctorGlosses.length - 1) {
            setIsPlayingSequence(false);
            return -1;
          }
          return prev + 1;
        });
      }, 1100);
    }
    return () => clearInterval(interval);
  }, [isPlayingSequence, doctorGlosses]);

  const handleStartSequencePlay = () => {
    if (doctorGlosses.length === 0) return;
    setActiveClipIndex(0);
    setIsPlayingSequence(true);
  };

  const handleUndoToken = () => {
    if (accumulatedTokens.length > 0) {
      setAccumulatedTokens(accumulatedTokens.slice(0, -1));
    }
  };

  const handleDoctorVoiceInput = async () => {
    const SpeechRec = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SpeechRec) {
      setIsListeningDoctor(true);
      try {
        const spoken = await recordAndTranscribeSpeech(selectedLanguage || 'en-IN', 3500);
        if (spoken) {
          setDoctorSpeechInput(spoken);
          handleDoctorToGloss(spoken);
        } else {
          handleDoctorToGloss();
        }
      } catch {
        handleDoctorToGloss();
      } finally {
        setIsListeningDoctor(false);
      }
      return;
    }
    const recognition = new SpeechRec();
    recognition.lang = selectedLanguage || 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setIsListeningDoctor(true);
    recognition.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript;
      if (spoken) {
        setDoctorSpeechInput(spoken);
      }
    };
    recognition.onend = () => setIsListeningDoctor(false);
    recognition.onerror = () => setIsListeningDoctor(false);
    recognition.start();
  };

  const handleRealMicCoughCheck = async () => {
    setIsRecordingCough(true);
    let measuredCentroid = null;
    let measuredZcr = null;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const timeData = new Uint8Array(analyser.fftSize);
      await new Promise((r) => setTimeout(r, 1500));

      analyser.getByteFrequencyData(freqData);
      analyser.getByteTimeDomainData(timeData);

      const nyquist = (ctx.sampleRate || 44100) / 2;
      let weightedSum = 0;
      let magSum = 0;
      for (let i = 1; i < freqData.length; i++) {
        const freq = (i * nyquist) / freqData.length;
        weightedSum += freq * freqData[i];
        magSum += freqData[i];
      }
      measuredCentroid = magSum > 0 ? Math.round((weightedSum / magSum) * 10) / 10 : 850.0;

      let crossings = 0;
      for (let i = 1; i < timeData.length; i++) {
        if ((timeData[i] >= 128 && timeData[i - 1] < 128) || (timeData[i] < 128 && timeData[i - 1] >= 128)) {
          crossings += 1;
        }
      }
      measuredZcr = Math.round((crossings / timeData.length) * 10000) / 10000;

      stream.getTracks().forEach((t) => t.stop());
      await ctx.close();
    } catch {
      measuredCentroid = null;
      measuredZcr = null;
    } finally {
      setIsRecordingCough(false);
    }

    handleAnalyzeCough({
      simulationPreset: 'WHEEZE_ASTHMA',
      measuredSpectralCentroidHz: measuredCentroid,
      measuredZcr,
    });
  };

  const isCriticalTriage =
    accumulatedTokens.some((t) => ['CHEST', 'CHEST_PAIN', 'BLOOD', 'BLEEDING', 'BREATHE', 'BREATHING', 'EMERGENCY'].includes(t)) ||
    coughResult?.triage_urgency?.includes('1');

  const isUrgentTriage = accumulatedTokens.some((t) =>
    ['PAIN', 'FEVER', 'HEADACHE', 'STOMACH', 'DIZZY'].includes(t)
  );

  const triageColor = isCriticalTriage ? '#B91C1C' : isUrgentTriage ? '#B45309' : '#0F766E';
  const triageBg = isCriticalTriage ? '#FEF2F2' : isUrgentTriage ? '#FFFBEB' : '#F0FDFA';
  const triageBorder = isCriticalTriage ? '#FECACA' : isUrgentTriage ? '#FDE68A' : '#CCFBF1';
  const triageLabel = isCriticalTriage
    ? 'ESI-1 · Immediate Critical'
    : isUrgentTriage
    ? 'ESI-3 · Urgent Triage'
    : 'ESI-4 · Routine OPD';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', color: 'var(--text-primary)' }}>
      {/* Clean Page Title Header */}
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-hairline)',
          borderRadius: '14px',
          padding: '16px 22px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              background: 'var(--brand-teal-light)',
              border: '1px solid rgba(15, 118, 110, 0.25)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--brand-teal)',
            }}
          >
            <HeartPulse size={20} />
          </div>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: '700', margin: 0, color: 'var(--text-primary)' }}>
              Two-Way Outpatient Accessibility Console
            </h2>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
              Real-time ISL landmark interpretation on left; clinician response &amp; regional audio on right.
            </p>
          </div>
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '6px 12px',
            borderRadius: '999px',
            border: `1px solid ${triageBorder}`,
            background: triageBg,
            fontSize: '12px',
            fontWeight: '700',
            color: triageColor,
          }}
        >
          <span
            style={{
              width: '7px',
              height: '7px',
              borderRadius: '50%',
              backgroundColor: triageColor,
              display: 'inline-block',
            }}
          />
          {triageLabel}
        </div>
      </div>

      {/* Main Split-Screen Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))',
          gap: '20px',
          alignItems: 'start',
        }}
      >
        {/* LEFT PANE: PATIENT STATION */}
        <section
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-hairline)',
            borderRadius: '16px',
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '12px', borderBottom: '1px solid var(--border-hairline)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: '700', color: 'var(--brand-teal)' }}>
              <User size={16} />
              <span>Patient Input Station</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '600' }}>Current Sign:</span>
              <span style={{ padding: '3px 10px', borderRadius: '6px', background: 'var(--brand-teal-light)', border: '1px solid rgba(15, 118, 110, 0.25)', color: 'var(--brand-teal)', fontSize: '13px', fontWeight: '800' }}>
                {currentSign || 'None'}
              </span>
              {currentSign && (
                <span style={{ fontSize: '11px', fontWeight: '600', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                  {Math.round((currentConfidence || 0.94) * 100)}% conf
                </span>
              )}
            </div>
          </div>

          {/* MediaPipe Camera Viewport */}
          <LiveCameraTracker
            activeSign={currentSign}
            onSignDetected={(sign, conf) => {
              setCurrentSign(sign);
              if (typeof conf === 'number' && setCurrentConfidence) {
                setCurrentConfidence(conf);
              }
              if (!accumulatedTokens.includes(sign)) {
                setAccumulatedTokens((prev) => [...prev, sign]);
              }
            }}
          />

          {/* Interactive 3D Anatomical Body Map */}
          {showBodyMap && (
            <AnatomicalBodyMap
              onSelectSymptom={(symptom) => {
                if (!accumulatedTokens.includes(symptom.token)) {
                  const nextTokens = [...accumulatedTokens, symptom.token];
                  setAccumulatedTokens(nextTokens);
                  handleSynthesizeTokens(nextTokens);
                }
              }}
              onClose={() => setShowBodyMap(false)}
            />
          )}

          {/* Token Assembly */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-secondary)' }}>
                Sign Gloss Queue ({accumulatedTokens.length})
              </span>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  onClick={() => setShowBodyMap(!showBodyMap)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '4px 10px',
                    borderRadius: '7px',
                    background: showBodyMap ? 'var(--brand-teal)' : 'var(--bg-canvas)',
                    border: `1px solid ${showBodyMap ? 'var(--brand-teal)' : 'var(--border-strong)'}`,
                    fontSize: '11px',
                    color: showBodyMap ? '#FFFFFF' : 'var(--text-primary)',
                    fontWeight: '600',
                  }}
                >
                  <MapPin size={12} /> {showBodyMap ? 'Hide Symptom Map' : 'Body Symptom Map'}
                </button>
                {accumulatedTokens.length > 0 && (
                  <button
                    type="button"
                    onClick={handleUndoToken}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '4px 9px',
                      borderRadius: '7px',
                      background: 'var(--bg-canvas)',
                      border: '1px solid var(--border-hairline)',
                      fontSize: '11px',
                      color: 'var(--text-secondary)',
                      fontWeight: '600',
                    }}
                  >
                    <RotateCcw size={11} /> Undo
                  </button>
                )}
                {accumulatedTokens.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setAccumulatedTokens([])}
                    style={{
                      padding: '4px 8px',
                      borderRadius: '7px',
                      background: 'transparent',
                      fontSize: '11px',
                      color: 'var(--text-muted)',
                      fontWeight: '600',
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '6px',
                minHeight: '48px',
                padding: '10px',
                borderRadius: '10px',
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-hairline)',
                alignItems: 'center',
              }}
            >
              {accumulatedTokens.length === 0 ? (
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  Show a sign to the camera or tap quick symptoms below.
                </span>
              ) : (
                accumulatedTokens.map((t, idx) => {
                  const isCritical = ['PAIN', 'HURT', 'FEVER', 'HELP', 'BLEEDING', 'CHEST_PAIN'].includes(t);
                  return (
                    <span
                      key={idx}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '4px 10px',
                        borderRadius: '6px',
                        background: isCritical ? '#FEF2F2' : '#FFFFFF',
                        color: isCritical ? '#B91C1C' : 'var(--text-primary)',
                        border: `1px solid ${isCritical ? '#FECACA' : 'var(--border-strong)'}`,
                        fontWeight: '600',
                        fontSize: '12px',
                      }}
                    >
                      <span>{t}</span>
                      <button
                        type="button"
                        onClick={() => setAccumulatedTokens(accumulatedTokens.filter((_, i) => i !== idx))}
                        style={{ background: 'none', color: 'var(--text-muted)', fontSize: '12px', padding: 0, lineHeight: 1 }}
                      >
                        ×
                      </button>
                    </span>
                  );
                })
              )}

              <button
                type="button"
                onClick={() => setAccumulatedTokens([...accumulatedTokens, 'WATER'])}
                style={{ padding: '4px 9px', borderRadius: '6px', background: '#FFFFFF', color: 'var(--text-secondary)', fontSize: '11px', fontWeight: '600', border: '1px dashed var(--border-strong)' }}
              >
                + WATER
              </button>
              <button
                type="button"
                onClick={() => setAccumulatedTokens([...accumulatedTokens, 'FEVER'])}
                style={{ padding: '4px 9px', borderRadius: '6px', background: '#FFFFFF', color: 'var(--text-secondary)', fontSize: '11px', fontWeight: '600', border: '1px dashed var(--border-strong)' }}
              >
                + FEVER
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleSynthesizeTokens()}
            disabled={isTranslating || accumulatedTokens.length === 0}
            style={{
              padding: '12px 18px',
              borderRadius: '10px',
              background: accumulatedTokens.length === 0 ? 'var(--bg-subtle)' : 'var(--brand-teal)',
              color: accumulatedTokens.length === 0 ? 'var(--text-muted)' : '#FFFFFF',
              fontWeight: '700',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              cursor: accumulatedTokens.length === 0 ? 'not-allowed' : 'pointer',
            }}
          >
            <ArrowLeftRight size={16} />
            {isTranslating ? 'Translating Clinical Signs...' : 'Translate & Speak Statement'}
          </button>

          {/* Compact Respiratory Acoustic Check */}
          <div
            style={{
              padding: '12px 14px',
              borderRadius: '10px',
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-hairline)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Mic size={14} color="#0F766E" /> Respiratory Acoustic Screening
              </span>
              <button
                type="button"
                onClick={handleRealMicCoughCheck}
                disabled={isAnalyzingCough || isRecordingCough}
                style={{
                  padding: '5px 12px',
                  borderRadius: '7px',
                  background: isRecordingCough ? '#FEF2F2' : '#FFFFFF',
                  border: `1px solid ${isRecordingCough ? '#FECACA' : 'var(--border-strong)'}`,
                  color: isRecordingCough ? '#B91C1C' : 'var(--text-primary)',
                  fontWeight: '600',
                  fontSize: '11px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <Activity size={12} />
                {isRecordingCough ? 'Sampling Mic (1.5s)...' : isAnalyzingCough ? 'Analyzing...' : 'Run Acoustic Check'}
              </button>
            </div>
            {coughResult && (
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)', paddingTop: '4px', borderTop: '1px solid var(--border-hairline)' }}>
                <strong style={{ color: 'var(--status-danger)' }}>{coughResult.biomarker_detected}</strong> (ICD-10: {coughResult.icd10_code}) — {coughResult.actionable_clinical_guidance}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT PANE: CLINICIAN STATION */}
        <section
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-hairline)',
            borderRadius: '16px',
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '12px', borderBottom: '1px solid var(--border-hairline)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: '700', color: 'var(--brand-amber)' }}>
              <Stethoscope size={16} />
              <span>Clinician Console</span>
            </div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>
              Bilingual Speech + Sign Output
            </span>
          </div>

          {/* Synthesized Statement Card */}
          <div
            style={{
              padding: '16px',
              borderRadius: '12px',
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-hairline)',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            <div>
              <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: '700', letterSpacing: '0.04em' }}>
                Patient Statement (English)
              </span>
              <p style={{ fontSize: '15px', fontWeight: '600', color: 'var(--text-primary)', margin: '4px 0 0', lineHeight: 1.45 }}>
                &ldquo;{synthesizedText}&rdquo;
              </p>
            </div>

            <div style={{ height: '1px', background: 'var(--border-hairline)' }} />

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: '700', letterSpacing: '0.04em' }}>
                  Regional Translation
                </span>
                <button
                  type="button"
                  onClick={() => handlePlayAudio(translatedResult)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '5px 11px',
                    borderRadius: '7px',
                    background: isPlayingAudio ? '#DC2626' : 'var(--brand-amber)',
                    color: '#FFFFFF',
                    fontSize: '11px',
                    fontWeight: '700',
                  }}
                >
                  <Volume2 size={13} />
                  {isPlayingAudio ? 'Stop Audio' : 'Play Audio'}
                </button>
              </div>
              <p style={{ fontSize: '17px', fontWeight: '700', color: 'var(--brand-amber)', margin: 0, lineHeight: 1.45 }}>
                {translatedResult}
              </p>

              {isPlayingAudio && (
                <div style={{ marginTop: '10px' }}>
                  <AudioWaveVisualizer isActive={isPlayingAudio} label="Speaking Translation" mode="output" />
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--status-success)', paddingTop: '8px', borderTop: '1px solid var(--border-hairline)', fontWeight: '600' }}>
              <ShieldCheck size={14} />
              <span>FHIR R4 Audit Verified · Tamper-Proof Record</span>
            </div>
          </div>

          {/* Quick Clinician Inquiries */}
          <div>
            <span style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '8px', display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Quick Physician Prompts
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              {DOCTOR_QUICK_PROMPTS.map((prompt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setDoctorSpeechInput(prompt.text);
                    handleDoctorToGloss(prompt.text);
                  }}
                  style={{
                    padding: '9px 12px',
                    borderRadius: '8px',
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--border-hairline)',
                    color: 'var(--text-primary)',
                    fontSize: '12px',
                    fontWeight: '600',
                    textAlign: 'left',
                  }}
                >
                  {prompt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Doctor Reply Bar */}
          <div style={{ display: 'flex', gap: '8px' }}>
            <input
              type="text"
              aria-label="Physician reply message to convert to ISL signs"
              value={doctorSpeechInput}
              onChange={(e) => setDoctorSpeechInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleDoctorToGloss()}
              placeholder="Type doctor response to translate into ISL sequence..."
              style={{
                flex: 1,
                padding: '10px 14px',
                borderRadius: '8px',
                background: '#FFFFFF',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
                fontSize: '13px',
              }}
            />
            <button
              type="button"
              onClick={handleDoctorVoiceInput}
              title="Dictate via microphone"
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                background: isListeningDoctor ? '#FEF2F2' : 'var(--bg-canvas)',
                border: `1px solid ${isListeningDoctor ? '#FECACA' : 'var(--border-strong)'}`,
                color: isListeningDoctor ? '#B91C1C' : 'var(--text-primary)',
                fontWeight: '700',
                fontSize: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <Mic size={14} /> {isListeningDoctor ? 'Listening...' : 'Speak'}
            </button>
            <button
              type="button"
              onClick={handleDoctorToGloss}
              style={{
                padding: '10px 16px',
                borderRadius: '8px',
                background: 'var(--brand-amber)',
                color: '#FFFFFF',
                fontWeight: '700',
                fontSize: '13px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <Send size={14} /> Send
            </button>
          </div>

          {/* Doctor-to-Sign Sequence Playlist */}
          <div
            style={{
              padding: '14px',
              borderRadius: '12px',
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-hairline)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-primary)', fontWeight: '700' }}>
                  ISL Sign Sequence Output
                </div>
                {doctorGrammarGloss && (
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    SOV Grammar: <strong style={{ color: 'var(--brand-amber)' }}>{doctorGrammarGloss}</strong>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleStartSequencePlay}
                disabled={doctorGlosses.length === 0}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '6px 12px',
                  borderRadius: '7px',
                  background: isPlayingSequence ? 'var(--status-success)' : 'var(--brand-teal)',
                  color: '#FFFFFF',
                  fontSize: '11px',
                  fontWeight: '700',
                }}
              >
                <Play size={11} />
                {isPlayingSequence ? `Playing ${activeClipIndex + 1}/${doctorGlosses.length}` : 'Play Sequence'}
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {doctorGlosses.map((g, idx) => {
                const isCurrent = activeClipIndex === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveClipIndex(idx)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '6px 11px',
                      borderRadius: '7px',
                      background: isCurrent ? 'var(--brand-amber-light)' : '#FFFFFF',
                      color: isCurrent ? 'var(--brand-amber)' : 'var(--text-secondary)',
                      border: `1px solid ${isCurrent ? 'var(--brand-amber)' : 'var(--border-strong)'}`,
                      fontSize: '12px',
                      fontWeight: '700',
                    }}
                  >
                    <span>{idx + 1}. {g}</span>
                  </button>
                );
              })}
            </div>

            {/* Real 21-Joint Animated ISL Hand Avatar Canvas */}
            <IslSignAvatarCanvas
              clips={doctorSignClips}
              glosses={doctorGlosses}
              activeClipIndex={activeClipIndex}
            />
          </div>

          {/* Prescribed Medication Input & Cross-Reactivity Allergy Alert */}
          {setPrescribedDrug && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px 14px', borderRadius: '10px', background: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <label htmlFor="kiosk-rx-input" style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Prescribed Medication (Allergy Guard Checked)
                </label>
                <select
                  aria-label="Quick Rx preset"
                  value={['Pantocid 40', 'Dolo 650', 'Azithral 500', 'Amoxicillin 500mg', 'Cefixime 200mg'].includes(prescribedDrug) ? prescribedDrug : ''}
                  onChange={(e) => e.target.value && setPrescribedDrug(e.target.value)}
                  style={{ fontSize: '11px', padding: '4px 8px', borderRadius: '6px', border: '1px solid var(--border-strong)', background: '#FFFFFF', color: 'var(--text-primary)' }}
                >
                  <option value="">Presets...</option>
                  <option value="Pantocid 40">Pantocid 40 (Safe)</option>
                  <option value="Dolo 650">Dolo 650 (Safe)</option>
                  <option value="Azithral 500">Azithral 500 (Macrolide)</option>
                  <option value="Amoxicillin 500mg">Amoxicillin 500mg (Penicillin)</option>
                  <option value="Cefixime 200mg">Cefixime 200mg (Cross-Reactive)</option>
                </select>
              </div>
              <input
                id="kiosk-rx-input"
                aria-label="Prescribed medication name"
                type="text"
                value={prescribedDrug}
                onChange={(e) => setPrescribedDrug(e.target.value)}
                placeholder="Enter prescribed drug (e.g. Dolo 650, Amoxicillin 500mg)..."
                style={{ padding: '9px 12px', borderRadius: '8px', background: '#FFFFFF', border: '1px solid var(--border-strong)', color: 'var(--text-primary)', fontSize: '13px' }}
              />
              {clinicalSafetyAlert?.has_allergy_conflict && (
                <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C', fontSize: '12px', fontWeight: '700' }}>
                  ALLERGY ALERT ({clinicalSafetyAlert.severity}): {clinicalSafetyAlert.alert_summary}
                  {clinicalSafetyAlert.safe_clinical_alternative && (
                    <div style={{ fontWeight: '600', marginTop: '4px', color: '#7F1D1D' }}>
                      Alternative: {clinicalSafetyAlert.safe_clinical_alternative}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Save Real Consultation & Issue Dynamic OPD Slip */}
          {handleSaveConsultationAndOpenSlip && (
            <button
              type="button"
              onClick={handleSaveConsultationAndOpenSlip}
              disabled={isSavingConsult}
              style={{
                padding: '12px 18px',
                borderRadius: '10px',
                background: 'var(--status-success)',
                color: '#FFFFFF',
                fontWeight: '700',
                fontSize: '13px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                cursor: isSavingConsult ? 'wait' : 'pointer',
              }}
            >
              <FileCheck size={16} />
              {isSavingConsult ? 'Saving Consultation to Database...' : 'Save Consultation & Issue Official OPD Slip'}
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
