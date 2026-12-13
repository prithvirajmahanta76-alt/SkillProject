import React, { useState } from 'react';
import { Printer, QrCode, X, ShieldCheck, FileCode2, Lock } from 'lucide-react';
import api from '../services/api';

/**
 * OpdSlipModal
 * Authentic Bilingual Thermal Hospital OPD Consultation Slip with Clinician Sign-Off & HL7 FHIR R4 Export
 */
export default function OpdSlipModal({ onClose, slipData, authSession, onSlipUpdated, onRequireClinicianAuth }) {
  const [fallbackDate] = useState(() => new Date().toLocaleString('en-IN'));
  const [fhirBundle, setFhirBundle] = useState(null);
  const [isExportingFhir, setIsExportingFhir] = useState(false);
  const [isSigningOff, setIsSigningOff] = useState(false);
  const [actionMsg, setActionMsg] = useState('');

  const data = slipData || {
    hospitalName: 'GOVERNMENT CIVIL HOSPITAL',
    opdId: 'OPD-CIVIL-1794156577',
    date: fallbackDate,
    patientName: 'Rahul Sahoo',
    ageGender: '28 Yrs / O+',
    abhaNumber: '91-4829-1039-4820',
    ward: 'General Medicine OPD - Unit 4',
    doctor: 'Dr. Anjali Mishra (MD, General Medicine)',
    chiefComplaints: 'Severe acute abdominal pain for 2 days',
    regionalComplaint: 'डॉक्टर साहब, मेरे पेट में बहुत तेज़ दर्द हो रहा है।',
    icd10: 'R10.9 (Unspecified Abdominal Pain)',
    vitals: 'BP: 124/82 mmHg | Pulse: 78 bpm | SpO2: 98%',
    allergies: 'CLEARED (Documented Allergies Avoided: Penicillin, Amoxicillin)',
    verificationStatus: 'PENDING_SIGN_OFF',
    signedByClinician: null,
    clinicianSignatureHash: null,
    medications: [
      { name: 'Tab. Dolo 650 (Paracetamol)', dosage: '1 tablet twice daily as needed', duration: '3 Days' },
      { name: 'Tab. Pantocid 40 (Pantoprazole)', dosage: '1 tablet daily before breakfast', duration: '5 Days' },
    ],
  };

  const isSigned = data.verificationStatus === 'VERIFIED_SIGNED' || Boolean(data.signedByClinician);
  const canSign = authSession && ['clinician', 'admin'].includes(authSession.role);
  const isPersistedConsult = Boolean(data.opdId) && !data.opdId.startsWith('DRAFT-') && !data.opdId.startsWith('OFFLINE-');

  const handleClinicianSignOff = async () => {
    if (!isPersistedConsult) {
      setActionMsg('Save the consultation to the database first before applying clinician digital sign-off.');
      return;
    }
    if (!canSign) {
      if (onRequireClinicianAuth) onRequireClinicianAuth();
      return;
    }
    setIsSigningOff(true);
    setActionMsg('');
    try {
      const updated = await api.signOffConsultation(data.opdId);
      if (onSlipUpdated) onSlipUpdated(updated);
      setActionMsg(`Digitally signed by ${updated.signed_by_clinician || authSession.actor_name}.`);
    } catch (err) {
      setActionMsg(err?.response?.data?.detail || 'Sign-off requires a persisted encounter.');
    } finally {
      setIsSigningOff(false);
    }
  };

  const handleExportFhir = async () => {
    if (!isPersistedConsult) {
      setActionMsg('FHIR R4 bundle is available for persisted encounters (click Save Consultation first).');
      return;
    }
    setIsExportingFhir(true);
    setActionMsg('');
    try {
      const bundle = await api.getConsultationFhir(data.opdId);
      setFhirBundle(bundle);
    } catch {
      setActionMsg('FHIR R4 bundle is available for persisted encounters (click Save Consultation first).');
    } finally {
      setIsExportingFhir(false);
    }
  };

  return (
    <div
      className="print-modal-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(28, 25, 23, 0.75)',
        backdropFilter: 'blur(16px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
      }}
      onClick={onClose}
    >
      <div
        className="print-modal-sheet"
        style={{
          background: 'linear-gradient(135deg, #FAF6EE 0%, #F5ECE0 100%)',
          borderRadius: '24px',
          border: '1px solid rgba(255, 255, 255, 0.9)',
          boxShadow: '0 30px 80px -20px rgba(0, 0, 0, 0.6)',
          maxWidth: '520px',
          width: '100%',
          padding: '28px',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px',
          maxHeight: '90vh',
          overflowY: 'auto',
          position: 'relative',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header bar */}
        <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Printer size={20} color="#B45309" />
            <h3 style={{ fontSize: '18px', fontWeight: '800', margin: 0, color: '#1C1917' }}>
              Bilingual Thermal OPD Slip
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close OPD Slip modal"
            title="Close OPD Slip modal"
            style={{
              background: 'rgba(217, 180, 130, 0.25)',
              border: 'none',
              borderRadius: '8px',
              padding: '6px',
              cursor: 'pointer',
              color: '#1C1917',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* ── THERMAL RECEIPT CONTAINER ── */}
        <div
          style={{
            background: '#FFFFFF',
            borderRadius: '12px',
            border: '1px dashed #D97706',
            boxShadow: '0 10px 30px rgba(180, 83, 9, 0.08)',
            padding: '22px',
            fontFamily: 'JetBrains Mono, Menlo, monospace',
            color: '#1C1917',
            fontSize: '12px',
            lineHeight: 1.45,
            position: 'relative',
          }}
        >
          {/* Hospital Header */}
          <div style={{ textAlign: 'center', borderBottom: '1px dashed #A8A29E', paddingBottom: '12px', marginBottom: '12px' }}>
            <div style={{ fontSize: '15px', fontWeight: '900', letterSpacing: '0.04em', color: '#0F766E' }}>
              {data.hospitalName}
            </div>
            <div style={{ fontSize: '10px', color: '#78716C' }}>
              AYUSHMAN BHARAT DIGITAL MISSION (ABDM) COMPLIANT
            </div>
            <div style={{ fontSize: '11px', fontWeight: '700', marginTop: '4px', color: '#B45309' }}>
              OPD TOKEN: {data.opdId}
            </div>
            <div style={{ fontSize: '10px', color: '#78716C' }}>Date: {data.date}</div>
          </div>

          {/* Patient Bio */}
          <div style={{ borderBottom: '1px dashed #A8A29E', paddingBottom: '10px', marginBottom: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span><strong>Patient:</strong> {data.patientName}</span>
              <span><strong>Age/Sex:</strong> {data.ageGender}</span>
            </div>
            <div><strong>ABHA:</strong> {data.abhaNumber}</div>
            <div><strong>Ward/Room:</strong> {data.ward}</div>
            <div><strong>Attending MD:</strong> {data.doctor}</div>
          </div>

          {/* Vitals & Allergy Hazard Alert */}
          <div style={{ borderBottom: '1px dashed #A8A29E', paddingBottom: '10px', marginBottom: '10px' }}>
            <div style={{ fontSize: '11px', color: '#0F766E', fontWeight: '700' }}>
              {data.vitals}
            </div>
            <div style={{ marginTop: '4px', padding: '4px 8px', borderRadius: '4px', background: '#FEE2E2', border: '1px solid #F87171', color: '#991B1B', fontWeight: '800', fontSize: '10px' }}>
              ⚠️ {data.allergies}
            </div>
          </div>

          {/* Diagnosis & ICD-10 */}
          <div style={{ borderBottom: '1px dashed #A8A29E', paddingBottom: '10px', marginBottom: '10px' }}>
            <div><strong>Chief Complaint:</strong> {data.chiefComplaints}</div>
            {data.regionalComplaint && (
              <div style={{ fontSize: '11px', color: '#B45309', marginTop: '2px' }}>
                <strong>Regional Note:</strong> {data.regionalComplaint}
              </div>
            )}
            <div style={{ color: '#0F766E', fontWeight: '700', marginTop: '2px' }}>
              Diagnosis (ICD-10): {data.icd10}
            </div>
          </div>

          {/* Prescriptions (Rx) */}
          <div style={{ borderBottom: '1px dashed #A8A29E', paddingBottom: '10px', marginBottom: '10px' }}>
            <div style={{ fontWeight: '900', fontSize: '13px', color: '#B45309', marginBottom: '4px' }}>
              ℞ PRESCRIPTION / दवाएं (Bilingual):
            </div>
            {data.medications.map((med, i) => (
              <div key={i} style={{ marginBottom: '6px' }}>
                <div style={{ fontWeight: '800', color: '#1C1917' }}>
                  {i + 1}. {med.name} ({med.duration})
                </div>
                <div style={{ fontSize: '11px', color: '#57534E', paddingLeft: '12px' }}>
                  ➔ {med.dosage}
                </div>
              </div>
            ))}
          </div>

          {/* Bottom QR + Doctor Signature */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '6px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{ padding: '4px', background: '#F5F5F4', borderRadius: '6px', border: '1px solid #D6D3D1' }}>
                <QrCode size={40} color="#0F766E" />
              </div>
              <div style={{ fontSize: '9px', color: '#78716C' }}>
                Pharmacy QR Scan<br />Auto-Dispense Ready
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '11px', fontWeight: '800', color: isSigned ? '#0F766E' : '#B45309' }}>
                {isSigned ? `Verified & Signed (${data.signedByClinician || data.doctor})` : 'Pending Clinician Verification'}
              </div>
              <div style={{ fontSize: '9px', color: '#78716C' }}>
                {data.clinicianSignatureHash
                  ? `Sig: ${data.clinicianSignatureHash.slice(0, 14)}...`
                  : data.opdId?.startsWith('OFFLINE-')
                    ? 'Queued Offline (Sync Pending)'
                    : 'ABDM FHIR R4 Ready'}
              </div>
            </div>
          </div>
        </div>

        {actionMsg && (
          <div style={{ marginBottom: '10px', padding: '7px 10px', borderRadius: '8px', background: '#F0FDFA', border: '1px solid #99F6E4', color: '#0F766E', fontSize: '11px', fontWeight: '700' }}>
            {actionMsg}
          </div>
        )}

        {fhirBundle && (
          <div style={{ marginBottom: '12px', background: '#18181B', color: '#A7F3D0', padding: '10px', borderRadius: '10px', maxHeight: '160px', overflow: 'auto', fontSize: '10px', fontFamily: 'var(--font-mono)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px', color: '#FDE68A', fontWeight: '700' }}>
              <span>HL7 FHIR R4 DocumentBundle ({fhirBundle.entry?.length || 0} resources)</span>
              <button type="button" onClick={() => setFhirBundle(null)} style={{ background: 'transparent', color: '#fff', fontSize: '10px' }}>Hide</button>
            </div>
            <pre style={{ margin: 0 }}>{JSON.stringify(fhirBundle, null, 2)}</pre>
          </div>
        )}

        {/* Modal Action Buttons */}
        <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => window.print()}
              style={{
                padding: '9px 14px',
                borderRadius: '10px',
                background: 'linear-gradient(135deg, #B45309 0%, #D97706 100%)',
                color: '#FFFFFF',
                border: 'none',
                fontSize: '12px',
                fontWeight: '800',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <Printer size={14} /> Print Slip
            </button>

            {!isSigned && (
              <button
                type="button"
                onClick={handleClinicianSignOff}
                disabled={isSigningOff}
                style={{
                  padding: '9px 13px',
                  borderRadius: '10px',
                  background: '#0F766E',
                  color: '#FFFFFF',
                  border: 'none',
                  fontSize: '12px',
                  fontWeight: '800',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                {canSign ? <ShieldCheck size={14} /> : <Lock size={14} />}
                {isSigningOff ? 'Signing...' : canSign ? 'Sign & Lock Rx' : 'Clinician Sign-Off'}
              </button>
            )}

            <button
              type="button"
              onClick={handleExportFhir}
              disabled={isExportingFhir}
              style={{
                padding: '9px 12px',
                borderRadius: '10px',
                background: '#FFFFFF',
                color: '#0F766E',
                border: '1px solid #0F766E',
                fontSize: '12px',
                fontWeight: '700',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <FileCode2 size={14} /> {isExportingFhir ? 'Loading...' : 'HL7 FHIR R4'}
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close OPD Slip modal"
            title="Close OPD Slip modal"
            style={{
              padding: '9px 16px',
              borderRadius: '10px',
              background: 'rgba(217, 180, 130, 0.25)',
              color: '#1C1917',
              border: 'none',
              fontSize: '12px',
              fontWeight: '800',
              cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
