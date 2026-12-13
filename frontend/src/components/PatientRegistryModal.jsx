import React, { useState, useEffect } from 'react';
import { X, UserPlus, Check, Users, AlertCircle } from 'lucide-react';
import api from '../services/api';

export default function PatientRegistryModal({
  activePatient,
  onSelectPatient,
  onClose,
}) {
  const [patients, setPatients] = useState(activePatient ? [activePatient] : []);
  const [loading, setLoading] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [name, setName] = useState('');
  const [age, setAge] = useState('34');
  const [bloodGroup, setBloodGroup] = useState('B+');
  const [disabilityType, setDisabilityType] = useState('Deaf & Speech Impaired (ISL Primary)');
  const [allergiesText, setAllergiesText] = useState('');
  const [conditionsText, setConditionsText] = useState('');
  const [phone, setPhone] = useState('+91 98421-99210');
  const [emergencyContact, setEmergencyContact] = useState('Civil Hospital Emergency Desk');

  useEffect(() => {
    let mounted = true;
    api
      .getPatients()
      .then((list) => {
        if (mounted && Array.isArray(list) && list.length > 0) {
          setPatients(list);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!name.trim() || name.trim().length < 2) {
      setErrorMsg('Please enter the patient full name (at least 2 characters).');
      return;
    }
    setErrorMsg('');
    setSubmitting(true);
    try {
      const created = await api.registerPatient({
        name: name.trim(),
        age: Number(age) || 30,
        blood_group: bloodGroup,
        disability_type: disabilityType,
        allergies: allergiesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        chronic_conditions: conditionsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        phone: phone.trim() || '+91 98421-99210',
        emergency_contact: emergencyContact.trim() || 'Civil Hospital Emergency Desk',
      });
      if (created && created.id) {
        setPatients((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
        onSelectPatient(created);
        onClose();
      }
    } catch (err) {
      setErrorMsg(err?.response?.data?.detail || 'Failed to register patient into database.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hospital Patient Registry and Intake"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(24, 24, 27, 0.5)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '20px',
      }}
    >
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-hairline)',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '640px',
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: 'var(--shadow-lg)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--border-hairline)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Users size={18} color="#0F766E" />
            <div>
              <h2 style={{ fontSize: '15px', fontWeight: '700', margin: 0, color: 'var(--text-primary)' }}>
                Hospital Patient Registry &amp; Intake
              </h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>
                Switch active patient or register a new inpatient/outpatient profile in SQLite.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Patient Registry modal"
            title="Close Patient Registry modal"
            style={{ background: 'transparent', color: 'var(--text-muted)', padding: '4px' }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Mode Toggle Tabs */}
        <div
          style={{
            display: 'flex',
            gap: '8px',
            padding: '12px 20px',
            background: 'var(--bg-canvas)',
            borderBottom: '1px solid var(--border-hairline)',
          }}
        >
          <button
            type="button"
            onClick={() => setShowCreateForm(false)}
            style={{
              padding: '6px 14px',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: '600',
              background: !showCreateForm ? 'var(--brand-teal)' : 'var(--bg-surface)',
              color: !showCreateForm ? '#FFFFFF' : 'var(--text-secondary)',
              border: `1px solid ${!showCreateForm ? 'var(--brand-teal)' : 'var(--border-hairline)'}`,
            }}
          >
            Registered Patients ({patients.length})
          </button>
          <button
            type="button"
            onClick={() => setShowCreateForm(true)}
            style={{
              padding: '6px 14px',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: '600',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: showCreateForm ? 'var(--brand-teal)' : 'var(--bg-surface)',
              color: showCreateForm ? '#FFFFFF' : 'var(--text-secondary)',
              border: `1px solid ${showCreateForm ? 'var(--brand-teal)' : 'var(--border-hairline)'}`,
            }}
          >
            <UserPlus size={14} /> Register New Patient
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '18px 20px', overflowY: 'auto', flex: 1 }}>
          {!showCreateForm ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {loading && (
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Loading patient directory...</div>
              )}
              {patients.map((p) => {
                const isSelected = activePatient?.id === p.id;
                return (
                  <div
                    key={p.id}
                    onClick={() => {
                      onSelectPatient(p);
                      onClose();
                    }}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '10px',
                      background: isSelected ? 'var(--brand-teal-light)' : 'var(--bg-canvas)',
                      border: `1px solid ${isSelected ? 'var(--brand-teal)' : 'var(--border-hairline)'}`,
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '14px', fontWeight: '700', color: 'var(--text-primary)' }}>
                          {p.name}
                        </span>
                        <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                          {p.id} · ABHA {p.abha_id}
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '3px' }}>
                        {p.age} yrs · {p.blood_group} · {p.disability_type}
                      </div>
                      {Array.isArray(p.allergies) && p.allergies.length > 0 && (
                        <div style={{ marginTop: '5px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          {p.allergies.map((a, idx) => (
                            <span
                              key={idx}
                              style={{
                                fontSize: '10px',
                                fontWeight: '700',
                                padding: '2px 7px',
                                borderRadius: '999px',
                                background: '#FEF2F2',
                                color: '#B91C1C',
                                border: '1px solid #FECACA',
                              }}
                            >
                              Allergy: {a}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    {isSelected && (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontSize: '11px',
                          fontWeight: '700',
                          color: 'var(--brand-teal)',
                        }}
                      >
                        <Check size={15} /> Active
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {errorMsg && (
                <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <AlertCircle size={14} /> {errorMsg}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '10px' }}>
                <div>
                  <label htmlFor="patient-full-name-input" style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Full Name *
                  </label>
                  <input
                    id="patient-full-name-input"
                    aria-label="Patient Full Name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Priya Patnaik"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--border-strong)', fontSize: '13px' }}
                  />
                </div>
                <div>
                  <label htmlFor="patient-age-input" style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Age
                  </label>
                  <input
                    id="patient-age-input"
                    aria-label="Patient Age"
                    type="number"
                    min="0"
                    max="120"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--border-strong)', fontSize: '13px' }}
                  />
                </div>
                <div>
                  <label htmlFor="patient-blood-group-select" style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Blood Group
                  </label>
                  <select
                    id="patient-blood-group-select"
                    aria-label="Blood Group"
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value)}
                    style={{ width: '100%', padding: '9px 10px', borderRadius: '8px', border: '1px solid var(--border-strong)', fontSize: '13px', background: '#fff' }}
                  >
                    {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((bg) => (
                      <option key={bg} value={bg}>{bg}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="patient-disability-select" style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                  Accessibility Profile
                </label>
                <select
                  id="patient-disability-select"
                  aria-label="Accessibility Profile"
                  value={disabilityType}
                  onChange={(e) => setDisabilityType(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--border-strong)', fontSize: '13px', background: '#fff' }}
                >
                  <option value="Deaf & Speech Impaired (ISL Primary)">Deaf &amp; Speech Impaired (ISL Primary)</option>
                  <option value="Blind / Low-Vision">Blind / Low-Vision</option>
                  <option value="Motor-Impaired (Face/Gaze Input)">Motor-Impaired (Face/Gaze Input)</option>
                  <option value="Elderly / Regional Language Support">Elderly / Regional Language Support</option>
                  <option value="General Outpatient">General Outpatient</option>
                </select>
              </div>

              <div>
                <label htmlFor="patient-allergies-input" style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                  Documented Allergies (comma-separated, e.g., Penicillin, Aspirin)
                </label>
                <input
                  id="patient-allergies-input"
                  aria-label="Documented Allergies"
                  type="text"
                  value={allergiesText}
                  onChange={(e) => setAllergiesText(e.target.value)}
                  placeholder="e.g., Sulfa, Ibuprofen"
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--border-strong)', fontSize: '13px' }}
                />
              </div>

              <div>
                <label htmlFor="patient-conditions-input" style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                  Chronic Conditions (comma-separated)
                </label>
                <input
                  id="patient-conditions-input"
                  aria-label="Chronic Conditions"
                  type="text"
                  value={conditionsText}
                  onChange={(e) => setConditionsText(e.target.value)}
                  placeholder="e.g., Type 2 Diabetes, Hypertension"
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--border-strong)', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label htmlFor="patient-phone-input" style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Patient Phone
                  </label>
                  <input
                    id="patient-phone-input"
                    aria-label="Patient Phone"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98..."
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--border-strong)', fontSize: '13px' }}
                  />
                </div>
                <div>
                  <label htmlFor="patient-emergency-contact-input" style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                    Emergency / Guardian Contact
                  </label>
                  <input
                    id="patient-emergency-contact-input"
                    aria-label="Emergency or Guardian Contact"
                    type="text"
                    value={emergencyContact}
                    onChange={(e) => setEmergencyContact(e.target.value)}
                    placeholder="Guardian name & phone"
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '8px', border: '1px solid var(--border-strong)', fontSize: '13px' }}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                style={{
                  marginTop: '6px',
                  padding: '11px 18px',
                  borderRadius: '10px',
                  background: 'var(--brand-teal)',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: '700',
                  cursor: submitting ? 'not-allowed' : 'pointer',
                }}
              >
                {submitting ? 'Registering Patient...' : 'Register & Activate Patient'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
