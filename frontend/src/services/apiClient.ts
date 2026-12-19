const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api/v1';

const ACCESS_KEY = 'academia_access_token_v1';
const REFRESH_KEY = 'academia_refresh_token_v1';

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_KEY);
}

export function setAuthTokens(accessToken: string, refreshToken: string): void {
  localStorage.setItem(ACCESS_KEY, accessToken);
  localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearAuthTokens(): void {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAccessToken();
  const headers = new Headers(options.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.detail || `API error (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const backendApi = {
  async login(email: string, password: string) {
    const data = await apiRequest<{
      access_token: string;
      refresh_token: string;
      role: 'Admin' | 'HOD' | 'Teacher' | 'Student';
      school_id: string;
      user_id: string;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAuthTokens(data.access_token, data.refresh_token);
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
