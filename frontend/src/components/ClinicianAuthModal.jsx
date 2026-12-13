import React, { useState, useEffect, useCallback } from 'react';
import { ShieldCheck, Lock, FileCheck2, RefreshCw, X, AlertCircle } from 'lucide-react';
import api from '../services/api';

const ROLE_PRESETS = [
  { id: 'kiosk', label: 'Hospital Kiosk Terminal', needsPin: false, defaultName: 'Hospital Kiosk Terminal' },
  { id: 'nurse', label: 'Staff Nurse (Triage Desk)', needsPin: true, defaultName: 'Nurse Priya Das', hint: '2210' },
  { id: 'clinician', label: 'Attending Clinician (MD)', needsPin: true, defaultName: 'Dr. Anjali Mishra (MD)', hint: '4421' },
  { id: 'admin', label: 'Medical Superintendent', needsPin: true, defaultName: 'Dr. S. Mahanta (Admin)', hint: '9900' },
];

export default function ClinicianAuthModal({ authSession, onAuthSuccess, onLogout, onClose, inline = false }) {
  const [role, setRole] = useState(authSession?.role || 'clinician');
  const [actorName, setActorName] = useState(authSession?.actor_name || 'Dr. Anjali Mishra (MD)');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [auditEntries, setAuditEntries] = useState([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [showDemoPins, setShowDemoPins] = useState(false);

  const selectedPreset = ROLE_PRESETS.find((r) => r.id === role) || ROLE_PRESETS[2];
  const canViewAudit = authSession && ['clinician', 'admin'].includes(authSession.role);

  useEffect(() => {
    let active = true;
    api.getAuthConfig()
      .then((cfg) => {
        if (active && cfg && typeof cfg.show_demo_pins === 'boolean') {
          setShowDemoPins(cfg.show_demo_pins);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const fetchAudit = useCallback(async () => {
    if (!canViewAudit) return;
    setLoadingAudit(true);
    try {
      const data = await api.getAuditLogs(15);
      setAuditEntries(data?.entries || []);
    } catch {
      setAuditEntries([]);
    } finally {
      setLoadingAudit(false);
    }
  }, [canViewAudit]);

  useEffect(() => {
    if (!canViewAudit) return;
    let active = true;
    api.getAuditLogs(15)
      .then((data) => {
        if (active) setAuditEntries(data?.entries || []);
      })
      .catch(() => {
        if (active) setAuditEntries([]);
      });
    return () => { active = false; };
  }, [canViewAudit]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.loginRole(role, actorName, pin);
      onAuthSuccess(res);
    } catch (err) {
      setError(err?.response?.data?.detail || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const cardContent = (
    <div style={{ width: '100%', maxWidth: '580px', maxHeight: inline ? 'none' : '88vh', overflowY: inline ? 'visible' : 'auto', background: 'var(--bg-surface)', borderRadius: '14px', border: '1px solid var(--border-strong)', boxShadow: 'var(--shadow-lg)', padding: '22px', color: 'var(--text-primary)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '12px', borderBottom: '1px solid var(--border-hairline)', marginBottom: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ShieldCheck size={20} color="var(--brand-teal)" />
          <h2 style={{ fontSize: '15px', fontWeight: '800', margin: 0 }}>Clinical RBAC Session &amp; Audit Log</h2>
        </div>
        {!inline && (
          <button type="button" onClick={onClose} aria-label="Close Clinical RBAC modal" title="Close Clinical RBAC modal" style={{ background: 'var(--bg-canvas)', padding: '6px', borderRadius: '8px', color: 'var(--text-secondary)' }}>
            <X size={16} />
          </button>
        )}
      </div>

        {/* Role Login Form */}
        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '18px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label htmlFor="clinical-role-select" style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Select Clinical Role</label>
              <select
                id="clinical-role-select"
                aria-label="Select Clinical Role"
                value={role}
                onChange={(e) => {
                  const next = ROLE_PRESETS.find((r) => r.id === e.target.value);
                  setRole(e.target.value);
                  if (next) setActorName(next.defaultName);
                }}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-strong)', fontSize: '12px', background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
              >
                {ROLE_PRESETS.map((r) => (
                  <option key={r.id} value={r.id}>{r.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="clinical-actor-name-input" style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Clinician / Operator Name</label>
              <input
                id="clinical-actor-name-input"
                aria-label="Clinician or Operator Name"
                type="text"
                value={actorName}
                onChange={(e) => setActorName(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-strong)', fontSize: '12px', background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
              />
            </div>
          </div>

          {selectedPreset.needsPin && (
            <div>
              <label htmlFor="clinical-staff-pin-input" style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>
                Staff Verification PIN
                {showDemoPins && (
                  <> (Dev PIN: <code style={{ fontFamily: 'var(--font-mono)' }}>{selectedPreset.hint}</code>)</>
                )}
              </label>
              <input
                id="clinical-staff-pin-input"
                aria-label="Staff Verification PIN"
                type="password"
                value={pin}
                placeholder="Enter PIN"
                onChange={(e) => setPin(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border-strong)', fontSize: '12px', background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
              />
            </div>
          )}

          {error && (
            <div style={{ padding: '8px 10px', borderRadius: '8px', background: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <AlertCircle size={14} /> {error}
            </div>
          )}

          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
            {authSession && (
              <button
                type="button"
                onClick={onLogout}
                style={{ padding: '8px 12px', borderRadius: '8px', background: 'var(--bg-canvas)', border: '1px solid var(--border-strong)', color: 'var(--text-secondary)', fontSize: '12px', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '5px' }}
              >
                <Lock size={13} /> Sign Out
              </button>
            )}
            <button
              type="submit"
              disabled={loading}
              style={{ padding: '8px 16px', borderRadius: '8px', background: 'var(--brand-teal)', color: '#fff', fontSize: '12px', fontWeight: '700' }}
            >
              {loading ? 'Authenticating...' : 'Activate Role Session'}
            </button>
          </div>
        </form>

        {/* Immutable Audit Trail (Visible to Clinician/Admin) */}
        <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: '800' }}>
              <FileCheck2 size={15} color="var(--brand-teal)" />
              Immutable Clinical Audit Trail (DPDP 2023)
            </div>
            {canViewAudit && (
              <button type="button" onClick={fetchAudit} style={{ background: 'transparent', fontSize: '11px', fontWeight: '700', color: 'var(--brand-teal)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <RefreshCw size={12} /> Refresh
              </button>
            )}
          </div>

          {!canViewAudit ? (
            <div style={{ padding: '10px 12px', borderRadius: '8px', background: 'var(--bg-canvas)', fontSize: '12px', color: 'var(--text-muted)' }}>
              Sign in as Attending Clinician or Admin{showDemoPins ? <> (Dev PIN <code style={{ fontFamily: 'var(--font-mono)' }}>4421</code>)</> : ''} to inspect tamper-evident SHA-256 audit entries and digitally sign OPD prescriptions.
            </div>
          ) : loadingAudit ? (
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Loading audit logs...</div>
          ) : auditEntries.length === 0 ? (
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No audit entries recorded yet. Save an encounter or register a patient to record an entry.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '190px', overflowY: 'auto' }}>
              {auditEntries.map((entry) => (
                <div key={entry.id} style={{ padding: '8px 10px', borderRadius: '8px', background: 'var(--bg-canvas)', border: '1px solid var(--border-hairline)', fontSize: '11px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: '700' }}>
                    <span style={{ color: 'var(--brand-teal)' }}>{entry.action}</span>
                    <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{entry.created_at?.slice(11, 19)} UTC</span>
                  </div>
                  <div style={{ color: 'var(--text-secondary)', marginTop: '2px' }}>
                    {entry.actor_name} ({entry.actor_role}) · {entry.resource_type}: <code style={{ fontFamily: 'var(--font-mono)' }}>{entry.resource_id}</code>
                  </div>
                  <div style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: '10px', marginTop: '2px' }}>
                    SHA256: {entry.entry_hash?.slice(0, 24)}...
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
  );

  if (inline) {
    return cardContent;
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Clinical RBAC Session and Audit Log" style={{ position: 'fixed', inset: 0, background: 'rgba(24,24,27,0.65)', backdropFilter: 'blur(6px)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      {cardContent}
    </div>
  );
}
