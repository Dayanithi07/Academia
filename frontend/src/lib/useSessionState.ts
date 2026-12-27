import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { getUserName } from '../services/apiClient';

const DRAFT_PREFIX = 'academia_page_draft:';

function buildStorageKey(key: string): string {
  const userScope = (getUserName() || 'anon').replace(/\s+/g, '_');
  return `${DRAFT_PREFIX}${userScope}:${key}`;
}

export function readSessionDraft<T>(key: string, fallback: T): T {
  try {
    const raw = sessionStorage.getItem(buildStorageKey(key));
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeSessionDraft<T>(key: string, value: T): void {
  try {
    sessionStorage.setItem(buildStorageKey(key), JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function removeSessionDraft(key: string): void {
  try {
    sessionStorage.removeItem(buildStorageKey(key));
  } catch {
    // Ignore storage errors
  }
}

export function clearSessionDrafts(): void {
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(DRAFT_PREFIX)) toRemove.push(k);
    }
    toRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Drop-in replacement for React.useState that persists state in tab-scoped sessionStorage.
 * Survives page refreshes without leaking across browser tabs or signed-out sessions.
 */
export function useSessionState<T>(
  key: string,
  initialValue: T | (() => T),
): [T, Dispatch<SetStateAction<T>>] {
  const [state, setState] = useState<T>(() => {
    const fallback =
      typeof initialValue === 'function' ? (initialValue as () => T)() : initialValue;
    return readSessionDraft<T>(key, fallback);
  });

  useEffect(() => {
    writeSessionDraft(key, state);
  }, [key, state]);

  return [state, setState];
}
