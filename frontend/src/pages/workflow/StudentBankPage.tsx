import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import { CustomSelect } from '../../components/common/CustomSelect';
import { ImportanceBadge } from '../../components/common/ImportanceBadge';
import { SkeletonList } from '../../components/common/Loader';
import { QuestionBankPdfButton } from '../../components/export/QuestionBankPdfButton';
import { ResourceLibrarySection } from '../../components/export/ResourceLibrarySection';
import { queryClient } from '../../lib/queryClient';
import {
  ALL, chaptersOf, emptyFilters, filterQuestions, groupByMarks, selectAllTopics, sortQuestions, summarize,
  toggleTopic, topicsOfChapter, yearOf, type SortMode,
} from '../../lib/questionBankFilters';
import { useApi } from '../../lib/useApi';
import { readSessionDraft, useSessionState, writeSessionDraft } from '../../lib/useSessionState';
import { invalidatePath } from '../../services/apiCache';
import { apiRequest, getUserProfile } from '../../services/apiClient';
import type { Question } from '../../services/papers';
import { formatMathText } from '../../utils/mathText';
import { button, card, Field, plain } from './ui';

const LETTERS = ['A', 'B', 'C', 'D'];
const SUBJECTS_BY_CLASS: Record<number, string[]> = {
  10: ['Science', 'Mathematics'],
  12: ['Physics', 'Chemistry', 'Mathematics'],
};
const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];

interface PracticeCheckResult {
  question_id: string;
  selected_option: number;
  correct_option: number;
  is_correct: boolean;
  awarded_marks: number;
  max_marks: number;
  explanation: string;
}

const inferClassAndSubject = (paramSubject: string | null): { classLevel: number; subject: string } => {
  if (!paramSubject) return { classLevel: 12, subject: 'Physics' };
  const norm = paramSubject.trim().toLowerCase();
  for (const cls of [12, 10]) {
    const match = SUBJECTS_BY_CLASS[cls].find((s) => s.toLowerCase() === norm);
    if (match) return { classLevel: cls, subject: match };
  }
  return { classLevel: 12, subject: 'Physics' };
};

const invalidateStudentAnalyticsCaches = () => {
  invalidatePath('/student/performance');
  invalidatePath('/student/recommendations');
  void queryClient.invalidateQueries({
    predicate: (q) =>
      Array.isArray(q.queryKey) &&
      q.queryKey[0] === 'api' &&
      typeof q.queryKey[1] === 'string' &&
      (q.queryKey[1].startsWith('/student/performance') ||
        q.queryKey[1].startsWith('/student/recommendations')),
  });
};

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

