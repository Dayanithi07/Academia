import { describe, expect, it } from 'vitest';
import { analyzeStructure, parseLocalInput, toLocalInput } from './examStructure';
import type { Question } from '../services/papers';

const q = (over: Partial<Question>): Question => ({
  id: Math.random().toString(), paper_id: 'p', stem: 's', class_level: 12, subject: 'Physics', chapter: 'Optics',
  topic: 't', marks: 1, difficulty: 'Easy', options: ['a', 'b'], correct_option: 0, ...over,
});
const now = new Date('2030-01-01T10:00:00Z');
const later = (h: number) => new Date(now.getTime() + h * 3600_000);

describe('analyzeStructure', () => {
  it('splits marks by kind with section letters and blocks an empty paper', () => {
    const picked = [q({}), q({}), q({ options: null, marks: 3 }), q({ options: null, marks: 6, chapter: 'Magnetism', difficulty: 'Hard' })];
    const s = analyzeStructure({ picked, available: picked, durationMinutes: 60, opensAt: now, closesAt: later(3), now });
    expect(s.totalMarks).toBe(11);
    expect(s.byKind.map((k) => [k.section, k.count, k.marks])).toEqual([['A', 2, 2], ['B', 1, 3], ['C', 1, 6]]);
    expect(s.canPublish).toBe(true);
    const empty = analyzeStructure({ picked: [], available: picked, durationMinutes: 60, closesAt: later(3), now });
    expect(empty.canPublish).toBe(false);
  });

  it('flags uncovered chapters as a warning, not a blocker', () => {
    const a = q({ chapter: 'Optics' });
    const b = q({ chapter: 'Magnetism' });
    const s = analyzeStructure({ picked: [a], available: [a, b], durationMinutes: 30, closesAt: later(2), now });
    expect(s.uncoveredChapters).toEqual(['Magnetism']);
    expect(s.canPublish).toBe(true);
  });

  it('blocks a too-short duration and a window shorter than the duration', () => {
    const picked = Array.from({ length: 10 }, () => q({ options: null, marks: 6 }));
    expect(analyzeStructure({ picked, available: picked, durationMinutes: 10, closesAt: later(5), now }).canPublish).toBe(false);
    const one = [q({})];
    const short = analyzeStructure({ picked: one, available: one, durationMinutes: 60, opensAt: now, closesAt: new Date(now.getTime() + 30 * 60_000), now });
    expect(short.checks.some((c) => c.level === 'block' && c.text.includes('window'))).toBe(true);
  });

  it('requires a closing time', () => {
    const one = [q({})];
    expect(analyzeStructure({ picked: one, available: one, durationMinutes: 30, now }).canPublish).toBe(false);
  });
});

describe('local datetime helpers', () => {
  it('round-trips', () => {
    const d = new Date(2030, 4, 6, 9, 5);
    expect(parseLocalInput(toLocalInput(d))?.getTime()).toBe(d.getTime());
    expect(parseLocalInput('')).toBeNull();
  });
});
