// What the browser may reuse and for how long. Mirrored in docs/architecture/CACHING.md.
// Reads are listed here; every other GET (paper questions, scripts, versions) is always fresh.

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

export type CacheGroup = 'public' | 'admin' | 'bank' | 'papers' | 'exams' | 'student' | 'notifications';

/**
 * ttlMs: age below which the entry is fresh (served, no request).
 * staleMs: age below which it is stale (served at once and revalidated in the background).
 * Older than staleMs it is expired and the next read waits for the network.
 */
export interface ReadRule {
  match: RegExp;
  ttlMs: number;
  staleMs: number;
  group: CacheGroup;
}

export const READ_RULES: ReadRule[] = [
  { match: /^\/auth\/registration-options/, ttlMs: 5 * MINUTE, staleMs: HOUR, group: 'public' },
  { match: /^\/notifications(\?|$)/, ttlMs: 30 * SECOND, staleMs: 5 * MINUTE, group: 'notifications' },
  { match: /^\/admin\/(schools|users|grants|content|takedowns)(\?|$)/, ttlMs: 5 * MINUTE, staleMs: 30 * MINUTE, group: 'admin' },
  { match: /^\/admin\/(telemetry|audit-logs)(\?|$)/, ttlMs: 15 * SECOND, staleMs: MINUTE, group: 'admin' },
  { match: /^\/question-bank(\?|$)/, ttlMs: 5 * MINUTE, staleMs: 30 * MINUTE, group: 'bank' },
  { match: /^\/hod\/reports(\?|$)/, ttlMs: 5 * MINUTE, staleMs: 30 * MINUTE, group: 'bank' },
  { match: /^\/teacher\/papers(\?|$)/, ttlMs: MINUTE, staleMs: 10 * MINUTE, group: 'papers' },
  { match: /^\/hod\/(submissions|duplicates|question-edits)(\?|$)/, ttlMs: MINUTE, staleMs: 10 * MINUTE, group: 'papers' },
  { match: /^\/(teacher|student)\/exams(\?|$)/, ttlMs: MINUTE, staleMs: 10 * MINUTE, group: 'exams' },
  // A finished attempt never changes, so it stays usable for the whole browser session.
  { match: /^\/student\/results\/[^/]+\/review/, ttlMs: HOUR, staleMs: Number.MAX_SAFE_INTEGER, group: 'student' },
  { match: /^\/student\/(performance|recommendations|results)(\?|$)/, ttlMs: 5 * MINUTE, staleMs: 30 * MINUTE, group: 'student' },
];

/** Matches the rule for a GET path, if the path is cacheable at all. */
export function readRule(path: string): ReadRule | undefined {
  return READ_RULES.find((rule) => rule.match.test(path));
}

export interface WriteRule {
  match: RegExp;
  clears: CacheGroup[] | 'all';
}

// A successful write drops these groups. Anything not listed drops everything, the safe default.
export const WRITE_RULES: WriteRule[] = [
  { match: /^\/auth\//, clears: 'all' },
  { match: /^\/notifications/, clears: [] }, // read receipts change no cached screen
  { match: /^\/admin\//, clears: ['admin', 'public', 'bank', 'student'] },
  { match: /^\/(teacher\/(papers|questions)|hod\/)/, clears: ['papers', 'bank', 'student'] },
  { match: /^\/teacher\/exams/, clears: ['exams', 'student'] },
  { match: /^\/teacher\/workspaces/, clears: [] },
  { match: /^\/student\/exams/, clears: ['student', 'exams'] },
  { match: /^\/student\/practice/, clears: ['student'] },
  { match: /^\/question-bank\//, clears: ['admin'] },
];
