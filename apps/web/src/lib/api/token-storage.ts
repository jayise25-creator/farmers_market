import type { AuthTokens } from './types';

const ACCESS_KEY = 'fm_access_token';
const REFRESH_KEY = 'fm_refresh_token';
const SESSION_KEY = 'fm_session_id';

export function getStoredTokens(): AuthTokens | null {
  if (typeof window === 'undefined') return null;
  const accessToken = window.localStorage.getItem(ACCESS_KEY);
  const refreshToken = window.localStorage.getItem(REFRESH_KEY);
  const sessionId = window.localStorage.getItem(SESSION_KEY);
  if (!accessToken || !refreshToken || !sessionId) return null;
  return { accessToken, refreshToken, sessionId };
}

export function setStoredTokens(tokens: AuthTokens): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ACCESS_KEY, tokens.accessToken);
  window.localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
  window.localStorage.setItem(SESSION_KEY, tokens.sessionId);
}

export function clearStoredTokens(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(ACCESS_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
  window.localStorage.removeItem(SESSION_KEY);
}
