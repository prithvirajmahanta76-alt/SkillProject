import fs from 'node:fs';
import path from 'node:path';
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
const {
  isAuthenticatedSession,
  loadStoredAuthSession,
  persistAuthSession,
  clearAuthSession,
} = await import('../src/services/authGate.js');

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

test('authGate denies anonymous visitors and prevents preloaded named PHI in App.jsx', () => {
  store.clear();

  // Anonymous or tokenless legacy session must NOT pass authentication gate
  assert.equal(loadStoredAuthSession(globalThis.localStorage), null);
  assert.equal(isAuthenticatedSession(null), false);
  assert.equal(isAuthenticatedSession({ role: 'kiosk', actor_name: 'Hospital Kiosk Terminal' }), false);

  // Authenticated session persists and clears cleanly
  const validSession = { role: 'clinician', actor_name: 'Dr. Test', access_token: 'hdr.payload.sig' };
  persistAuthSession(validSession, globalThis.localStorage);
  assert.equal(isAuthenticatedSession(loadStoredAuthSession(globalThis.localStorage)), true);

  clearAuthSession(globalThis.localStorage);
  assert.equal(loadStoredAuthSession(globalThis.localStorage), null);

  // Verify App.jsx opens public non-PHI Walk-in workspace and gates all patient records/ABHA/OPD behind auth
  const appSource = fs.readFileSync(path.resolve('src/App.jsx'), 'utf8');
  assert.ok(appSource.includes('Public Walk-in Demo'));
  assert.ok(appSource.includes('if (!isAuthenticatedSession(authSession))'));
  assert.ok(appSource.includes('useState(null)'));

  const checkedFiles = [
    'src/App.jsx',
    'src/components/AmbientScribe.jsx',
    'src/components/CivicLegalDesk.jsx',
    'src/components/RehabDigitalTwin.jsx',
    'src/components/AbhaSmartCardModal.jsx',
    'src/components/OpdSlipModal.jsx',
  ];
  for (const rel of checkedFiles) {
    const content = fs.readFileSync(path.resolve(rel), 'utf8');
    for (const phi of [
      'Rahul Sahoo',
      'Abhishek Pattnaik',
      '91-4829-1039-4820',
      '91-8421-9921-1049',
      'Doctor, I am experiencing severe stomach pain.',
      'penicillin allergy',
    ]) {
      assert.equal(content.includes(phi), false, `${rel} unexpectedly contains hardcoded PHI: ${phi}`);
    }
  }
});

test('CSS root theme tokens meet WCAG 2.0 AA >= 4.5:1 color contrast', () => {
  const css = fs.readFileSync(path.resolve('src/index.css'), 'utf8');
  const rootMatch = css.match(/:root\s*\{([\s\S]*?)\}/);
  assert.ok(rootMatch, ':root tokens block missing');
  const vars = {};
  for (const [, name, val] of rootMatch[1].matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    vars[name] = val;
  }
  const relLum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const l1 = Math.max(relLum(a), relLum(b));
    const l2 = Math.min(relLum(a), relLum(b));
    return (l1 + 0.05) / (l2 + 0.05);
  };

  for (const bgKey of ['--bg-canvas', '--bg-surface', '--bg-subtle']) {
    for (const fgKey of ['--text-primary', '--text-secondary', '--text-muted', '--brand-teal']) {
      const ratio = contrast(vars[fgKey], vars[bgKey]);
      assert.ok(ratio >= 4.5, `${fgKey} (${vars[fgKey]}) on ${bgKey} (${vars[bgKey]}) contrast ${ratio.toFixed(2)} < 4.5`);
    }
  }
  assert.ok(contrast('#FFFFFF', vars['--brand-teal']) >= 4.5);
  assert.ok(contrast('#FFFFFF', vars['--status-success']) >= 4.5);
});

