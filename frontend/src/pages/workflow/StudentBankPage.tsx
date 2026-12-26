import React, { useEffect, useMemo, useState } from 'react';
import { CustomSelect } from '../../components/common/CustomSelect';
import { ImportanceBadge } from '../../components/common/ImportanceBadge';
import { SkeletonList } from '../../components/common/Loader';
import { QuestionBankPdfButton } from '../../components/export/QuestionBankPdfButton';
import { ResourceLibrarySection } from '../../components/export/ResourceLibrarySection';
import {
  ALL, chaptersOf, emptyFilters, filterQuestions, groupByMarks, selectAllTopics, sortQuestions, summarize,
  toggleTopic, topicsOfChapter, yearOf, type SortMode,
} from '../../lib/questionBankFilters';
import { useApi } from '../../lib/useApi';
import type { Question } from '../../services/papers';
import { formatMathText } from '../../utils/mathText';
import { button, card, Field, plain } from './ui';

const LETTERS = ['A', 'B', 'C', 'D'];
const SUBJECTS_BY_CLASS: Record<number, string[]> = {
  10: ['Science', 'Mathematics'],
  12: ['Physics', 'Chemistry', 'Mathematics'],
};
const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];

const chip = (on: boolean) =>
  `px-2.5 py-1 rounded-full font-label text-label-sm border cursor-pointer ${
    on
      ? 'bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint border-light-accent/40 dark:border-dark-accent/40'
      : 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline'
  }`;

