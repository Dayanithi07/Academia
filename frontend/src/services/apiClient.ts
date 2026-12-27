import { clearApiCache, invalidateForWrite, readRule, readThrough } from './apiCache';
import { clearDraftFiles } from '../lib/draftFileStore';
import { clearSessionDrafts } from '../lib/useSessionState';

const API_BASE =
  typeof window !== 'undefined' &&
  (window.location.hostname.endsWith('.lhr.life') ||
    window.location.hostname.endsWith('.pinggy.link'))
    ? '/api/v1'
    : (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api/v1');

const ACCESS_KEY = 'academia_access_token_v1';
// Older builds kept the refresh token here; it now lives only in an HttpOnly cookie.
const LEGACY_REFRESH_KEY = 'academia_refresh_token_v1';
export const SESSION_EXPIRED_EVENT = 'academia:session-expired';
const AUTH_NOTICE_KEY = 'academia_auth_notice_v1';

export function consumeAuthNotice(): string | null {
  try {
    const msg = sessionStorage.getItem(AUTH_NOTICE_KEY);
    if (msg) sessionStorage.removeItem(AUTH_NOTICE_KEY);
    return msg;
  } catch {
    return null;
  }
}

function handleSuspendedIfNeeded(status: number, body: unknown): void {
  const detail =
    body && typeof body === 'object' && 'detail' in body
      ? (body as { detail?: unknown }).detail
      : undefined;
  if (status === 403 && typeof detail === 'string' && /suspended/i.test(detail)) {
    try {
      sessionStorage.setItem(AUTH_NOTICE_KEY, detail);
    } catch {
      // Ignore storage errors
    }
    clearAuthTokens();
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
}

// P0-7: Access token lives strictly in memory (never localStorage/sessionStorage);
// page reloads restore it via the HttpOnly refresh cookie (`resumeSession()`).
let inMemoryAccessToken: string | null = null;

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

let refreshTimer: number | null = null;

function scheduleSilentRefresh(accessToken: string): void {
  if (refreshTimer !== null) {
    window.clearTimeout(refreshTimer);
    refreshTimer = null;
  }
  try {
    const payload = JSON.parse(atob(accessToken.split('.')[1] ?? '')) as { exp?: number };
    if (!payload.exp) return;
    const delayMs = Math.max(payload.exp * 1000 - Date.now() - 120_000, 5_000);
    refreshTimer = window.setTimeout(() => {
      void renewSession();
    }, delayMs);
  } catch {
    // Ignore malformed JWT
  }
}

const NAME_KEY = 'academia_user_name_v1';
const PROFILE_KEY = 'academia_user_profile_v1';
const TAB_ID_KEY = 'academia_tab_id_v1';

export interface UserProfile {
  schoolName: string | null;
  classLevel: 10 | 12 | null;
  section: string | null;
  subject: string | null;
}

export function getUserProfile(): UserProfile {
  try {
    const raw = sessionStorage.getItem(PROFILE_KEY);
    if (!raw) return { schoolName: null, classLevel: null, section: null, subject: null };
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return {
      schoolName: typeof parsed.schoolName === 'string' && parsed.schoolName ? parsed.schoolName : null,
      classLevel: parsed.classLevel === 10 || parsed.classLevel === 12 ? parsed.classLevel : null,
      section: typeof parsed.section === 'string' && parsed.section ? parsed.section : null,
      subject: typeof parsed.subject === 'string' && parsed.subject ? parsed.subject : null,
    };
  } catch {
    return { schoolName: null, classLevel: null, section: null, subject: null };
  }
}

function rememberProfile(data: { school_name?: unknown; class_level?: unknown; section?: unknown; subject?: unknown }): void {
  const profile: UserProfile = {
    schoolName: typeof data.school_name === 'string' && data.school_name.trim() ? data.school_name.trim() : null,
    classLevel: data.class_level === 10 || data.class_level === 12 ? data.class_level : null,
    section: typeof data.section === 'string' && data.section.trim() ? data.section.trim() : null,
    subject: typeof data.subject === 'string' && data.subject.trim() ? data.subject.trim() : null,
  };
  try {
    sessionStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

/** Stable per-tab identifier in sessionStorage so each tab keeps its own session (F-12). */
export function getTabId(): string {
  if (typeof window === 'undefined') return 'ssr';
  try {
    let id = sessionStorage.getItem(TAB_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(TAB_ID_KEY, id);
    }
    return id;
  } catch {
    return 'default';
  }
}

/** Display name of the signed-in user for this tab, as returned by the server at login. */
export function getUserName(): string {
  try {
    return sessionStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function rememberName(name: unknown): void {
  if (typeof name === 'string' && name) {
    try {
      sessionStorage.setItem(NAME_KEY, name);
    } catch {
      // Ignore storage errors
    }
  }
}

/** Turns a failed response into one readable sentence, using the server's `detail` when it has one. */
export function describeApiError(status: number, body: unknown): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    // FastAPI validation errors: [{ loc: ['body', 'password'], msg: '...' }]
    return detail
      .map((item: { loc?: unknown[]; msg?: string }) => {
        const field = (item.loc ?? []).filter((part) => part !== 'body' && part !== 'query').join('.');
        const text = (item.msg ?? 'is invalid').replace(/^Value error, /, '');
        return field ? `${field}: ${text}` : text;
      })
      .join('; ');
  }
  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return 'You do not have permission to do this.';
  if (status === 404) return 'The requested item was not found.';
  if (status === 409) return 'This action conflicts with the current state. Refresh and try again.';
  if (status === 413) return 'The file is too large.';
  if (status === 429) return 'Too many attempts. Please wait a few minutes and try again.';
  if (status >= 500) return 'The server had a problem. Please try again in a moment.';
  return `Request failed (${status}).`;
}

const NETWORK_ERROR = 'Cannot reach the server. Check your connection and try again.';

async function safeFetch(input: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch {
    throw new Error(NETWORK_ERROR);
  }
}

export function setAccessToken(accessToken: string): void {
  inMemoryAccessToken = accessToken;
  try {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(LEGACY_REFRESH_KEY);
  } catch {
    // Ignore storage errors
  }
  scheduleSilentRefresh(accessToken);
}

export function clearAuthTokens(): void {
  inMemoryAccessToken = null;
  if (refreshTimer !== null) {
    window.clearTimeout(refreshTimer);
    refreshTimer = null;
  }
  try {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(LEGACY_REFRESH_KEY);
    localStorage.removeItem(NAME_KEY);
    sessionStorage.removeItem(NAME_KEY);
    sessionStorage.removeItem(PROFILE_KEY);
  } catch {
    // Ignore storage errors
  }
  clearApiCache();
  clearSessionDrafts();
  void clearDraftFiles();
}

type Role = 'Admin' | 'HOD' | 'Teacher' | 'Student';
let renewing: Promise<Role | null> | null = null;

/**
 * Renews the access token from the cookie. Resolves to null when the session is over.
 * Parallel callers share one request.
 */
export function renewSession(): Promise<Role | null> {
  renewing ??= (async () => {
    const res = await safeFetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Academia-Tab-Id': getTabId() },
    });
    if (res.status === 401) {
      clearAuthTokens();
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
      return null;
    }
    if (!res.ok) {
    const body = await res.json().catch(() => null);
    handleSuspendedIfNeeded(res.status, body);
    throw new Error(describeApiError(res.status, body));
  }
    const data = await res.json();
    setAccessToken(data.access_token);
    rememberName(data.name);
    rememberProfile(data);
    return data.role as Role;
  })().finally(() => {
    renewing = null;
  });
  return renewing;
}

async function fetchJson<T>(path: string, options: RequestInit): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Academia-Tab-Id', getTabId());
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const send = () => {
    const token = getAccessToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return safeFetch(`${API_BASE}${path}`, { ...options, headers, credentials: 'include' });
  };
  if (!getAccessToken() && !path.startsWith('/auth/')) {
    await renewSession().catch(() => null);
  }
  let res = await send();

  // Access tokens last 10 minutes, shorter than an exam: renew once and retry.
  if (res.status === 401 && !path.startsWith('/auth/') && (await renewSession())) {
    res = await send();
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    handleSuspendedIfNeeded(res.status, body);
    throw new Error(describeApiError(res.status, body));
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/**
 * Every API call goes through here. Listed GETs are answered from the browser cache while fresh;
 * a successful write drops whatever it may have changed (rules in lib/cachePolicy.ts).
 */
/**
 * Reopening the app: trust the signed token already in the browser while it has more than two
 * minutes left (and schedule its renewal), instead of asking the server on every page load.
 */
export function resumeSession(): Promise<Role | null> {
  const token = getAccessToken();
  try {
    const payload = JSON.parse(atob((token?.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/'))) as {
      exp?: number;
      role?: Role;
    };
    if (token && payload.role && payload.exp && payload.exp * 1000 - Date.now() > 120_000) {
      scheduleSilentRefresh(token);
      return Promise.resolve(payload.role);
    }
  } catch {
    // Unreadable token: fall through to the server.
  }
  return renewSession();
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  if ((options.method ?? 'GET').toUpperCase() === 'GET') {
    const rule = readRule(path);
    return rule ? readThrough(path, rule, () => fetchJson<T>(path, options)) : fetchJson<T>(path, options);
  }
  const result = await fetchJson<T>(path, options);
  invalidateForWrite(path);
  return result;
}

/** Uploads FormData via XHR so the UI can display real-time upload progress (0-100%). */
export async function uploadWithProgress<T>(
  path: string,
  formData: FormData,
  onProgress?: (percent: number) => void,
): Promise<T> {
  if (!getAccessToken() && !path.startsWith('/auth/')) {
    await renewSession().catch(() => null);
  }

  const sendOnce = () =>
    new Promise<{ status: number; body: unknown }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}${path}`);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-Academia-Tab-Id', getTabId());
      const token = getAccessToken();
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.total > 0 && onProgress) {
          onProgress(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
        }
      };
      xhr.onload = () => {
        let parsed: unknown = null;
        try {
          parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch {
          parsed = null;
        }
        resolve({ status: xhr.status, body: parsed });
      };
      xhr.onerror = () => reject(new Error(NETWORK_ERROR));
      xhr.ontimeout = () => reject(new Error(NETWORK_ERROR));
      xhr.send(formData);
    });

  let { status, body } = await sendOnce();
  if (status === 401 && !path.startsWith('/auth/') && (await renewSession())) {
    if (onProgress) onProgress(0);
    ({ status, body } = await sendOnce());
  }
  if (status < 200 || status >= 300) {
    handleSuspendedIfNeeded(status, body);
    throw new Error(describeApiError(status, body));
  }
  invalidateForWrite(path);
  return body as T;
}

/** Fetches a file the API generates (a PDF, a CSV) as a Blob, sending the access token. */
export async function fetchBlob(path: string): Promise<Blob> {
  const send = () => {
    const token = getAccessToken();
    return safeFetch(`${API_BASE}${path}`, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  };
  let res = await send();
  if (res.status === 401 && (await renewSession())) res = await send();
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    handleSuspendedIfNeeded(res.status, body);
    throw new Error(describeApiError(res.status, body));
  }
  return res.blob();
}

/** Saves a Blob to the user's disk under the given file name. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Downloads a file the API generates (for example a CSV report), sending the access token. */
export async function downloadFile(path: string, filename: string): Promise<void> {
  saveBlob(await fetchBlob(path), filename);
}

export const backendApi = {
  async login(email: string, password: string) {
    const data = await apiRequest<{
      access_token: string;
      role: 'Admin' | 'HOD' | 'Teacher' | 'Student';
      school_id: string;
      school_name?: string;
      user_id: string;
      name?: string;
      class_level?: number | null;
      section?: string | null;
      subject?: string | null;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    clearApiCache(); // a new sign-in never starts from the previous user's data
    setAccessToken(data.access_token);
    rememberName(data.name);
    rememberProfile(data);
    return data;
  },

  async logout() {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } finally {
      clearAuthTokens();
    }
  },

  listSchools: () => apiRequest<any[]>('/admin/schools'),
  listUsers: () => apiRequest<any[]>('/admin/users'),
  listGrants: () => apiRequest<any[]>('/admin/grants'),
  listTakedowns: () => apiRequest<any[]>('/admin/takedowns'),
  listAuditLogs: () => apiRequest<any[]>('/admin/audit-logs'),
  listHodSubmissions: () => apiRequest<any[]>('/hod/submissions'),
  listHodDuplicates: () => apiRequest<any[]>('/hod/duplicates'),
  listTeacherPapers: () => apiRequest<any[]>('/teacher/papers'),
  listApprovedBank: () => apiRequest<any[]>('/question-bank'),
  listStudentExams: () => apiRequest<any[]>('/student/exams'),
  listStudentResults: () => apiRequest<any[]>('/student/results'),
  getStudentPerformance: () => apiRequest<any>('/student/performance'),
  getStudentRecommendations: () => apiRequest<any[]>('/student/recommendations'),
};
