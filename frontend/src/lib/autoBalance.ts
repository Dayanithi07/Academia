// Chapter weightage helpers for the exam builder's "Auto-balance".

export interface Weightage { chapter: string; weight_percent: number }

/** Splits 100 percent over the chapters; the remainder goes to the first chapters so the sum is exactly 100. */
export function equalWeights(chapters: string[]): Record<string, string> {
  if (chapters.length === 0) return {};
  const base = Math.floor(100 / chapters.length);
  const extra = 100 - base * chapters.length;
  return Object.fromEntries(chapters.map((c, i) => [c, String(base + (i < extra ? 1 : 0))]));
}

export const weightsTotal = (w: Record<string, string>): number =>
  Object.values(w).reduce((sum, v) => sum + (Number(v) || 0), 0);

/** Returns an error sentence, or null when the weights can be sent. */
export function validateWeights(w: Record<string, string>, totalMarks: number): string | null {
  if (!Number.isFinite(totalMarks) || totalMarks < 10) return 'Target marks must be at least 10.';
  if (Object.keys(w).length === 0) return 'There are no chapters in the bank to balance.';
  for (const v of Object.values(w)) {
    const n = Number(v);
    if (v.trim() === '' || Number.isNaN(n) || n < 0 || n > 100) return 'Each weightage must be between 0 and 100.';
  }
  const total = weightsTotal(w);
  return Math.abs(total - 100) > 0.001 ? `Weightages total ${total}%, they must total 100%.` : null;
}

/** Payload entries: zero-weight chapters are left out. */
export function toWeightages(w: Record<string, string>): Weightage[] {
  return Object.entries(w)
    .filter(([, v]) => Number(v) > 0)
    .map(([chapter, v]) => ({ chapter, weight_percent: Number(v) }));
}

/** The backend may send shortfalls as strings, a chapter -> marks map or objects; show them all as sentences. */
export function describeShortfalls(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((item) => {
      if (typeof item === 'string') return item;
      const o = item as { chapter?: string; missing_marks?: number; target_marks?: number; assembled_marks?: number };
      const missing = o.missing_marks ?? ((o.target_marks ?? 0) - (o.assembled_marks ?? 0));
      return `${o.chapter ?? 'A chapter'}: short by ${missing} marks`;
    });
  }
  if (typeof raw === 'object') {
    return Object.entries(raw as Record<string, number>).map(([chapter, missing]) => `${chapter}: short by ${missing} marks`);
  }
  return [];
}
