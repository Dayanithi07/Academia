import { describe, expect, it } from 'vitest';
import {
  ALL, emptyFilters, importanceLabel, importanceRank, isImportantQuestion, sortQuestions, exportQuery, filterQuestions, groupByMarks, selectAllTopics, summarize,
  toggleTopic, topicsOfChapter, yearOf, type BankItem,
} from './questionBankFilters';

const q = (id: string, chapter: string, topic: string, marks: number, extra: Partial<BankItem> = {}): BankItem =>
  ({ id, chapter, topic, marks, difficulty: 'Easy', ...extra });
const items = [
  q('1', 'Electricity', 'Ohm', 2),
  q('2', 'Electricity', 'Ohm', 3, { is_pyq: true, paper_year: 2023 }),
  q('3', 'Electricity', 'Power', 5, { is_important: true, difficulty: 'Hard' }),
  q('4', 'Optics', 'Lens', 2),
];

describe('questionBankFilters', () => {
  it('lists topics of a chapter with counts and marks', () => {
    expect(topicsOfChapter(items, 'Electricity')).toEqual([
      { topic: 'Ohm', count: 2, marks: 5 },
      { topic: 'Power', count: 1, marks: 5 },
    ]);
  });
  it('filters by chapter and ticked topics', () => {
    const out = filterQuestions(items, { ...emptyFilters, chapter: 'Electricity', topics: ['Ohm'] });
    expect(out.map((x) => x.id)).toEqual(['1', '2']);
    expect(summarize(out)).toEqual({ count: 2, marks: 5 });
  });
  it('keeps pyq, important and difficulty toggles', () => {
    expect(filterQuestions(items, { ...emptyFilters, pyq: true }).map((x) => x.id)).toEqual(['2']);
    expect(filterQuestions(items, { ...emptyFilters, important: true }).map((x) => x.id)).toEqual(['3']);
    expect(filterQuestions(items, { ...emptyFilters, difficulty: 'Hard' }).map((x) => x.id)).toEqual(['3']);
  });
  it('toggles and selects all topics', () => {
    expect(toggleTopic(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleTopic(['a', 'b'], 'a')).toEqual(['b']);
    expect(selectAllTopics(topicsOfChapter(items, 'Electricity'))).toEqual(['Ohm', 'Power']);
  });
  it('groups into lettered mark sections', () => {
    expect(groupByMarks(items).map((s) => [s.letter, s.marks, s.items.length])).toEqual([['A', 2, 2], ['B', 3, 1], ['C', 5, 1]]);
  });
  it('reads year and builds the export query with repeated topics', () => {
    expect(yearOf(items[1])).toBe('2023');
    expect(yearOf(items[0])).toBeNull();
    const s = exportQuery({ classLevel: 12, subject: 'Physics', chapter: 'Electricity', topics: ['Ohm', 'Power'] });
    expect(s).toBe('class_level=12&subject=Physics&chapter=Electricity&topic=Ohm&topic=Power');
    expect(exportQuery({ classLevel: 10, subject: 'Science', chapter: ALL, topics: [] })).toBe('class_level=10&subject=Science');
  });
  it('treats the Important Questions resource as important', () => {
    const r = q('9', 'Optics', 'Lens', 2, { resource_type: 'Important Questions' });
    expect(isImportantQuestion(r)).toBe(true);
    expect(isImportantQuestion(q('8', 'Optics', 'Lens', 2, { resource_type: 'Previous Year Paper' }))).toBe(false);
    expect(filterQuestions([...items, r], { ...emptyFilters, important: true }).map((x) => x.id)).toEqual(['3', '9']);
  });
  it('labels importance for the badge', () => {
    expect(importanceLabel(q('1', 'a', 'b', 1))).toBeNull();
    expect(importanceLabel(q('1', 'a', 'b', 1, { is_important: true, importance: 'High' }))).toBe('Important · High');
    expect(importanceLabel(q('1', 'a', 'b', 1, { resource_type: 'Important Questions' }))).toBe('Important');
  });
  it('sorts important first, High > Medium > Low, keeping order otherwise', () => {
    const list = [
      q('a', 'c', 't', 1),
      q('b', 'c', 't', 1, { is_important: true, importance: 'Low' }),
      q('c', 'c', 't', 1, { is_important: true, importance: 'High' }),
      q('d', 'c', 't', 1, { resource_type: 'Important Questions' }),
      q('e', 'c', 't', 1, { is_important: true, importance: 'Medium' }),
      q('f', 'c', 't', 1),
    ];
    expect(sortQuestions(list, 'importance').map((x) => x.id)).toEqual(['c', 'e', 'b', 'd', 'a', 'f']);
    expect(sortQuestions(list, 'default')).toBe(list);
    expect(importanceRank(list[0])).toBe(4);
  });
});
