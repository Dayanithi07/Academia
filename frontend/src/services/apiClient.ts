const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api/v1';

const ACCESS_KEY = 'academia_access_token_v1';
// Older builds kept the refresh token here; it now lives only in an HttpOnly cookie.
const LEGACY_REFRESH_KEY = 'academia_refresh_token_v1';
export const SESSION_EXPIRED_EVENT = 'academia:session-expired';

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_KEY);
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

export function setAccessToken(accessToken: string): void {
  localStorage.setItem(ACCESS_KEY, accessToken);
  localStorage.removeItem(LEGACY_REFRESH_KEY);
  scheduleSilentRefresh(accessToken);
}

export function clearAuthTokens(): void {
  if (refreshTimer !== null) {
    window.clearTimeout(refreshTimer);
    refreshTimer = null;
  }
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(LEGACY_REFRESH_KEY);
}

type Role = 'Admin' | 'HOD' | 'Teacher' | 'Student';
let renewing: Promise<Role | null> | null = null;

/**
 * Renews the access token from the cookie. Resolves to null when the session is over.
 * Parallel callers share one request.
 */
export function renewSession(): Promise<Role | null> {
  renewing ??= (async () => {
    const res = await fetch(`${API_BASE}/auth/refresh`, { method: 'POST', credentials: 'include' });
    if (res.status === 401) {
      clearAuthTokens();
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
      return null;
    }
    if (!res.ok) throw new Error(`API error (${res.status})`);
    const data = await res.json();
    setAccessToken(data.access_token);
    return data.role as Role;
  })().finally(() => {
    renewing = null;
  });
  return renewing;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const send = () => {
    const token = getAccessToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(`${API_BASE}${path}`, { ...options, headers, credentials: 'include' });
  };
  let res = await send();

  // Access tokens last 10 minutes, shorter than an exam: renew once and retry.
  if (res.status === 401 && !path.startsWith('/auth/') && (await renewSession())) {
    res = await send();
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(typeof errBody.detail === 'string' ? errBody.detail : `API error (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const backendApi = {
  async login(email: string, password: string) {
    const data = await apiRequest<{
      access_token: string;
      role: 'Admin' | 'HOD' | 'Teacher' | 'Student';
      school_id: string;
      user_id: string;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAccessToken(data.access_token);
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
