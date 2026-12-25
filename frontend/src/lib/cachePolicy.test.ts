import { describe, expect, it } from 'vitest';
import { WRITE_RULES, readRule } from './cachePolicy';

const MINUTE = 60_000;

describe('readRule', () => {
  it.each([
    ['/teacher/papers', MINUTE, 10 * MINUTE, 'papers'],
    ['/hod/submissions?x=1', MINUTE, 10 * MINUTE, 'papers'],
    ['/student/exams', MINUTE, 10 * MINUTE, 'exams'],
    ['/question-bank?class_level=12', 5 * MINUTE, 30 * MINUTE, 'bank'],
    ['/hod/reports', 5 * MINUTE, 30 * MINUTE, 'bank'],
    ['/admin/users', 5 * MINUTE, 30 * MINUTE, 'admin'],
    ['/admin/telemetry', 15_000, MINUTE, 'admin'],
    ['/student/results', 5 * MINUTE, 30 * MINUTE, 'student'],
    ['/auth/registration-options', 5 * MINUTE, 60 * MINUTE, 'public'],
    ['/notifications', 30_000, 5 * MINUTE, 'notifications'],
  ])('%s -> fresh %d / stale %d (%s)', (path, ttlMs, staleMs, group) => {
    expect(readRule(path)).toMatchObject({ ttlMs, staleMs, group });
  });

  it('keeps a finished attempt review for the whole session', () => {
    const rule = readRule('/student/results/abc/review');
    expect(rule?.ttlMs).toBe(60 * MINUTE);
    expect(rule?.staleMs).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('never caches live data', () => {
    expect(readRule('/teacher/papers/abc/questions')).toBeUndefined();
    expect(readRule('/teacher/exams/abc/scripts')).toBeUndefined();
    expect(readRule('/sync')).toBeUndefined();
  });

  it('keeps notification read receipts from dropping other caches', () => {
    expect(WRITE_RULES.find((r) => r.match.test('/notifications/read-all'))?.clears).toEqual([]);
  });
});
