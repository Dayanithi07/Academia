// What the browser may reuse and for how long. Mirrored in docs/architecture/CACHING.md.
// Reads are listed here; every other GET (paper questions, scripts, versions) is always fresh.

const SECOND = 1000;
const MINUTE = 60 * SECOND;

export type CacheGroup = 'public' | 'admin' | 'bank' | 'papers' | 'exams' | 'student';

export interface ReadRule {
  match: RegExp;
  ttlMs: number;
  group: CacheGroup;
}

export const READ_RULES: ReadRule[] = [
  { match: /^\/auth\/registration-options/, ttlMs: 5 * MINUTE, group: 'public' },
  { match: /^\/admin\/(schools|users|grants|content|takedowns)(\?|$)/, ttlMs: 2 * MINUTE, group: 'admin' },
  { match: /^\/admin\/(telemetry|audit-logs)(\?|$)/, ttlMs: 15 * SECOND, group: 'admin' },
  { match: /^\/question-bank(\?|$)/, ttlMs: 2 * MINUTE, group: 'bank' },
  { match: /^\/hod\/reports(\?|$)/, ttlMs: 2 * MINUTE, group: 'bank' },
  { match: /^\/teacher\/papers(\?|$)/, ttlMs: 30 * SECOND, group: 'papers' },
  { match: /^\/hod\/(submissions|duplicates|question-edits)(\?|$)/, ttlMs: 30 * SECOND, group: 'papers' },
  { match: /^\/(teacher|student)\/exams(\?|$)/, ttlMs: 30 * SECOND, group: 'exams' },
  { match: /^\/student\/results\/[^/]+\/review/, ttlMs: 10 * MINUTE, group: 'student' },
  { match: /^\/student\/(performance|recommendations|results)(\?|$)/, ttlMs: 2 * MINUTE, group: 'student' },
];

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
  { match: /^\/student\/exams/, clears: ['student', 'exams'] },
  { match: /^\/question-bank\//, clears: ['admin'] },
];
