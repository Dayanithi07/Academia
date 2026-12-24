import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { CustomSelect } from '../../components/common/CustomSelect';
import { SkeletonList, Spinner } from '../../components/common/Loader';
import type { StudentPracticeQuestion } from '../../types/academia';
import { formatMathText } from '../../utils/mathText';

interface StudentQuestionBankPageProps {
  questions: StudentPracticeQuestion[];
  loading?: boolean;
  onRecordPractice: (input: {
    subject: string;
    isCorrect: boolean;
  }) => Promise<void>;
}

type DifficultyTag = 'Easy' | 'Medium' | 'Hard';

export const StudentQuestionBankPage: React.FC<
  StudentQuestionBankPageProps
> = ({ questions, loading = false, onRecordPractice }) => {
  const [searchParams] = useSearchParams();
  const feedRef = useRef<HTMLElement>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);

  const subjects = useMemo(() => {
    const list = Array.from(new Set(questions.map((q) => q.subject)));
    return list;
  }, [questions]);

  const paramSubject = searchParams.get('subject');
  const paramChapter = searchParams.get('chapter');

  const [selectedSubject, setSelectedSubject] = useState<string>(() => {
    if (paramSubject && subjects.includes(paramSubject)) {
      return paramSubject;
    }
    return subjects.includes('Physics') ? 'Physics' : subjects[0] ?? 'All';
  });

  const chaptersForSubject = useMemo(() => {
    const base =
      selectedSubject === 'All'
        ? questions
        : questions.filter((q) => q.subject === selectedSubject);
    return Array.from(new Set(base.map((q) => q.chapter)));
  }, [questions, selectedSubject]);

  const [selectedChapter, setSelectedChapter] = useState<string>(() => {
    if (paramChapter) return paramChapter;
    return "Ch 1: Electrostatics — Gauss's Law";
  });

  const [filterPyq, setFilterPyq] = useState(false);
  const [filterImportant, setFilterImportant] = useState(false);
  const [difficultyFilter, setDifficultyFilter] =
    useState<DifficultyTag | null>(null);

  const [selectedOptions, setSelectedOptions] = useState<
    Record<string, number>
  >({
    'spq-1': 0,
  });
  const [subjectiveDrafts, setSubjectiveDrafts] = useState<
    Record<string, string>
  >({});
  const [checkedQuestions, setCheckedQuestions] = useState<
    Record<string, { checked: boolean; isCorrect: boolean; promptError?: string }>
  >({});

  useEffect(() => {
    if (paramSubject && subjects.includes(paramSubject)) {
      setSelectedSubject(paramSubject);
    }
    if (paramChapter) {
      setSelectedChapter(paramChapter);
    }
  }, [paramSubject, paramChapter, subjects]);

  useEffect(() => {
    if (
      selectedChapter !== 'All' &&
      chaptersForSubject.length > 0 &&
      !chaptersForSubject.includes(selectedChapter)
    ) {
      setSelectedChapter(chaptersForSubject[0]);
    }
  }, [chaptersForSubject, selectedChapter]);

  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (selectedSubject !== 'All' && q.subject !== selectedSubject) {
        return false;
      }
      if (selectedChapter !== 'All' && q.chapter !== selectedChapter) {
        return false;
      }
      if (filterPyq && !q.isPyq) return false;
      if (filterImportant && !q.isImportant) return false;
      if (difficultyFilter && q.difficulty !== difficultyFilter) return false;
      return true;
    });
  }, [
    questions,
    selectedSubject,
    selectedChapter,
    filterPyq,
    filterImportant,
    difficultyFilter,
  ]);

  const handleCheckAnswer = async (q: StudentPracticeQuestion) => {
    if (q.type === 'MCQ') {
      const picked = selectedOptions[q.id];
      if (picked === undefined) {
        setCheckedQuestions((prev) => ({
          ...prev,
          [q.id]: {
            checked: false,
            isCorrect: false,
            promptError: 'Select an option before checking your answer.',
          },
        }));
        return;
      }
      const isCorrect = picked === q.correctOptionIndex;
      setCheckedQuestions((prev) => ({
        ...prev,
        [q.id]: { checked: true, isCorrect },
      }));
      setCheckingId(q.id);
      try {
        await onRecordPractice({ subject: q.subject, isCorrect });
      } finally {
        setCheckingId(null);
      }
      return;
    }

    setCheckedQuestions((prev) => ({
      ...prev,
      [q.id]: { checked: true, isCorrect: true },
    }));
    setCheckingId(q.id);
    try {
      await onRecordPractice({ subject: q.subject, isCorrect: true });
    } finally {
      setCheckingId(null);
    }
  };

  const resetTagFilters = () => {
    setFilterPyq(false);
    setFilterImportant(false);
    setDifficultyFilter(null);
  };

  return (
    <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
      <div className="hidden lg:flex items-center justify-between gap-gutter-md">
        <h2 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
          Approved Question Bank &amp; Self-Practice
        </h2>
      </div>

      {/* Cascading Filter Bar */}
      <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm lg:gap-gutter-md">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-sm lg:gap-gutter-md items-end">
          <div className="lg:col-span-3 flex flex-col gap-1">
            <label
              htmlFor="subject-select"
              className="hidden lg:block font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
            >
              Select Subject
            </label>
            <CustomSelect
              id="subject-select"
              ariaLabel="Select Subject"
              value={selectedSubject}
              onChange={(val) => {
                setSelectedSubject(val);
                setSelectedChapter('All');
              }}
              options={[
                ...subjects.map((sub) => ({ value: sub, label: sub })),
                { value: 'All', label: 'All Subjects' },
              ]}
            />
          </div>

          <div className="lg:col-span-5 flex flex-col gap-1">
            <label
              htmlFor="chapter-select"
              className="hidden lg:block font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
            >
              Select Chapter &amp; Topic
            </label>
            <CustomSelect
              id="chapter-select"
              ariaLabel="Select Chapter and Topic"
              value={selectedChapter}
              onChange={setSelectedChapter}
              options={[
                ...chaptersForSubject.map((ch) => ({ value: ch, label: ch })),
                { value: 'All', label: 'All Chapters & Topics' },
              ]}
            />
          </div>

          <div className="lg:col-span-4 flex items-center justify-end gap-gutter-sm">
            <button
              type="button"
              onClick={() =>
                feedRef.current?.scrollIntoView({ behavior: 'smooth' })
              }
              className="w-full lg:w-auto px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-md lg:text-label-lg cursor-pointer"
            >
              Practice Questions ({filteredQuestions.length})
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-xs pt-gutter-xs border-t border-light-outline dark:border-dark-outline">
          <span className="hidden sm:inline font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant mr-1">
            Filter Tags:
          </span>
          <button
            type="button"
            onClick={() => setFilterPyq((p) => !p)}
            className={`px-2.5 py-1 rounded-full font-label text-label-sm sm:text-label-md border cursor-pointer ${
              filterPyq
                ? 'bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint border-light-accent/40 dark:border-dark-accent/40'
                : 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline'
            }`}
          >
            Previous Year
          </button>
          <button
            type="button"
            onClick={() => setFilterImportant((p) => !p)}
            className={`px-2.5 py-1 rounded-full font-label text-label-sm sm:text-label-md border cursor-pointer ${
              filterImportant
                ? 'bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint border-light-accent/40 dark:border-dark-accent/40'
                : 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline'
            }`}
          >
            Important Questions
          </button>
          {(['Easy', 'Medium', 'Hard'] as DifficultyTag[]).map((level) => {
            const active = difficultyFilter === level;
            return (
              <button
                key={level}
                type="button"
                onClick={() =>
                  setDifficultyFilter((prev) => (prev === level ? null : level))
                }
                className={`px-2.5 py-1 rounded-full font-label text-label-sm sm:text-label-md border cursor-pointer ${
                  active
                    ? 'bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint border-light-accent/40 dark:border-dark-accent/40'
                    : 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline'
                }`}
              >
                {level}
              </button>
            );
          })}
          {(filterPyq || filterImportant || difficultyFilter) && (
            <button
              type="button"
              onClick={resetTagFilters}
              className="ml-auto font-label text-label-sm text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
            >
              Clear tags
            </button>
          )}
        </div>
      </section>

      {/* Interactive Practice Card Feed */}
      <section ref={feedRef} className="flex flex-col gap-gutter-md">
        {loading ? (
          <SkeletonList items={5} variant="question" />
        ) : filteredQuestions.length === 0 ? (
          <div className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-lg text-center flex flex-col items-center gap-gutter-sm">
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              No approved practice questions match these active filter tags.
            </p>
            <button
              type="button"
              onClick={() => {
                resetTagFilters();
                setSelectedChapter('All');
              }}
              className="px-gutter-md py-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover cursor-pointer"
            >
              Show All Questions in {selectedSubject}
            </button>
          </div>
        ) : (
          filteredQuestions.map((q) => {
            const state = checkedQuestions[q.id];
            const pickedIdx = selectedOptions[q.id];

            return (
              <article
                key={q.id}
                className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md"
              >
                <div className="flex items-center justify-between gap-gutter-sm">
                  <div className="flex flex-wrap items-center gap-gutter-xs sm:gap-gutter-sm">
                    <span className="px-2.5 py-0.5 rounded-full bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint font-label text-label-sm sm:text-label-md">
                      {q.sourceLabel}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-sm">
                      {q.difficulty}
                    </span>
                  </div>
                  <span className="font-mono text-mono-sm tabular-nums whitespace-nowrap">
                    {q.marks} {q.marks === 1 ? 'Mark' : 'Marks'} · {q.type}
                  </span>
                </div>

                <p className="font-body text-body-md lg:text-body-lg text-light-on-surface dark:text-dark-on-surface">
                  {formatMathText(q.stem)}
                </p>

                {q.type === 'MCQ' && q.options ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-xs sm:gap-gutter-sm">
                    {q.options.map((opt, idx) => {
                      const isSelected = pickedIdx === idx;
                      return (
                        <label
                          key={opt}
                          className={`p-gutter-sm rounded border flex items-center gap-gutter-sm cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-light-surface dark:bg-dark-surface border-light-accent dark:border-dark-accent'
                              : 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`practice-${q.id}`}
                            checked={isSelected}
                            onChange={() =>
                              setSelectedOptions((prev) => ({
                                ...prev,
                                [q.id]: idx,
                              }))
                            }
                            className="text-light-accent dark:text-dark-accent focus-visible:ring-2 focus-visible:ring-light-accent"
                          />
                          <span className="font-body text-body-sm sm:text-body-md">
                            {formatMathText(opt)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <textarea
                    rows={3}
                    value={subjectiveDrafts[q.id] ?? ''}
                    onChange={(e) =>
                      setSubjectiveDrafts((prev) => ({
                        ...prev,
                        [q.id]: e.target.value,
                      }))
                    }
                    placeholder="Type your derivation steps or key formula..."
                    className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-gutter-sm font-body text-body-md focus:outline-none focus-visible:ring-2 focus-visible:ring-light-accent dark:focus-visible:ring-dark-accent"
                  />
                )}

                {state?.promptError && (
                  <p className="font-body text-body-sm text-light-error dark:text-dark-error">
                    {state.promptError}
                  </p>
                )}

                <div className="flex items-center justify-between pt-gutter-xs">
                  <button
                    type="button"
                    disabled={checkingId === q.id}
                    onClick={() => void handleCheckAnswer(q)}
                    className="w-full sm:w-auto px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-md cursor-pointer inline-flex items-center justify-center gap-gutter-xs disabled:opacity-60"
                  >
                    {checkingId === q.id && <Spinner size="xs" />}
                    <span>{checkingId === q.id ? 'Checking...' : 'Check Answer'}</span>
                  </button>
                </div>

                {state?.checked && (
                  <div
                    className={`p-gutter-sm lg:p-gutter-md rounded border flex flex-col gap-1 ${
                      state.isCorrect
                        ? 'bg-light-success-tint dark:bg-dark-success-tint border-light-success/30 dark:border-dark-success/30 text-light-on-success-tint dark:text-dark-on-success-tint'
                        : 'bg-light-error-tint dark:bg-dark-error-tint border-light-error/30 dark:border-dark-error/30 text-light-on-error-tint dark:text-dark-on-error-tint'
                    }`}
                  >
                    <span className="font-label text-label-md inline-flex items-center gap-1.5">
                      {state.isCorrect ? (
                        <>
                          <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>
                            {q.type === 'Subjective'
                              ? 'Model Solution & Marking Guide'
                              : 'Correct! Instant Solution & Explanation'}
                          </span>
                        </>
                      ) : (
                        <>
                          <X className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Incorrect — Solution &amp; Explanation</span>
                        </>
                      )}
                    </span>
                    <p className="font-body text-body-sm">{formatMathText(q.explanation)}</p>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
};
