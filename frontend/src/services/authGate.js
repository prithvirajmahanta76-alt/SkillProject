export const AUTH_TOKEN_KEY = 'signbridge_auth_token';
export const AUTH_SESSION_KEY = 'signbridge_auth_session';

export function isAuthenticatedSession(session) {
  return Boolean(
    session &&
      typeof session === 'object' &&
      typeof session.access_token === 'string' &&
      session.access_token.trim().length > 0
  );
}

export function loadStoredAuthSession(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return null;
  try {
    const token = storage.getItem(AUTH_TOKEN_KEY);
    const rawSession = storage.getItem(AUTH_SESSION_KEY);
    if (!token || !rawSession) return null;
    const parsed = JSON.parse(rawSession);
    if (!isAuthenticatedSession(parsed) || parsed.access_token !== token) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function persistAuthSession(session, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage || !isAuthenticatedSession(session)) return;
  try {
    storage.setItem(AUTH_TOKEN_KEY, session.access_token);
    storage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
  } catch {
    /* ignore storage errors */
  }
}

export function clearAuthSession(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return;
  try {
    storage.removeItem(AUTH_TOKEN_KEY);
    storage.removeItem(AUTH_SESSION_KEY);
  } catch {
    /* ignore storage errors */
  }
}
