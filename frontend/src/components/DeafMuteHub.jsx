import React, { useState, useEffect } from 'react';
import {
  Hand,
  Sparkles,
  Volume2,
  Trash2,
  ArrowRight,
  ArrowLeft,
  Radio,
  Activity,
  Play,
  Send,
} from 'lucide-react';
import AnatomicalBodyMap from './AnatomicalBodyMap';
import AudioWaveVisualizer from './AudioWaveVisualizer';
import LiveCameraTracker from './LiveCameraTracker';
import IslSignAvatarCanvas from './IslSignAvatarCanvas';

/**
 * DeafMuteHub
 * Phase 2: Deaf & Mute Gesture Recognition Hub Component
 * - Golden Cream Glassmorphism Architecture
 * - Categorized Medical ISL Vocabulary Palette (25 Classifier-Aligned Clinical Signs)
 * - Live MediaPipe Hands WebSocket Camera + 21-Joint ISL Avatar Player
 * - SOV Grammar Sentence Builder with Reordering & One-Tap Clinical Templates
 * - Gemini 2.5 Natural Language Synthesis & Multilingual Regional Audio
 */
export default function DeafMuteHub({
  currentSign = 'PAIN',
  setCurrentSign,
  setCurrentConfidence,
  accumulatedTokens,
  setAccumulatedTokens,
  synthesizedText,
  translatedResult,
  isTranslating,
  handleSynthesizeTokens,
  doctorSpeechInput = '',
  setDoctorSpeechInput,
  handleDoctorToGloss,
  doctorGlosses = [],
  doctorGrammarGloss = '',
  doctorSignClips = [],
  selectedLanguage,
  isPlayingAudio,
  handlePlayAudio,
}) {
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [activePreviewSign, setActivePreviewSign] = useState(null);
  const [lastAddedSign, setLastAddedSign] = useState(null);
  const [showBodyMap, setShowBodyMap] = useState(false);
  const [activeClipIndex, setActiveClipIndex] = useState(-1);
  const [isPlayingSequence, setIsPlayingSequence] = useState(false);

  useEffect(() => {
    let interval = null;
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

  // Categorized Medical ISL Dictionary aligned 1:1 with the 25-sign classifier vocabulary
  const VOCABULARY = [
    // Symptoms & Emergencies (8)
    { sign: 'PAIN', category: 'SYMPTOMS', label: 'Pain / दर्द', icon: '⚡', pose: 'Closed fist vibrating near affected site', urgency: 'high' },
    { sign: 'FEVER', category: 'SYMPTOMS', label: 'Fever / बुखार', icon: '🌡️', pose: 'Back of hand placed against forehead', urgency: 'medium' },
    { sign: 'HEADACHE', category: 'SYMPTOMS', label: 'Headache / सिरदर्द', icon: '🤕', pose: 'Fist gently tapping forehead/temple', urgency: 'medium' },
    { sign: 'STOMACH', category: 'SYMPTOMS', label: 'Stomach / पेट', icon: '🩺', pose: 'Flat palm circular motion over abdomen', urgency: 'medium' },
    { sign: 'CHEST', category: 'SYMPTOMS', label: 'Chest Pain / छाती', icon: '💔', pose: 'Tight fist clenched over sternum', urgency: 'critical' },
    { sign: 'BREATHE', category: 'SYMPTOMS', label: 'Breathing Difficulty / साँस', icon: '🫁', pose: 'Both hands clutching upper chest', urgency: 'critical' },
    { sign: 'DIZZY', category: 'SYMPTOMS', label: 'Dizzy / चक्कर', icon: '💫', pose: 'Index finger circling above temple', urgency: 'medium' },
    { sign: 'BLOOD', category: 'SYMPTOMS', label: 'Bleeding / खून', icon: '🩸', pose: 'Fingers fluttering downward from wound', urgency: 'critical' },

    // Clinical & Facility Requests (6)
    { sign: 'DOCTOR', category: 'CLINICAL', label: 'Doctor / डॉक्टर', icon: '👨‍⚕️', pose: 'Two fingers tapping radial wrist pulse', urgency: 'medium' },
    { sign: 'MEDICINE', category: 'CLINICAL', label: 'Medicine / दवाई', icon: '💊', pose: 'Right middle finger grinding in left palm', urgency: 'medium' },
    { sign: 'INJECTION', category: 'CLINICAL', label: 'Injection / सुई', icon: '💉', pose: 'Index + thumb syringe plunge on arm', urgency: 'medium' },
    { sign: 'HOSPITAL', category: 'CLINICAL', label: 'Hospital / अस्पताल', icon: '🏥', pose: 'Open flat fingers tracing cross on arm', urgency: 'medium' },
    { sign: 'EMERGENCY', category: 'CLINICAL', label: 'Emergency / आपातकालीन', icon: '🚨', pose: 'Thumb + index + pinky urgent shake', urgency: 'critical' },
    { sign: 'HELP', category: 'CLINICAL', label: 'Help / मदद', icon: '🆘', pose: 'Thumbs-up resting on flat upward palm', urgency: 'critical' },

    // Daily Needs & Comfort (5)
    { sign: 'WATER', category: 'NEEDS', label: 'Water / पानी', icon: '💧', pose: 'W-handshape index tapping chin thrice', urgency: 'low' },
    { sign: 'FOOD', category: 'NEEDS', label: 'Food / खाना', icon: '🍲', pose: 'Flattened O-hand tapping lips twice', urgency: 'low' },
    { sign: 'URINE', category: 'NEEDS', label: 'Restroom / Urine / पेशाब', icon: '🚻', pose: 'Pinky extension tapped near hip', urgency: 'low' },
    { sign: 'WHEELCHAIR', category: 'NEEDS', label: 'Wheelchair / व्हीलचेयर', icon: '🧑‍🦼', pose: 'Hands circling like wheelchair wheels', urgency: 'low' },
    { sign: 'FAMILY', category: 'NEEDS', label: 'Family / परिवार', icon: '👨‍👩‍👧', pose: 'Both open hands circling together', urgency: 'low' },

    // Responses & Navigation (6)
    { sign: 'YES', category: 'RESPONSES', label: 'Yes / हाँ', icon: '👍', pose: 'Index fist nodding vertically like head', urgency: 'low' },
    { sign: 'NO', category: 'RESPONSES', label: 'No / नहीं', icon: '👎', pose: 'Index + middle snap onto thumb', urgency: 'low' },
    { sign: 'PLEASE', category: 'RESPONSES', label: 'Please / कृपया', icon: '🙏', pose: 'Flat palm circular rub over chest', urgency: 'low' },
    { sign: 'THANK_YOU', category: 'RESPONSES', label: 'Thank You / धन्यवाद', icon: '🤝', pose: 'Flat hand moving forward from chin', urgency: 'low' },
    { sign: 'STOP', category: 'RESPONSES', label: 'Stop / रुकिए', icon: '✋', pose: 'Open palm raised upright firmly', urgency: 'medium' },
    { sign: 'WAIT', category: 'RESPONSES', label: 'Wait / इंतजार करें', icon: '⏳', pose: 'Fingers wiggling gently in front', urgency: 'low' },
  ];

  const CATEGORIES = [
    { id: 'ALL', label: 'All Signs (25)' },
    { id: 'SYMPTOMS', label: 'Symptoms & Pain (8)' },
    { id: 'CLINICAL', label: 'Clinical Requests (6)' },
    { id: 'NEEDS', label: 'Patient Needs (5)' },
    { id: 'RESPONSES', label: 'Responses & Actions (6)' },
  ];

  // 1-Tap Rapid Clinical Sentence Templates
  const QUICK_TEMPLATES = [
    { label: 'Severe Stomach Pain', tokens: ['I', 'STOMACH', 'PAIN'] },
    { label: 'Cannot Breathe / Urgent', tokens: ['I', 'BREATHE', 'HELP'] },
    { label: 'Need Regular Pills', tokens: ['I', 'MEDICINE', 'PLEASE'] },
    { label: 'Need Wheelchair & Restroom', tokens: ['HELP', 'URINE', 'WHEELCHAIR'] },
  ];

  const filteredVocab = selectedCategory === 'ALL'
    ? VOCABULARY
    : VOCABULARY.filter((v) => v.category === selectedCategory);

  const handleAddToken = (sign) => {
    setAccumulatedTokens([...accumulatedTokens, sign]);
    setLastAddedSign(sign);
    setActivePreviewSign(VOCABULARY.find((v) => v.sign === sign));
    setTimeout(() => setLastAddedSign(null), 800);
  };

  const handleRemoveToken = (idx) => {
    setAccumulatedTokens(accumulatedTokens.filter((_, i) => i !== idx));
  };

  const handleMoveToken = (idx, direction) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= accumulatedTokens.length) return;
    const updated = [...accumulatedTokens];
    const temp = updated[idx];
    updated[idx] = updated[targetIdx];
    updated[targetIdx] = temp;
    setAccumulatedTokens(updated);
  };

  return (
    <div
      style={{
        background: 'var(--bg-surface)',
        borderRadius: '16px',
        border: '1px solid var(--border-hairline)',
        padding: '24px',
        boxShadow: 'var(--shadow-sm)',
        display: 'flex',
        flexDirection: 'column',
        gap: '20px',
        color: 'var(--text-primary)',
        position: 'relative',
      }}
    >
      <style>{`
        .btn-shimmer-gold {
          background: var(--brand-amber);
        }
        .sign-card-hover:hover {
          transform: translateY(-2px) !important;
          box-shadow: var(--shadow-md) !important;
          border-color: var(--brand-amber) !important;
        }
      `}</style>

      {/* Header Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '14px',
          paddingBottom: '18px',
          borderBottom: '1px solid var(--border-hairline)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '14px',
              background: 'linear-gradient(135deg, #B45309 0%, #D97706 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FFF',
              boxShadow: '0 4px 14px rgba(180, 83, 9, 0.25)',
            }}
          >
            <Hand size={24} />
          </div>
          <div>
            <h2 style={{ fontSize: '20px', fontWeight: '800', margin: 0, color: 'var(--text-primary)', letterSpacing: '-0.3px' }}>
              ISL Gesture Recognition Hub
            </h2>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '3px 0 0' }}>
              Sub-30ms ISL Random Forest Classifier · SOV Linguistic Grammar Bridge · Multilingual MP3 Speech
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span
            style={{
              padding: '6px 14px',
              borderRadius: '999px',
              background: 'rgba(15, 118, 110, 0.1)',
              color: '#0F766E',
              border: '1px solid rgba(15, 118, 110, 0.25)',
              fontSize: '11px',
              fontWeight: '800',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Radio size={12} /> Sub-30ms Edge • {selectedLanguage}
          </span>
          <span
            style={{
              padding: '6px 12px',
              borderRadius: '999px',
              background: 'rgba(245, 158, 11, 0.15)',
              color: '#92400E',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              fontSize: '11px',
              fontWeight: '800',
            }}
          >
            WCAG 2.1 AAA
          </span>
        </div>
      </div>

      {/* Live MediaPipe Hand Camera + 21-Joint Doctor-to-ISL Avatar */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '18px' }}>
        <div
          style={{
            background: 'rgba(255, 255, 255, 0.78)',
            border: '1px solid rgba(217, 180, 130, 0.45)',
            borderRadius: '18px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ fontSize: '12px', fontWeight: '800', color: '#0F766E', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Live ISL Hand Tracker (WebSocket Stream)
          </div>
          <LiveCameraTracker
            activeSign={currentSign || 'PAIN'}
            onSignDetected={(sign, conf) => {
              if (setCurrentSign) setCurrentSign(sign);
              if (typeof conf === 'number' && setCurrentConfidence) setCurrentConfidence(conf);
              setAccumulatedTokens((prev) => (prev[prev.length - 1] === sign ? prev : [...prev, sign]));
              setLastAddedSign(sign);
            }}
          />
        </div>

        <div
          style={{
            background: 'rgba(255, 255, 255, 0.78)',
            border: '1px solid rgba(217, 180, 130, 0.45)',
            borderRadius: '18px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            <div>
              <div style={{ fontSize: '12px', fontWeight: '800', color: '#B45309', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Doctor-to-ISL 21-Joint Avatar Playback
              </div>
              {doctorGrammarGloss && (
                <div style={{ fontSize: '11px', color: '#78716C', marginTop: '2px' }}>
                  SOV Gloss: <strong style={{ color: '#B45309' }}>{doctorGrammarGloss}</strong>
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
                borderRadius: '8px',
                background: isPlayingSequence ? '#15803D' : '#0F766E',
                color: '#FFFFFF',
                fontSize: '11px',
                fontWeight: '700',
                cursor: doctorGlosses.length === 0 ? 'not-allowed' : 'pointer',
              }}
            >
              <Play size={11} />
              {isPlayingSequence ? `Playing ${activeClipIndex + 1}/${doctorGlosses.length}` : 'Play Sequence'}
            </button>
          </div>

          {setDoctorSpeechInput && handleDoctorToGloss && (
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="text"
                aria-label="Clinician reply text for ISL sign playback"
                value={doctorSpeechInput}
                onChange={(e) => setDoctorSpeechInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleDoctorToGloss()}
                placeholder="Type doctor instruction for ISL avatar..."
                style={{
                  flex: 1,
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: '#FFFFFF',
                  border: '1px solid rgba(217, 180, 130, 0.5)',
                  fontSize: '12px',
                  color: '#1C1917',
                }}
              />
              <button
                type="button"
                onClick={() => handleDoctorToGloss()}
                style={{
                  padding: '8px 14px',
                  borderRadius: '8px',
                  background: '#B45309',
                  color: '#FFFFFF',
                  fontSize: '12px',
                  fontWeight: '700',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <Send size={12} /> Sign
              </button>
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {doctorGlosses.map((g, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveClipIndex(idx)}
                style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  background: activeClipIndex === idx ? '#FEF3C7' : '#FFFFFF',
                  color: activeClipIndex === idx ? '#B45309' : '#57534E',
                  border: `1px solid ${activeClipIndex === idx ? '#B45309' : 'rgba(217, 180, 130, 0.45)'}`,
                  fontSize: '11px',
                  fontWeight: '700',
                }}
              >
                {idx + 1}. {g}
              </button>
            ))}
          </div>

          <IslSignAvatarCanvas
            clips={doctorSignClips}
            glosses={doctorGlosses}
            activeClipIndex={activeClipIndex}
          />
        </div>
      </div>

      {/* Rapid 1-Tap Clinical Sentence Templates Bar */}
      <div>
        <span style={{ fontSize: '11px', fontWeight: '800', color: 'var(--text-muted)', display: 'block', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          1-Tap Rapid Clinical Templates:
        </span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {QUICK_TEMPLATES.map((tmpl, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setAccumulatedTokens(tmpl.tokens)}
              style={{
                padding: '8px 16px',
                borderRadius: '10px',
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border-strong)',
                color: 'var(--brand-amber)',
                fontSize: '12px',
                fontWeight: '700',
                cursor: 'pointer',
                transition: 'all 0.15s',
                boxShadow: '0 2px 6px rgba(180, 83, 9, 0.05)',
              }}
            >
              {tmpl.label}
            </button>
          ))}

          {/* 3D Anatomical Body Map Toggle Button */}
          <button
            type="button"
            onClick={() => setShowBodyMap(!showBodyMap)}
            style={{
              padding: '8px 16px',
              borderRadius: '10px',
              background: showBodyMap ? 'linear-gradient(135deg, #0F766E, #14B8A6)' : 'rgba(15, 118, 110, 0.12)',
              border: '1.5px solid #0F766E',
              color: showBodyMap ? '#FFFFFF' : '#0F766E',
              fontSize: '12px',
              fontWeight: '800',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 2px 8px rgba(15, 118, 110, 0.15)',
            }}
          >
            <Activity size={14} /> {showBodyMap ? 'Hide 3D Body Map' : '3D Human Symptom Map'}
          </button>
        </div>
      </div>

      {/* Interactive 3D Anatomical Body Map Dropdown / Panel */}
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

      {/* Sentence Construction Shelf */}
      <div
        style={{
          padding: '22px',
          borderRadius: '16px',
          background: 'var(--bg-canvas)',
          border: '1px solid var(--border-hairline)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        {/* Header row */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <span style={{ fontSize: '13px', fontWeight: '800', color: 'var(--brand-amber)' }}>
              Sentence Construction Shelf ({accumulatedTokens.length} Gestures Selected)
            </span>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', marginLeft: '10px' }}>
              ISL Grammar Order: Subject -&gt; Object -&gt; Verb/Action
            </span>
          </div>

          {accumulatedTokens.length > 0 && (
            <button
              type="button"
              onClick={() => setAccumulatedTokens([])}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '6px 12px',
                borderRadius: '8px',
                background: 'rgba(220, 38, 38, 0.1)',
                color: '#DC2626',
                border: '1px solid rgba(220, 38, 38, 0.25)',
                fontSize: '11px',
                fontWeight: '700',
                cursor: 'pointer',
              }}
            >
              <Trash2 size={12} /> Clear Shelf
            </button>
          )}
        </div>

        {/* SOV Grammar Builder Ticker */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '10px',
            minHeight: '62px',
            alignItems: 'center',
            padding: '14px 16px',
            borderRadius: '14px',
            background: 'rgba(254, 249, 238, 0.75)',
            border: '1.5px dashed rgba(217, 180, 130, 0.6)',
          }}
        >
          {accumulatedTokens.length === 0 ? (
            <span style={{ fontSize: '13px', color: '#A8A29E', fontStyle: 'italic' }}>
              Tap any gesture card below or use 1-Tap Clinical Templates above to assemble your statement...
            </span>
          ) : (
            accumulatedTokens.map((token, idx) => {
              const isSubject = ['I', 'YOU', 'HE', 'SHE'].includes(token);
              const isPredicate = ['PAIN', 'HURT', 'FEVER', 'HELP', 'BLOOD', 'BREATHE'].includes(token);
              return (
                <div
                  key={idx}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '8px 14px',
                    borderRadius: '10px',
                    background: isPredicate
                      ? 'rgba(220, 38, 38, 0.12)'
                      : isSubject
                      ? 'rgba(245, 158, 11, 0.18)'
                      : 'rgba(15, 118, 110, 0.12)',
                    color: isPredicate ? '#B91C1C' : isSubject ? '#92400E' : '#0F766E',
                    border: `1px solid ${isPredicate ? 'rgba(220,38,38,0.35)' : isSubject ? 'rgba(217,119,6,0.35)' : 'rgba(15,118,110,0.3)'}`,
                    fontWeight: '800',
                    fontSize: '13px',
                    animation: 'slideInRight 0.3s ease-out',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                  }}
                >
                  <span style={{ fontSize: '10px', opacity: 0.6 }}>#{idx + 1}</span>
                  <span>{token}</span>

                  {/* Reorder Left */}
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => handleMoveToken(idx, -1)}
                      style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, opacity: 0.7 }}
                      title="Move left"
                    >
                      <ArrowLeft size={12} />
                    </button>
                  )}

                  {/* Reorder Right */}
                  {idx < accumulatedTokens.length - 1 && (
                    <button
                      type="button"
                      onClick={() => handleMoveToken(idx, 1)}
                      style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, opacity: 0.7 }}
                      title="Move right"
                    >
                      <ArrowRight size={12} />
                    </button>
                  )}

                  {/* Delete */}
                  <button
                    type="button"
                    onClick={() => handleRemoveToken(idx)}
                    style={{ background: 'none', border: 'none', color: '#DC2626', cursor: 'pointer', padding: 0, marginLeft: '3px', opacity: 0.8 }}
                    title="Remove token"
                  >
                    ✕
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* SOV Grammar Timeline Connector */}
        {accumulatedTokens.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingLeft: '4px' }}>
            {['S — Subject', 'O — Object', 'V — Verb'].map((label, i) => (
              <React.Fragment key={label}>
                <span
                  style={{
                    padding: '4px 12px',
                    borderRadius: '20px',
                    background: 'rgba(245, 158, 11, 0.15)',
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    color: '#92400E',
                    fontSize: '11px',
                    fontWeight: '800',
                  }}
                >
                  {label}
                </span>
                {i < 2 && (
                  <span style={{ color: '#B45309', fontSize: '13px', fontWeight: '800' }}>
                    →
                  </span>
                )}
              </React.Fragment>
            ))}
          </div>
        )}

        {/* Grammar Synthesize CTA Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <button
            type="button"
            onClick={() => handleSynthesizeTokens()}
            disabled={isTranslating || accumulatedTokens.length === 0}
            className={accumulatedTokens.length > 0 ? 'btn-shimmer-gold' : ''}
            style={{
              padding: '14px 28px',
              borderRadius: '12px',
              background: accumulatedTokens.length === 0
                ? 'rgba(231, 229, 228, 0.7)'
                : 'linear-gradient(135deg, #B45309 0%, #D97706 100%)',
              color: accumulatedTokens.length === 0 ? '#A8A29E' : '#FFFFFF',
              fontWeight: '800',
              fontSize: '15px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              border: 'none',
              cursor: accumulatedTokens.length === 0 ? 'not-allowed' : 'pointer',
              boxShadow: accumulatedTokens.length > 0 ? '0 8px 24px rgba(180, 83, 9, 0.28)' : 'none',
              transition: 'all 0.2s',
            }}
          >
            <Sparkles size={18} />
            {isTranslating ? 'Synthesizing with Gemini 2.5 Clinical Bridge...' : '⚡ Synthesize Clinical Sentence'}
          </button>

          {translatedResult && (
            <button
              type="button"
              onClick={() => handlePlayAudio(translatedResult)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '14px 24px',
                borderRadius: '12px',
                background: isPlayingAudio ? '#DC2626' : '#0F766E',
                color: '#FFFFFF',
                border: 'none',
                fontSize: '13px',
                fontWeight: '800',
                cursor: 'pointer',
                boxShadow: isPlayingAudio ? '0 4px 14px rgba(220, 38, 38, 0.3)' : '0 4px 14px rgba(15, 118, 110, 0.25)',
              }}
            >
              <Volume2 size={16} />
              {isPlayingAudio ? 'Stop Voice' : '🔊 Speak for Me'}
            </button>
          )}

          {isPlayingAudio && (
            <AudioWaveVisualizer isActive={isPlayingAudio} label="Broadcasting Speech" mode="output" />
          )}
        </div>

        {/* Translation Output Card */}
        {translatedResult && (
          <div
            style={{
              padding: '18px 22px',
              borderRadius: '14px',
              background: 'rgba(255, 255, 255, 0.85)',
              border: '1px solid rgba(217, 180, 130, 0.45)',
              borderLeft: '4px solid #0F766E',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              boxShadow: '0 4px 16px rgba(180, 83, 9, 0.04)',
            }}
          >
            <div style={{ fontSize: '11px', textTransform: 'uppercase', color: '#78716C', fontWeight: '800', letterSpacing: '0.05em' }}>
              Synthesized Patient Statement (English): &quot;{synthesizedText}&quot;
            </div>
            <div style={{ fontSize: '18px', fontWeight: '800', color: '#B45309' }}>
              {translatedResult}
            </div>
          </div>
        )}
      </div>

      {/* Selected Gesture Pose Articulation Inspector */}
      {activePreviewSign && (
        <div
          style={{
            padding: '14px 20px',
            borderRadius: '14px',
            background: 'linear-gradient(135deg, rgba(254, 243, 199, 0.6) 0%, rgba(255, 255, 255, 0.75) 100%)',
            border: '1px solid rgba(217, 119, 6, 0.35)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <span style={{ fontSize: '32px' }}>{activePreviewSign.icon}</span>
            <div>
              <div style={{ fontSize: '14px', fontWeight: '800', color: '#92400E' }}>
                ISL Articulation: {activePreviewSign.sign} ({activePreviewSign.label})
              </div>
              <div style={{ fontSize: '12px', color: '#57534E', marginTop: '2px' }}>
                ✋ <strong>Joint Motion Pose:</strong> {activePreviewSign.pose}
              </div>
            </div>
          </div>
          <span style={{ fontSize: '11px', color: '#0F766E', fontWeight: '800', background: 'rgba(15, 118, 110, 0.1)', padding: '4px 12px', borderRadius: '6px', border: '1px solid rgba(15, 118, 110, 0.25)' }}>
            MediaPipe Keypoints Confirmed
          </span>
        </div>
      )}

      {/* Category Filter Pills */}
      <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px' }}>
        {CATEGORIES.map((cat) => {
          const isActive = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              style={{
                padding: '8px 18px',
                borderRadius: '10px',
                background: isActive
                  ? 'linear-gradient(135deg, #B45309 0%, #D97706 100%)'
                  : 'rgba(255, 255, 255, 0.75)',
                color: isActive ? '#FFFFFF' : '#78716C',
                fontWeight: '800',
                border: `1px solid ${isActive ? '#B45309' : 'rgba(217, 180, 130, 0.4)'}`,
                fontSize: '13px',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s',
                boxShadow: isActive ? '0 4px 12px rgba(180, 83, 9, 0.25)' : 'none',
              }}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Sign Card Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '14px',
        }}
      >
        {filteredVocab.map((item) => {
          const isJustAdded = lastAddedSign === item.sign;
          const isSelected = accumulatedTokens.includes(item.sign);
          return (
            <button
              key={item.sign}
              type="button"
              onClick={() => handleAddToken(item.sign)}
              onMouseEnter={() => setActivePreviewSign(item)}
              className="sign-card-hover touch-target-lg"
              style={{
                background: isSelected
                  ? 'linear-gradient(145deg, #FEF3C7 0%, #FDE68A 100%)'
                  : isJustAdded
                  ? 'rgba(254, 243, 199, 0.7)'
                  : 'rgba(255, 255, 255, 0.8)',
                border: `1.5px solid ${isSelected ? '#B45309' : isJustAdded ? '#F59E0B' : 'rgba(217, 180, 130, 0.4)'}`,
                borderRadius: '16px',
                padding: '18px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                textAlign: 'left',
                cursor: 'pointer',
                transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                boxShadow: isSelected
                  ? '0 6px 20px rgba(180, 83, 9, 0.2)'
                  : '0 4px 14px rgba(180, 83, 9, 0.04)',
                backdropFilter: 'blur(8px)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '38px', lineHeight: 1 }}>{item.icon}</span>
                <span
                  style={{
                    fontSize: '10px',
                    padding: '3px 8px',
                    borderRadius: '6px',
                    background: item.urgency === 'critical'
                      ? 'rgba(220,38,38,0.12)'
                      : item.urgency === 'high'
                      ? 'rgba(245,158,11,0.15)'
                      : 'rgba(15,118,110,0.12)',
                    color: item.urgency === 'critical'
                      ? '#DC2626'
                      : item.urgency === 'high'
                      ? '#B45309'
                      : '#0F766E',
                    border: `1px solid ${item.urgency === 'critical' ? 'rgba(220,38,38,0.25)' : item.urgency === 'high' ? 'rgba(245,158,11,0.3)' : 'rgba(15,118,110,0.25)'}`,
                    fontWeight: '800',
                  }}
                >
                  {item.category}
                </span>
              </div>
              <div style={{ fontSize: '15px', fontWeight: '800', color: '#1C1917', letterSpacing: '-0.2px' }}>
                {item.sign}
              </div>
              <div style={{ fontSize: '12px', color: '#0F766E', fontWeight: '700' }}>
                {item.label}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
