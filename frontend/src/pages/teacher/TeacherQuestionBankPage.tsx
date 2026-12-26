import React, { useMemo, useState } from 'react';
import type { BankQuestionItem } from '../../types/academia';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
import { CustomSelect } from '../../components/common/CustomSelect';
import { ImportanceBadge } from '../../components/common/ImportanceBadge';
import { ImportanceControl } from '../../components/exam/ImportanceControl';
import { Spinner } from '../../components/common/Loader';
import { QuestionBankPdfButton } from '../../components/export/QuestionBankPdfButton';
import { ResourceLibrarySection } from '../../components/export/ResourceLibrarySection';
import { getUserProfile } from '../../services/apiClient';
import { formatMathText } from '../../utils/mathText';

interface TeacherQuestionBankPageProps {
  questions: BankQuestionItem[];
  onRequestTakedown: (
    questionId: string,
    reason: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

export const TeacherQuestionBankPage: React.FC<TeacherQuestionBankPageProps> = ({
  questions,
  onRequestTakedown,
}) => {
  const profile = getUserProfile();
  const [activeTab, setActiveTab] = useState<'questions' | 'sample_papers' | 'study_materials'>('questions');
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState<string>(profile.classLevel ? String(profile.classLevel) : 'All');
  const [subjectFilter, setSubjectFilter] = useState<string>(profile.subject ?? 'All');
  const [chapterFilter, setChapterFilter] = useState<string>('All');
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [difficultyFilter, setDifficultyFilter] = useState<string>('All');
  const [pyqOnly, setPyqOnly] = useState(false);
  const [importantOnly, setImportantOnly] = useState(false);

  const [sourceModalQ, setSourceModalQ] = useState<BankQuestionItem | null>(null);
  const [takedownTarget, setTakedownTarget] = useState<BankQuestionItem | null>(
    null
  );
  const [takedownReason, setTakedownReason] = useState('');
  const [takedownError, setTakedownError] = useState<string | null>(null);

  const subjectOptions = useMemo(
    () => Array.from(new Set(questions.map((q) => q.subject))),
    [questions]
  );

  const chapterOptions = useMemo(() => {
    const base =
      subjectFilter === 'All'
        ? questions
        : questions.filter((q) => q.subject === subjectFilter);
    return Array.from(new Set(base.map((q) => q.chapter)));
  }, [questions, subjectFilter]);

  const topicOptions = useMemo(() => {
    if (chapterFilter === 'All') return [];
    const counts = new Map<string, number>();
    questions
      .filter((q) => (subjectFilter === 'All' || q.subject === subjectFilter) && q.chapter === chapterFilter)
      .forEach((q) => {
        const t = (q.topic || q.chapter || 'General').trim();
        counts.set(t, (counts.get(t) ?? 0) + 1);
      });
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [questions, subjectFilter, chapterFilter]);

  const filteredQuestions = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return questions.filter((q) => {
      if (classFilter !== 'All' && String(q.classLevel) !== classFilter) {
        return false;
      }
      if (subjectFilter !== 'All' && q.subject !== subjectFilter) {
        return false;
      }
      if (chapterFilter !== 'All' && q.chapter !== chapterFilter) {
        return false;
      }
      if (
        selectedTopics.length > 0 &&
        !selectedTopics.includes((q.topic || q.chapter || 'General').trim())
      ) {
        return false;
      }
      if (difficultyFilter !== 'All' && q.difficulty !== difficultyFilter) {
        return false;
      }
      if (pyqOnly && !q.isPyq) {
        return false;
      }
      if (importantOnly && !q.isImportant) {
        return false;
      }
      if (
        term &&
        !q.stem.toLowerCase().includes(term) &&
        !q.chapter.toLowerCase().includes(term) &&
        !q.topic.toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [
    questions,
    searchQuery,
    classFilter,
    subjectFilter,
    chapterFilter,
    selectedTopics,
    difficultyFilter,
    pyqOnly,
    importantOnly,
  ]);

  const [takedownSubmitting, setTakedownSubmitting] = useState(false);

  const handleTakedownSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!takedownTarget) return;
    setTakedownSubmitting(true);
    const res = await onRequestTakedown(takedownTarget.id, takedownReason);
    setTakedownSubmitting(false);
    if (!res.ok) {
      setTakedownError(res.error ?? 'Provide a reason.');
      return;
    }
    setTakedownError(null);
    setTakedownReason('');
    setTakedownTarget(null);
  };

  return (
    <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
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

      {activeTab !== 'questions' ? (
        <ResourceLibrarySection
          key={activeTab}
          resourceType={activeTab === 'sample_papers' ? 'Sample Question Paper' : 'Study Material'}
          classLevel={classFilter === 'All' ? undefined : Number(classFilter)}
          subject={subjectFilter}
        />
      ) : (
        <>
      {/* Top Filter Bar */}
      <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-sm lg:p-gutter-md flex flex-col gap-gutter-xs lg:gap-gutter-sm">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-gutter-xs lg:gap-gutter-sm">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search questions..."
            aria-label="Search approved questions"
            className="col-span-2 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-1.5 font-body text-body-sm"
          />

          <CustomSelect
            ariaLabel="Class"
            value={classFilter}
            onChange={setClassFilter}
            options={[
              { value: 'All', label: 'All Classes' },
              { value: '12', label: 'Class 12' },
              { value: '10', label: 'Class 10' },
            ]}
          />

          <CustomSelect
            ariaLabel="Subject"
            value={subjectFilter}
            onChange={(v) => {
              setSubjectFilter(v);
              setChapterFilter('All');
              setSelectedTopics([]);
            }}
            options={[
              { value: 'All', label: 'All Subjects' },
              ...subjectOptions.map((s) => ({ value: s, label: s })),
            ]}
          />

          <CustomSelect
            ariaLabel="Chapter"
            value={chapterFilter}
            onChange={(v) => {
              setChapterFilter(v);
              setSelectedTopics([]);
            }}
            className="hidden lg:block"
            options={[
              { value: 'All', label: 'All Chapters' },
              ...chapterOptions.map((c) => ({ value: c, label: c })),
            ]}
          />

          <CustomSelect
            ariaLabel="Difficulty"
            value={difficultyFilter}
            onChange={setDifficultyFilter}
            className="hidden lg:block"
            options={[
              { value: 'All', label: 'All Difficulty' },
              { value: 'Easy', label: 'Easy' },
              { value: 'Medium', label: 'Medium' },
              { value: 'Hard', label: 'Hard' },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-1.5 lg:gap-gutter-sm">
            <button
              type="button"
              onClick={() => setPyqOnly((prev) => !prev)}
              className={`px-2 lg:px-gutter-sm py-0.5 lg:py-1 rounded-full font-label text-label-md transition-colors cursor-pointer ${
                pyqOnly
                  ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                  : 'bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline'
              }`}
            >
              <span className="lg:hidden">PYQ</span>
              <span className="hidden lg:inline">PYQ (Previous Year)</span>
            </button>
            <button
              type="button"
              onClick={() => setImportantOnly((prev) => !prev)}
              className={`px-2 lg:px-gutter-sm py-0.5 lg:py-1 rounded-full font-label text-label-md transition-colors cursor-pointer ${
                importantOnly
                  ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                  : 'bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline'
              }`}
            >
              <span className="lg:hidden">Important</span>
              <span className="hidden lg:inline">Important Question</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            {classFilter !== 'All' && subjectFilter !== 'All' && (
              <QuestionBankPdfButton
                classLevel={Number(classFilter)}
                subject={subjectFilter}
                chapter={chapterFilter === 'All' ? '' : chapterFilter}
                topics={selectedTopics}
                disabled={filteredQuestions.length === 0}
              />
            )}
            <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {filteredQuestions.length} Approved {filteredQuestions.length === 1 ? 'Question' : 'Questions'}
            </span>
          </div>
        </div>

        {topicOptions.length > 0 && (
          <div className="pt-gutter-xs border-t border-light-outline/60 dark:border-dark-outline/60 flex flex-wrap items-center gap-2">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Topics in {chapterFilter}:
            </span>
            <button
              type="button"
              onClick={() => setSelectedTopics(topicOptions.map((t) => t.name))}
              className="font-label text-label-sm text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
            >
              Select all
            </button>
            {selectedTopics.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedTopics([])}
                className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
            {topicOptions.map((t) => {
              const checked = selectedTopics.includes(t.name);
              return (
                <label
                  key={t.name}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-body text-body-sm cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedTopics((prev) =>
                        prev.includes(t.name) ? prev.filter((x) => x !== t.name) : [...prev, t.name]
                      )
                    }
                  />
                  <span>{t.name}</span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    ({t.count})
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </section>

      {/* Question Cards Feed */}
      <section className="flex flex-col gap-gutter-md">
        {filteredQuestions.length === 0 ? (
          <div className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {questions.length === 0
                ? 'No approved questions in your school bank yet. Questions appear here after HOD approval.'
                : 'No approved questions match the current filters.'}
            </p>
            {questions.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setClassFilter('All');
                  setSubjectFilter('All');
                  setChapterFilter('All');
                  setSelectedTopics([]);
                  setDifficultyFilter('All');
                  setPyqOnly(false);
                  setImportantOnly(false);
                }}
                className="px-gutter-md py-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-gutter-lg">
            {Array.from(
              filteredQuestions.reduce((acc, q) => {
                const list = acc.get(q.marks) ?? [];
                list.push(q);
                acc.set(q.marks, list);
                return acc;
              }, new Map<number, BankQuestionItem[]>())
            )
              .sort((a, b) => a[0] - b[0])
              .map(([marks, items], sIdx) => (
                <div key={marks} className="flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between gap-2 pb-1 border-b border-light-outline dark:border-dark-outline">
                    <h3 className="font-headline text-headline-sm">
                      Section {String.fromCharCode(65 + sIdx)} · {marks}-Mark {items.length === 1 ? 'Question' : 'Questions'}
                    </h3>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {items.length} {items.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                  <div className="flex flex-col gap-gutter-sm lg:gap-gutter-md">
                    {items.map((q) => (
            <article
              key={q.id}
              className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-xs lg:gap-gutter-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <StatusBadge label="Approved" />
                  <ImportanceBadge q={{ is_important: q.isImportant, importance: q.importance }} />
                  {q.pyqLabel && (
                    <StatusBadge label={q.pyqLabel} tone="accent" mono />
                  )}
                  <span className="hidden lg:inline font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Class {q.classLevel} · {q.subject} · {q.chapter}
                    {q.topic && q.topic !== q.chapter ? ` · ${q.topic}` : ''}
                  </span>
                </div>

                <div className="flex items-center gap-gutter-sm">
                  <span className="px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-mono text-mono-sm">
                    {q.marks} {q.marks === 1 ? 'Mark' : 'Marks'}
                  </span>
                  <StatusBadge
                    label={q.difficulty}
                    tone={
                      q.difficulty === 'Hard'
                        ? 'error'
                        : q.difficulty === 'Medium'
                          ? 'warning'
                          : 'success'
                    }
                  />
                </div>
              </div>

              <span className="lg:hidden font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Class {q.classLevel} · {q.subject} · {q.chapter}
              </span>

              <p className="font-body text-body-sm lg:text-body-md">{formatMathText(q.stem)}</p>

              <footer className="grid grid-cols-2 lg:flex lg:items-center lg:justify-end gap-gutter-xs lg:gap-gutter-sm pt-gutter-xs lg:border-t lg:border-light-outline lg:dark:border-dark-outline">
                <div className="col-span-2 lg:mr-auto">
                  <ImportanceControl questionId={q.id} isImportant={q.isImportant} importance={q.importance} />
                </div>
                <button
                  type="button"
                  onClick={() => setSourceModalQ(q)}
                  className="py-1.5 lg:py-1 lg:px-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md cursor-pointer"
                >
                  View Source
                </button>
                <button
                  type="button"
                  disabled={q.takedownRequested}
                  onClick={() => {
                    setTakedownTarget(q);
                    setTakedownReason('');
                    setTakedownError(null);
                  }}
                  className="py-1.5 lg:py-1 lg:px-gutter-sm rounded bg-light-error-tint dark:bg-dark-error-tint text-light-on-error-tint dark:text-dark-on-error-tint font-label text-label-md disabled:opacity-60 cursor-pointer"
                >
                  {q.takedownRequested ? (
                    'Takedown Requested'
                  ) : (
                    <>
                      <span className="lg:hidden">Request Takedown</span>
                      <span className="hidden lg:inline">
                        Report / Request Takedown
                      </span>
                    </>
                  )}
                </button>
              </footer>
            </article>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        )}
      </section>

      {/* Source Provenance Modal */}
      <Modal
        isOpen={sourceModalQ !== null}
        title="Question Source & Provenance"
        subtitle={
          sourceModalQ
            ? `Class ${sourceModalQ.classLevel} · ${sourceModalQ.subject} · ${sourceModalQ.board}`
            : ''
        }
        onClose={() => setSourceModalQ(null)}
      >
        {sourceModalQ && (
          <div className="flex flex-col gap-gutter-md">
            <div className="p-gutter-md rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Source Document
              </span>
              <span className="font-title text-title-md">
                {sourceModalQ.sourcePaper}
              </span>
              <span className="font-mono text-mono-sm text-light-success dark:text-dark-success">
                {sourceModalQ.approvedAt} · {sourceModalQ.aiConfidence}% AI
                Confidence
              </span>
            </div>
            <p className="font-body text-body-sm">{formatMathText(sourceModalQ.stem)}</p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSourceModalQ(null)}
                className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Takedown Request Modal */}
      <Modal
        isOpen={takedownTarget !== null}
        title="Report / Request Takedown"
        subtitle="Submits governance flag to Platform Admin & HOD queue"
        onClose={() => setTakedownTarget(null)}
      >
        <form onSubmit={handleTakedownSubmit} className="flex flex-col gap-gutter-md">
          {takedownTarget && (
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Class {takedownTarget.classLevel} {takedownTarget.subject} ·{' '}
              {takedownTarget.chapter} ({takedownTarget.marks} Marks)
            </p>
          )}
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Reason for Takedown</span>
            <textarea
              rows={3}
              value={takedownReason}
              onChange={(e) => {
                setTakedownReason(e.target.value);
                if (takedownError) setTakedownError(null);
              }}
              placeholder="e.g., Out of 2026 CBSE syllabus, duplicate wording, or scan formula error..."
              className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm"
            />
          </label>
          {takedownError && (
            <p className="font-body text-body-sm text-light-error dark:text-dark-error">
              {takedownError}
            </p>
          )}
          <div className="flex justify-end gap-gutter-sm">
            <button
              type="button"
              onClick={() => setTakedownTarget(null)}
              className="px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={takedownSubmitting}
              className="inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error font-label text-label-md disabled:opacity-60 cursor-pointer"
            >
              {takedownSubmitting && <Spinner size="xs" />}
              <span>Submit Takedown Request</span>
            </button>
          </div>
        </form>
      </Modal>
        </>
      )}
    </div>
  );
};
