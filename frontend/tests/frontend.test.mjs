import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal Node sandbox mocks for browser globals used by offlineQueue.js
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const dispatchedEvents = [];
globalThis.CustomEvent = class CustomEvent {
  constructor(name) {
    this.type = name;
  }
};
globalThis.window = {
  dispatchEvent: (ev) => dispatchedEvents.push(ev.type),
};

const {
  enqueueOfflineEncounter,
  getPendingOfflineEncounters,
  flushOfflineEncounters,
} = await import('../src/services/offlineQueue.js');

test('offlineQueue enqueues, persists, and flushes partially/completely', async () => {
  store.clear();
  dispatchedEvents.length = 0;

  assert.equal(getPendingOfflineEncounters().length, 0);

  enqueueOfflineEncounter({ patient_id: 'PAT-101', chief_complaint: 'Fever' }, { id: 'PAT-101', name: 'Test 1' });
  enqueueOfflineEncounter({ patient_id: 'PAT-102', chief_complaint: 'Cough' }, { id: 'PAT-102', name: 'Test 2' });
  assert.equal(getPendingOfflineEncounters().length, 2);
  assert.ok(dispatchedEvents.includes('signbridge-offline-queue-changed'));

  // Simulate partial network recovery: first succeeds, second still fails
  let callIdx = 0;
  const partialRes = await flushOfflineEncounters(async (payload) => {
    callIdx += 1;
    if (callIdx === 1) return { consultation_id: `OPD-SYNC-${payload.patient_id}` };
    throw new Error('Network offline');
  });
  assert.equal(partialRes.syncedCount, 1);
  assert.equal(partialRes.remainingCount, 1);
  assert.equal(getPendingOfflineEncounters()[0].payload.patient_id, 'PAT-102');

  // Complete sync on retry
  const fullRes = await flushOfflineEncounters(async (payload) => ({
    consultation_id: `OPD-SYNC-${payload.patient_id}`,
  }));
  assert.equal(fullRes.syncedCount, 1);
  assert.equal(fullRes.remainingCount, 0);
  assert.equal(getPendingOfflineEncounters().length, 0);
});
