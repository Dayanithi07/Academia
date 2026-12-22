import { create } from 'zustand';
import { getAccessToken } from '../services/apiClient';
import type { UserRole } from '../types/academia';

const AUTH_STORAGE_KEY = 'academia_auth_session_v1';
const ROLE_STORAGE_KEY = 'academia_auth_role_v1';
const THEME_STORAGE_KEY = 'academia_theme_dark_v1';

function readStoredRole(): UserRole {
  const stored = localStorage.getItem(ROLE_STORAGE_KEY);
  if (stored === 'Student' || stored === 'Teacher' || stored === 'HOD') {
    return stored;
  }
  return 'Admin';
}

interface AuthState {
  isAuthenticated: boolean;
  userEmail: string;
  authRole: UserRole;
  isDark: boolean;
  setSession: (email: string, role: UserRole) => void;
  clearSession: () => void;
  setRole: (role: UserRole) => void;
  toggleTheme: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  isAuthenticated:
    localStorage.getItem(AUTH_STORAGE_KEY) !== null && getAccessToken() !== null,
  userEmail: localStorage.getItem(AUTH_STORAGE_KEY) ?? 'admin@dpa-cbse.edu.in',
  authRole: readStoredRole(),
  isDark: localStorage.getItem(THEME_STORAGE_KEY) === 'true',

  setSession: (email, role) => {
    localStorage.setItem(AUTH_STORAGE_KEY, email);
    localStorage.setItem(ROLE_STORAGE_KEY, role);
    set({ isAuthenticated: true, userEmail: email, authRole: role });
  },

  clearSession: () => {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    localStorage.removeItem(ROLE_STORAGE_KEY);
    set({ isAuthenticated: false });
  },

  setRole: (role) => {
    localStorage.setItem(ROLE_STORAGE_KEY, role);
    set({ authRole: role });
  },

  toggleTheme: () =>
    set((state) => {
      const next = !state.isDark;
      localStorage.setItem(THEME_STORAGE_KEY, String(next));
      return { isDark: next };
    }),
}));
