const STORAGE_KEY = 'signbridge_offline_encounters_v1';

export function getPendingOfflineEncounters() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineEncounter(payload, activePatient) {
  const existing = getPendingOfflineEncounters();
  const localId = `OFFLINE-OPD-${Date.now()}`;
  const entry = {
    localId,
    queuedAt: new Date().toISOString(),
    patientSnapshot: {
      id: activePatient?.id || 'PAT-9842',
      name: activePatient?.name || 'Patient',
      abha_id: activePatient?.abha_id || '',
      age: activePatient?.age || 30,
      blood_group: activePatient?.blood_group || 'O+',
      allergies: activePatient?.allergies || [],
    },
    payload,
  };
  existing.push(entry);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(existing));
    window.dispatchEvent(new CustomEvent('signbridge-offline-queue-changed'));
  } catch { /* storage quota fallback */ }
  return entry;
}

export async function flushOfflineEncounters(createConsultationFn) {
  const queue = getPendingOfflineEncounters();
  if (queue.length === 0) {
    return { syncedCount: 0, remainingCount: 0, syncedSlips: [] };
  }

  const remaining = [];
  const syncedSlips = [];

  for (const item of queue) {
    try {
      const saved = await createConsultationFn(item.payload);
      if (saved && saved.consultation_id) {
        syncedSlips.push(saved);
      }
    } catch {
      remaining.push(item);
    }
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
    window.dispatchEvent(new CustomEvent('signbridge-offline-queue-changed'));
  } catch { /* ignore */ }

  return {
    syncedCount: syncedSlips.length,
    remainingCount: remaining.length,
    syncedSlips,
  };
}