test('all <select> elements across JSX have accessible names', () => {
  const srcRoot = path.resolve('src');
  const jsxFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.jsx')) jsxFiles.push(full);
    }
  };
  walk(srcRoot);

  const missing = [];
  for (const file of jsxFiles) {
    const src = fs.readFileSync(file, 'utf8');
    for (const match of src.matchAll(/<select\b([^>]*)>/g)) {
      const attrs = match[1];
      if (!/aria-label=|aria-labelledby=/.test(attrs)) {
        missing.push(`${path.relative(srcRoot, file)} (${attrs.trim().slice(0, 60)})`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

test('all icon-only <button> elements across JSX have discernible aria-label', () => {
  const srcRoot = path.resolve('src');
  const jsxFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.jsx')) jsxFiles.push(full);
    }
  };
  walk(srcRoot);

  const missing = [];
  for (const file of jsxFiles) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
      const attrs = m[1];
      const stripped = m[2].replace(/<[^>]+>/g, '').trim();
      if (!stripped && !/aria-label=|aria-labelledby=/.test(attrs)) {
        missing.push(path.relative(srcRoot, file));
      }
    }
  }
  assert.deepEqual(missing, []);
});

test('all <input> and <textarea> elements have aria-label, modals have landmarks/h2, and SEO assets exist', () => {
  const srcRoot = path.resolve('src');
  const jsxFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.jsx')) jsxFiles.push(full);
    }
  };
  walk(srcRoot);

  const missingLabels = [];
  for (const file of jsxFiles) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/<(input|textarea)\b([^>]*)>/g)) {
      const attrs = m[2];
      if (/type=["']hidden["']/.test(attrs)) continue;
      if (!/aria-label=|aria-labelledby=/.test(attrs)) {
        missingLabels.push(`${path.relative(srcRoot, file)} (<${m[1]}>)`);
      }
    }
  }
  assert.deepEqual(missingLabels, []);

  // Heading order & dialog landmarks
  const appSrc = fs.readFileSync(path.resolve('src/App.jsx'), 'utf8');
  assert.ok(appSrc.includes('<h1 '), 'App.jsx header must render an h1');
  assert.ok(appSrc.includes('<aside aria-label='), 'Sidebar must be a labeled aside landmark');
  for (const modalFile of ['AbhaSmartCardModal.jsx', 'OpdSlipModal.jsx', 'PatientRegistryModal.jsx', 'ClinicianAuthModal.jsx']) {
    const mSrc = fs.readFileSync(path.resolve(`src/components/${modalFile}`), 'utf8');
    assert.ok(mSrc.includes('role="dialog"'), `${modalFile} missing dialog landmark`);
    assert.ok(mSrc.includes('<h2 '), `${modalFile} should use h2 to follow App h1 without skipping`);
  }

  // SEO meta tags, CSP fallback, robots.txt, and og-image.jpg
  const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
  assert.ok(html.includes('<meta\n      name="description"') || html.includes('name="description"'));
  assert.ok(html.includes('rel="canonical"'));
  assert.ok(html.includes('property="og:title"'));
  assert.ok(html.includes('property="og:description"'));
  assert.ok(html.includes('property="og:image"'));
  assert.ok(html.includes('http-equiv="Content-Security-Policy"'));
  assert.ok(fs.existsSync(path.resolve('public/robots.txt')));
  assert.ok(fs.existsSync(path.resolve('public/og-image.jpg')));
});

test('normalizeApiBaseUrl appends /api when VITE_API_BASE_URL omits it', async () => {
  const { normalizeApiBaseUrl } = await import('../src/services/api.js');
  assert.equal(
    normalizeApiBaseUrl('https://signbridge-api-j8ov.onrender.com'),
    'https://signbridge-api-j8ov.onrender.com/api'
  );
  assert.equal(
    normalizeApiBaseUrl('https://signbridge-api-j8ov.onrender.com/'),
    'https://signbridge-api-j8ov.onrender.com/api'
  );
  assert.equal(
    normalizeApiBaseUrl('https://signbridge-api-j8ov.onrender.com/api/'),
    'https://signbridge-api-j8ov.onrender.com/api'
  );
});
