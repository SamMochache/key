import { API_BASE_URL, clearTokens, getAccessToken, refreshAccessToken } from './api';

function errorMessage(status: number, text: string, fallback: string) {
  if (!text) return fallback;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if (typeof parsed.detail === 'string') return parsed.detail;
    return Object.entries(parsed)
      .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.map(String).join(', ') : value && typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
      .join(' ');
  } catch {
    // Django/Vercel can return an HTML 500 page. Never expose that page to users.
    if (text.trimStart().toLowerCase().startsWith('<!doctype html') || text.includes('<html')) {
      return status >= 500
        ? 'The server could not complete this request. Please try again. If the problem continues, contact your school administrator.'
        : fallback;
    }
    return text;
  }
}

export async function authRequest<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const tokenUsed = getAccessToken();
  if (tokenUsed) headers.set('Authorization', `Bearer ${tokenUsed}`);

  const response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers });

  if (response.status === 401 && retry) {
    const latestToken = getAccessToken();
    const refreshed = latestToken && latestToken !== tokenUsed
      ? latestToken
      : await refreshAccessToken();
    if (refreshed) return authRequest<T>(path, init, false);
    clearTokens();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('key:session-expired'));
    }
    throw new Error('Your session has expired. Please sign in again.');
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(errorMessage(response.status, text, `Request failed (${response.status}).`));
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