const QuestionCard: React.FC<{ q: Question; index: number; picked?: number; onPick?: (k: number) => void }> = ({ q, index, picked, onPick }) => {
  const year = yearOf(q);
  return (
    <div className={card}>
      <p className="text-body-md">{index}. {formatMathText(q.stem)}</p>
      {q.options && (
        <ul className="text-body-md flex flex-col gap-1">
          {q.options.map((option, k) => (
            <li key={k}>
              {onPick ? (
                <label className="flex items-center gap-gutter-xs cursor-pointer">
                  <input type="radio" name={`practice-${q.id}`} checked={picked === k} onChange={() => onPick(k)} />
                  <span>{LETTERS[k]}. {formatMathText(option)}</span>
                </label>
              ) : (
                <>{LETTERS[k]}. {formatMathText(option)}</>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="font-label text-label-md flex flex-wrap gap-x-2 gap-y-1 items-center">
        <span>{q.marks}M · {q.chapter}{q.topic && q.topic !== q.chapter ? ` · ${q.topic}` : ''} · {q.difficulty}</span>
        {q.is_pyq && <span className={chip(true)}>Previous year{year ? ` ${year}` : ''}</span>}
        {!q.is_pyq && year && <span>Year {year}</span>}
        <ImportanceBadge q={q} />
      </p>
    </div>
  );
};

/** Approved questions of the student's school. The API never sends students the answers. */
export const StudentBankPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'questions' | 'sample_papers' | 'study_materials'>('questions');
  const [classLevel, setClassLevel] = useState(12);
  const [subject, setSubject] = useState('Physics');
  const bank = useApi<Question[]>(`/question-bank?class_level=${classLevel}&subject=${encodeURIComponent(subject)}`);
  const questions = bank.data ?? null;
  const error = bank.error ? (bank.error as Error).message : '';

  const [filters, setFilters] = useState(emptyFilters);
  const [sort, setSort] = useState<SortMode>('default');
  const [practicing, setPracticing] = useState(false);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<Record<string, number>>({});

  const subjectOptions = SUBJECTS_BY_CLASS[classLevel] ?? SUBJECTS_BY_CLASS[12];
  // A new class or subject starts from a clean selection.
  useEffect(() => {
    if (!subjectOptions.includes(subject)) {
      setSubject(subjectOptions[0]);
      return;
    }
    setFilters(emptyFilters);
    setPracticing(false);
    setPicked({});
  }, [classLevel, subject, subjectOptions]);

  const all = questions ?? [];
  const chapters = useMemo(() => chaptersOf(all), [all]);
  const topicStats = useMemo(() => topicsOfChapter(all, filters.chapter), [all, filters.chapter]);
  const visible = useMemo(() => sortQuestions(filterQuestions(all, filters), sort), [all, filters, sort]);
  const summary = summarize(visible);
  const sections = useMemo(() => groupByMarks(visible), [visible]);
  const hasTags = filters.pyq || filters.important || filters.difficulty !== null;
  const ticked = filters.topics.length;

  const startPractice = () => { setStep(0); setPicked({}); setPracticing(true); };
  const current = visible[Math.min(step, Math.max(visible.length - 1, 0))];

  return (
    <div className="max-w-4xl w-full mx-auto flex flex-col gap-gutter-md">
      <div className="flex flex-wrap gap-gutter-xs" role="tablist" aria-label="Question bank resources">
        {(
          [
            { id: 'questions', label: 'Question Bank' },
            { id: 'sample_papers', label: 'Sample Question Papers' },
            { id: 'study_materials', label: 'Study Materials' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-gutter-md py-1.5 rounded-lg font-label text-label-md transition-colors cursor-pointer ${
              activeTab === tab.id
                ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                : 'bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className={card}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
          <Field label="Class">
            <CustomSelect
              ariaLabel="Class"
              value={String(classLevel)}
              onChange={(val) => setClassLevel(Number(val))}
              options={[{ value: '10', label: '10' }, { value: '12', label: '12' }]}
            />
          </Field>
          <Field label="Subject">
            <CustomSelect ariaLabel="Subject" value={subject} onChange={setSubject} options={subjectOptions.map((s) => ({ value: s, label: s }))} />
          </Field>
          <Field label="Chapter">
            <CustomSelect
              ariaLabel="Chapter"
              value={filters.chapter}
              onChange={(val) => setFilters({ ...filters, chapter: val, topics: [] })}
              options={[{ value: ALL, label: 'All chapters' }, ...chapters.map((c) => ({ value: c, label: c }))]}
            />
          </Field>
        </div>

        {activeTab === 'questions' && filters.chapter !== ALL && topicStats.length > 0 && (
          <fieldset className="flex flex-col gap-gutter-xs pt-gutter-xs border-t border-light-outline dark:border-dark-outline">
            <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
              <legend className="font-label text-label-md">Topics in this chapter</legend>
              <div className="flex gap-gutter-xs">
                <button type="button" className={chip(false)} onClick={() => setFilters({ ...filters, topics: selectAllTopics(topicStats) })}>Select all</button>
                <button type="button" className={chip(false)} onClick={() => setFilters({ ...filters, topics: [] })}>Clear</button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-xs">
              {topicStats.map((t) => (
                <label key={t.topic} className="flex items-center gap-gutter-xs font-body text-body-md cursor-pointer">
                  <input
                    type="checkbox"
                    checked={filters.topics.includes(t.topic)}
                    onChange={() => setFilters({ ...filters, topics: toggleTopic(filters.topics, t.topic) })}
                  />
                  <span className="flex-1 min-w-0 truncate">{t.topic}</span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{t.count}q · {t.marks}m</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {activeTab === 'questions' && (
          <>
            <div className="flex flex-wrap items-center gap-gutter-xs pt-gutter-xs border-t border-light-outline dark:border-dark-outline">
              <button type="button" aria-pressed={filters.pyq} className={chip(filters.pyq)} onClick={() => setFilters({ ...filters, pyq: !filters.pyq })}>Previous year</button>
              <button type="button" aria-pressed={filters.important} className={chip(filters.important)} onClick={() => setFilters({ ...filters, important: !filters.important })}>Important</button>
              {DIFFICULTIES.map((d) => (
                <button key={d} type="button" aria-pressed={filters.difficulty === d} className={chip(filters.difficulty === d)}
                  onClick={() => setFilters({ ...filters, difficulty: filters.difficulty === d ? null : d })}>{d}</button>
              ))}
              <div className="w-56 ml-auto">
                <CustomSelect
                  size="sm"
                  ariaLabel="Sort questions"
                  value={sort}
                  onChange={(v) => setSort(v as SortMode)}
                  options={[{ value: 'default', label: 'Default order' }, { value: 'importance', label: 'Important first (High > Medium > Low)' }]}
                />
              </div>
              {hasTags && (
                <button type="button" className="ml-auto font-label text-label-sm text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
                  onClick={() => setFilters({ ...filters, pyq: false, important: false, difficulty: null })}>Clear tags</button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-light-outline dark:border-dark-outline">
              <p role="status" className="font-label text-label-md">
                {summary.count} {summary.count === 1 ? 'question' : 'questions'} · {summary.marks} marks
                {ticked > 0 ? ` · ${ticked} ${ticked === 1 ? 'topic' : 'topics'} ticked` : ''}
              </p>
              <div className="flex flex-wrap gap-gutter-xs">
                <button type="button" className={button} disabled={visible.length === 0} onClick={startPractice}>
                  {ticked > 0 ? 'Practice these topics' : 'Practice these questions'}
                </button>
                <QuestionBankPdfButton classLevel={classLevel} subject={subject} chapter={filters.chapter} topics={filters.topics} disabled={visible.length === 0} />
              </div>
            </div>
          </>
        )}
      </div>

      {activeTab !== 'questions' ? (
        <ResourceLibrarySection
          key={activeTab}
          resourceType={activeTab === 'sample_papers' ? 'Sample Question Paper' : 'Study Material'}
          classLevel={classLevel}
          subject={subject}
        />
      ) : (
        <>
          {error && <p role="alert">⚠ {error}</p>}
          {!error && questions === null && <SkeletonList items={4} variant="question" />}
          {questions?.length === 0 && <p>No approved {subject} questions for class {classLevel} yet.</p>}
          {questions && questions.length > 0 && visible.length === 0 && <p>No questions match the current selection.</p>}

          {practicing && current ? (
            <section className="flex flex-col gap-gutter-sm" aria-label="Practice session">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-headline text-headline-sm">Practice · {Math.min(step + 1, visible.length)} of {visible.length}</h2>
                <button type="button" className={plain} onClick={() => setPracticing(false)}>End practice</button>
              </div>
              <QuestionCard q={current} index={step + 1} picked={picked[current.id]} onPick={(k) => setPicked({ ...picked, [current.id]: k })} />
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Answers are not shown to students; your teacher reviews them in class.
              </p>
              <div className="flex justify-between gap-gutter-sm">
                <button type="button" className={plain} disabled={step === 0} onClick={() => setStep(step - 1)}>Previous</button>
                <button type="button" className={button} disabled={step >= visible.length - 1} onClick={() => setStep(step + 1)}>Next</button>
              </div>
            </section>
          ) : (
            sections.map((sec) => (
              <section key={sec.marks} className="flex flex-col gap-gutter-sm">
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-light-outline dark:border-dark-outline">
                  <h2 className="font-headline text-headline-sm">
                    Section {sec.letter} · {sec.marks}-Mark {sec.items.length === 1 ? 'Question' : 'Questions'}
                  </h2>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {sec.items.length} {sec.items.length === 1 ? 'question' : 'questions'}
                  </span>
                </div>
                {sec.items.map((q, i) => <QuestionCard key={q.id} q={q} index={i + 1} />)}
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
};
