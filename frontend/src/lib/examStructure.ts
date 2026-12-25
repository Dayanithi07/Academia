import type { Question } from '../services/papers';

export type QuestionKind = 'mcq' | 'short' | 'detailed';

export function inferQuestionKind(q: Pick<Question, 'options' | 'marks'>): QuestionKind {
  if (q.options && q.options.length > 0) return 'mcq';
  if (q.marks >= 4) return 'detailed';
  return 'short';
}

/** Rough minutes a student needs per question of each kind. */
export const MINUTES_PER_QUESTION: Record<QuestionKind, number> = { mcq: 1, short: 3, detailed: 7 };
export const SECTION_LETTERS: Record<QuestionKind, string> = { mcq: 'A', short: 'B', detailed: 'C' };

export interface Check { level: 'ok' | 'warn' | 'block'; text: string }
export interface Slice { label: string; count: number; marks: number; percent: number }
export interface ExamStructure {
  totalQuestions: number;
  totalMarks: number;
  suggestedMinutes: number;
  byKind: (Slice & { kind: QuestionKind; section: string })[];
  byDifficulty: Slice[];
  byChapter: Slice[];
  uncoveredChapters: string[];
  checks: Check[];
  canPublish: boolean;
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export interface StructureInput {
  picked: Question[];
  available: Question[];
  durationMinutes: number;
  opensAt?: Date | null;
  closesAt?: Date | null;
  now?: Date;
}

export function analyzeStructure({ picked, available, durationMinutes, opensAt, closesAt, now = new Date() }: StructureInput): ExamStructure {
  const totalMarks = picked.reduce((s, q) => s + q.marks, 0);
  const group = (key: (q: Question) => string): Slice[] => {
    const map = new Map<string, { count: number; marks: number }>();
    for (const q of picked) {
      const cur = map.get(key(q)) ?? { count: 0, marks: 0 };
      map.set(key(q), { count: cur.count + 1, marks: cur.marks + q.marks });
    }
    return [...map.entries()]
      .map(([label, v]) => ({ label, ...v, percent: pct(v.marks, totalMarks) }))
      .sort((a, b) => b.marks - a.marks);
  };

  const kinds: QuestionKind[] = ['mcq', 'short', 'detailed'];
  const kindNames: Record<QuestionKind, string> = { mcq: 'MCQ', short: 'Short answer', detailed: 'Long answer' };
  const byKind = kinds
    .map((kind) => {
      const items = picked.filter((q) => inferQuestionKind(q) === kind);
      const marks = items.reduce((s, q) => s + q.marks, 0);
      return { kind, section: SECTION_LETTERS[kind], label: kindNames[kind], count: items.length, marks, percent: pct(marks, totalMarks) };
    })
    .filter((s) => s.count > 0);

  const byChapter = group((q) => q.chapter);
  const covered = new Set(byChapter.map((c) => c.label));
  const uncoveredChapters = [...new Set(available.map((q) => q.chapter))].filter((c) => !covered.has(c)).sort();
  const byDifficulty = group((q) => q.difficulty);
  const suggestedMinutes = picked.reduce((s, q) => s + MINUTES_PER_QUESTION[inferQuestionKind(q)], 0);

  const checks: Check[] = [];
  if (picked.length === 0) checks.push({ level: 'block', text: 'Pick at least one question.' });
  else checks.push({ level: 'ok', text: `${picked.length} questions, ${totalMarks} marks.` });
  if (picked.length > 0) {
    if (durationMinutes < Math.ceil(suggestedMinutes / 2)) {
      checks.push({ level: 'block', text: `Duration ${durationMinutes} min is far too short; this paper needs about ${suggestedMinutes} min.` });
    } else if (durationMinutes < suggestedMinutes) {
      checks.push({ level: 'warn', text: `Duration ${durationMinutes} min is below the suggested ${suggestedMinutes} min.` });
    } else {
      checks.push({ level: 'ok', text: `Duration covers the suggested ${suggestedMinutes} min.` });
    }
    const top = byChapter[0];
    if (byChapter.length > 1 && top && top.percent >= 45) checks.push({ level: 'warn', text: `${top.label} is ${top.percent}% of the marks.` });
    if (!picked.some((q) => q.difficulty === 'Hard')) checks.push({ level: 'warn', text: 'No hard questions.' });
    if (!picked.some((q) => q.difficulty === 'Easy')) checks.push({ level: 'warn', text: 'No easy questions.' });
    if (uncoveredChapters.length > 0) checks.push({ level: 'warn', text: `Chapters not covered: ${uncoveredChapters.join(', ')}.` });
  }
  if (opensAt && closesAt) {
    if (closesAt <= opensAt) checks.push({ level: 'block', text: 'Closing time must be after the opening time.' });
    else if (closesAt.getTime() - opensAt.getTime() < durationMinutes * 60_000) checks.push({ level: 'block', text: 'The open window is shorter than the duration.' });
    else if (closesAt <= now) checks.push({ level: 'block', text: 'Closing time is in the past.' });
  }
  if (!closesAt) checks.push({ level: 'block', text: 'Set when the examination closes.' });

  return {
    totalQuestions: picked.length, totalMarks, suggestedMinutes, byKind, byDifficulty, byChapter,
    uncoveredChapters, checks, canPublish: !checks.some((c) => c.level === 'block'),
  };
}

/** `datetime-local` value (local wall clock) to a Date, or null when empty/invalid. */
export function parseLocalInput(value: string): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** A Date as the `YYYY-MM-DDTHH:mm` string a datetime-local input expects. */
export function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