/** Approved questions of the student's school. 1-mark MCQs can be auto-checked in practice mode. */
export const StudentBankPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialTarget = useMemo(() => {
    const { classLevel: cls, subject: sub } = inferClassAndSubject(searchParams.get('subject'));
    return {
      classLevel: cls,
      subject: sub,
      chapter: searchParams.get('chapter')?.trim() || ALL,
      topic: searchParams.get('topic')?.trim() || '',
      questionId: searchParams.get('questionId')?.trim() || '',
      practiceMode: searchParams.get('mode') === 'practice',
    };
    // Read initial query parameters once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const profile = getUserProfile();
  const lockedClass = profile.classLevel;
  const hasUrlTarget = Boolean(
    searchParams.get('subject') ||
    searchParams.get('classLevel') ||
    searchParams.get('chapter') ||
    searchParams.get('topic') ||
    searchParams.get('questionId') ||
    searchParams.get('mode')
  );
  const [activeTab, setActiveTab] = useSessionState<'questions' | 'sample_papers' | 'study_materials'>('student_bank.activeTab', 'questions');
  const [classLevel, setClassLevel] = useState<number>(() =>
    lockedClass ?? (hasUrlTarget ? initialTarget.classLevel : readSessionDraft('student_bank.classLevel', initialTarget.classLevel))
  );
  const [subject, setSubject] = useState<string>(() =>
    hasUrlTarget ? initialTarget.subject : readSessionDraft('student_bank.subject', initialTarget.subject)
  );
  const bank = useApi<Question[]>(`/question-bank?class_level=${classLevel}&subject=${encodeURIComponent(subject)}`);
  const questions = bank.data ?? null;
  const error = bank.error ? (bank.error as Error).message : '';

  const [filters, setFilters] = useState(() =>
    hasUrlTarget
      ? { ...emptyFilters, chapter: initialTarget.chapter, topics: initialTarget.topic ? [initialTarget.topic] : [] }
      : readSessionDraft('student_bank.filters', { ...emptyFilters, chapter: initialTarget.chapter, topics: initialTarget.topic ? [initialTarget.topic] : [] })
  );
  const [sort, setSort] = useSessionState<SortMode>('student_bank.sort', 'default');
  const [practicing, setPracticing] = useSessionState('student_bank.practicing', false);
  const [step, setStep] = useSessionState('student_bank.step', 0);
  const [picked, setPicked] = useSessionState<Record<string, number>>('student_bank.picked', {});
  const [checkResults, setCheckResults] = useSessionState<Record<string, PracticeCheckResult>>('student_bank.checkResults', {});

  useEffect(() => {
    writeSessionDraft('student_bank.classLevel', classLevel);
    writeSessionDraft('student_bank.subject', subject);
    writeSessionDraft('student_bank.filters', filters);
  }, [classLevel, subject, filters]);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [checkError, setCheckError] = useState('');

  const prevSelectionRef = useRef({ classLevel, subject });
  const appliedInitialPracticeRef = useRef(false);

  const subjectOptions = SUBJECTS_BY_CLASS[classLevel] ?? SUBJECTS_BY_CLASS[12];
  // A new class or subject starts from a clean selection (skip on initial mount so URL params survive).
  useEffect(() => {
    const prev = prevSelectionRef.current;
    if (prev.classLevel === classLevel && prev.subject === subject) return;
    prevSelectionRef.current = { classLevel, subject };

    if (!subjectOptions.includes(subject)) {
      setSubject(subjectOptions[0]);
      return;
    }
    setFilters(emptyFilters);
    setPracticing(false);
    setPicked({});
    setCheckResults({});
    setCheckError('');
  }, [classLevel, subject, subjectOptions]);

  const all = questions ?? [];
  const chapters = useMemo(() => chaptersOf(all), [all]);
  const topicStats = useMemo(() => topicsOfChapter(all, filters.chapter), [all, filters.chapter]);
  const visible = useMemo(() => sortQuestions(filterQuestions(all, filters), sort), [all, filters, sort]);

  // Once the targeted bank loads on mount, align chapter/topic casing and enter Practice Mode if requested.
  useEffect(() => {
    if (appliedInitialPracticeRef.current || !questions || questions.length === 0) return;
    appliedInitialPracticeRef.current = true;

    let nextChapter = filters.chapter;
    if (nextChapter !== ALL) {
      const matchedChapter = chapters.find((c) => c.toLowerCase() === nextChapter.toLowerCase());
      nextChapter = matchedChapter ?? ALL;
    }

    let nextTopics = filters.topics;
    if (nextTopics.length > 0 && nextChapter !== ALL) {
      const chapterTopics = topicsOfChapter(all, nextChapter);
      const matchedTopic = chapterTopics.find((t) => t.topic.toLowerCase() === nextTopics[0].toLowerCase());
      nextTopics = matchedTopic ? [matchedTopic.topic] : [];
    } else if (nextChapter === ALL) {
      nextTopics = [];
    }

    if (nextChapter !== filters.chapter || nextTopics.length !== filters.topics.length) {
      setFilters((f) => ({ ...f, chapter: nextChapter, topics: nextTopics }));
    }

    if (initialTarget.practiceMode) {
      const targetList = sortQuestions(
        filterQuestions(all, { ...filters, chapter: nextChapter, topics: nextTopics }),
        sort
      );
      if (targetList.length > 0) {
        const targetIdx = initialTarget.questionId
          ? targetList.findIndex((q) => q.id === initialTarget.questionId)
          : -1;
        setStep(targetIdx >= 0 ? targetIdx : 0);
        setPracticing(true);
      }
    }
  }, [questions, all, chapters, filters, sort, initialTarget]);

  const summary = summarize(visible);
  const sections = useMemo(() => groupByMarks(visible), [visible]);
  const hasTags = filters.pyq || filters.important || filters.difficulty !== null;
  const ticked = filters.topics.length;

  const startPractice = () => {
    setStep(0);
    setPicked({});
    setCheckResults({});
    setCheckError('');
    setPracticing(true);
  };
  const current = visible[Math.min(step, Math.max(visible.length - 1, 0))];
  const isOneMarkMcq = Boolean(
    current && current.marks === 1 && Array.isArray(current.options) && current.options.length > 0
  );
  const currentResult = current ? checkResults[current.id] : undefined;
  const practicedCount = Object.keys(checkResults).length;
  const correctCount = Object.values(checkResults).filter((r) => r.is_correct).length;
  const sessionAccuracy = practicedCount > 0 ? Math.round((correctCount / practicedCount) * 100) : 0;

  const handleCheckAnswer = async () => {
    if (!current || !isOneMarkMcq) return;
    const selectedOption = picked[current.id];
    if (selectedOption === undefined) return;
    setCheckingId(current.id);
    setCheckError('');
    try {
      const res = await apiRequest<PracticeCheckResult>('/student/practice/check', {
        method: 'POST',
        body: JSON.stringify({ question_id: current.id, selected_option: selectedOption }),
      });
      setCheckResults((prev) => ({ ...prev, [current.id]: res }));
      invalidateStudentAnalyticsCaches();
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : 'Unable to check answer right now.');
    } finally {
      setCheckingId(null);
    }
  };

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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <h2 className="font-headline text-headline-sm">Practice · {Math.min(step + 1, visible.length)} of {visible.length}</h2>
                  {practicedCount > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint font-mono text-mono-sm tabular-nums">
                      Practiced: {practicedCount} · Correct: {correctCount} ({sessionAccuracy}%)
                    </span>
                  )}
                </div>
                <button type="button" className={plain} onClick={() => setPracticing(false)}>End practice</button>
              </div>
              <QuestionCard
                q={current}
                index={step + 1}
                picked={picked[current.id]}
                onPick={(k) => {
                  setPicked({ ...picked, [current.id]: k });
                  setCheckError('');
                  if (checkResults[current.id]) {
                    setCheckResults((prev) => {
                      const next = { ...prev };
                      delete next[current.id];
                      return next;
                    });
                  }
                }}
              />
              {isOneMarkMcq ? (
                <div className="flex flex-col gap-gutter-xs">
                  <div className="flex flex-wrap items-center gap-gutter-sm">
                    <button
                      type="button"
                      className={button}
                      disabled={picked[current.id] === undefined || checkingId === current.id}
                      onClick={() => void handleCheckAnswer()}
                    >
                      {checkingId === current.id ? 'Checking...' : 'Check Answer'}
                    </button>
                    {picked[current.id] === undefined && !currentResult && (
                      <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Select an option to check your answer.
                      </span>
                    )}
                  </div>
                  {checkError && (
                    <p role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">
                      ⚠ {checkError}
                    </p>
                  )}
                  {currentResult && (
                    <div
                      role="status"
                      className={`p-gutter-sm rounded border flex flex-col gap-1 ${
                        currentResult.is_correct
                          ? 'bg-light-success-tint dark:bg-dark-success-tint border-light-success/30 dark:border-dark-success/30 text-light-on-success-tint dark:text-dark-on-success-tint'
                          : 'bg-light-error-tint dark:bg-dark-error-tint border-light-error/30 dark:border-dark-error/30 text-light-on-error-tint dark:text-dark-on-error-tint'
                      }`}
                    >
                      <div className="flex items-center gap-gutter-xs font-label text-label-md">
                        {currentResult.is_correct ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        ) : (
                          <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          {currentResult.is_correct
                            ? `Correct! (${LETTERS[currentResult.correct_option] ?? currentResult.correct_option})`
                            : `Incorrect · Correct option: ${LETTERS[currentResult.correct_option] ?? currentResult.correct_option}`}
                        </span>
                      </div>
                      {currentResult.explanation && (
                        <p className="font-body text-body-sm">
                          {formatMathText(currentResult.explanation)}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Answers are not shown to students; your teacher reviews them in class.
                </p>
              )}
              <div className="flex justify-between gap-gutter-sm">
                <button type="button" className={plain} disabled={step === 0} onClick={() => { setCheckError(''); setStep(step - 1); }}>Previous</button>
                <button type="button" className={button} disabled={step >= visible.length - 1} onClick={() => { setCheckError(''); setStep(step + 1); }}>Next</button>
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
