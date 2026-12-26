// Pure filtering and grouping for the question bank: subject -> chapter -> ticked topics, plus the
// previous-year / important / difficulty tags. Works on the list already loaded in the browser.

export type Importance = 'High' | 'Medium' | 'Low';
export const IMPORTANCE_LEVELS: Importance[] = ['High', 'Medium', 'Low'];
export const IMPORTANT_RESOURCE = 'Important Questions';

type ImportanceFields = Pick<BankItem, 'is_important' | 'importance' | 'resource_type'>;

/** A question is important when flagged on the question itself or it came from an Important Questions resource. */
export const isImportantQuestion = (q: ImportanceFields): boolean =>
  Boolean(q.is_important) || q.resource_type === IMPORTANT_RESOURCE;

/** Priority rank for sorting: High 0, Medium 1, Low 2, important without priority 3, not important 4. */
export function importanceRank(q: ImportanceFields): number {
  if (!isImportantQuestion(q)) return 4;
  const i = q.importance ? IMPORTANCE_LEVELS.indexOf(q.importance) : -1;
  return i >= 0 ? i : 3;
}

/** Text for the badge, or null when the question is not important. */
export function importanceLabel(q: ImportanceFields): string | null {
  if (!isImportantQuestion(q)) return null;
  return q.importance ? `Important · ${q.importance}` : 'Important';
}

export type SortMode = 'default' | 'importance';

/** Stable sort; 'importance' puts High > Medium > Low > unprioritised important > the rest. */
export function sortQuestions<T extends BankItem>(items: T[], mode: SortMode): T[] {
  if (mode !== 'importance') return items;
  return items
    .map((q, i) => ({ q, i }))
    .sort((a, b) => importanceRank(a.q) - importanceRank(b.q) || a.i - b.i)
    .map((x) => x.q);
}

export interface BankItem {
  id: string;
  chapter: string;
  topic: string;
  marks: number;
  difficulty: string;
  is_pyq?: boolean;
  is_important?: boolean;
  importance?: Importance | null;
  resource_type?: string | null;
  paper_year?: string | number | null;
  year?: string | number | null;
}

export const ALL = 'All';

export interface BankFilters {
  chapter: string;
  /** Ticked topics of the chosen chapter; empty means every topic. */
  topics: string[];
  pyq: boolean;
  important: boolean;
  difficulty: string | null;
}

export const emptyFilters: BankFilters = { chapter: ALL, topics: [], pyq: false, important: false, difficulty: null };

const norm = (s: string) => s.trim().toLowerCase();

export const chaptersOf = (items: BankItem[]): string[] => [...new Set(items.map((q) => q.chapter))].sort();

export interface TopicStat { topic: string; count: number; marks: number }

/** Topics of one chapter with their question and mark counts (all questions of the chapter). */
export function topicsOfChapter(items: BankItem[], chapter: string): TopicStat[] {
  const stats = new Map<string, TopicStat>();
  for (const q of items) {
    if (chapter !== ALL && q.chapter !== chapter) continue;
    const topic = q.topic?.trim() || 'General';
    const s = stats.get(topic) ?? { topic, count: 0, marks: 0 };
    s.count += 1;
    s.marks += q.marks;
    stats.set(topic, s);
  }
  return [...stats.values()].sort((a, b) => a.topic.localeCompare(b.topic));
}

export function filterQuestions<T extends BankItem>(items: T[], f: BankFilters): T[] {
  const wanted = new Set(f.topics.map(norm));
  return items.filter((q) => {
    if (f.chapter !== ALL && q.chapter !== f.chapter) return false;
    if (wanted.size > 0 && !wanted.has(norm(q.topic?.trim() || 'General'))) return false;
    if (f.pyq && !q.is_pyq) return false;
    if (f.important && !isImportantQuestion(q)) return false;
    if (f.difficulty && q.difficulty !== f.difficulty) return false;
    return true;
  });
}

export function toggleTopic(topics: string[], topic: string): string[] {
  return topics.includes(topic) ? topics.filter((t) => t !== topic) : [...topics, topic];
}

export const selectAllTopics = (stats: TopicStat[]): string[] => stats.map((s) => s.topic);

export function summarize(items: BankItem[]): { count: number; marks: number } {
  return { count: items.length, marks: items.reduce((sum, q) => sum + q.marks, 0) };
}

export const yearOf = (q: BankItem): string | null => {
  const y = q.paper_year ?? q.year;
  return y === null || y === undefined || y === '' ? null : String(y);
};

export interface MarkSection<T> { letter: string; marks: number; items: T[] }

/** Sections by mark value, ascending, lettered A, B, C... */
export function groupByMarks<T extends BankItem>(items: T[]): MarkSection<T>[] {
  const byMarks = new Map<number, T[]>();
  for (const q of items) byMarks.set(q.marks, [...(byMarks.get(q.marks) ?? []), q]);
  return [...byMarks.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([marks, list], i) => ({ letter: String.fromCharCode(65 + i), marks, items: list }));
}

/** Query pairs for the PDF export: repeated `topic` parameters, empty values skipped. */
export function exportQuery(p: { classLevel: number; subject: string; chapter: string; topics: string[] }): string {
  const q = new URLSearchParams();
  q.set('class_level', String(p.classLevel));
  q.set('subject', p.subject);
  if (p.chapter && p.chapter !== ALL) q.set('chapter', p.chapter);
  for (const t of p.topics) if (t.trim()) q.append('topic', t);
  return q.toString();
}
