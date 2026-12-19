import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { StatusBadge } from '../../components/common/StatusBadge';
import type { StudentAttemptRecord } from '../../types/academia';

interface StudentResultsPageProps {
  attempts: StudentAttemptRecord[];
}

export const StudentResultsPage: React.FC<StudentResultsPageProps> = ({
  attempts,
}) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = searchParams.get('attemptId');

  const activeAttempt =
    attempts.find((a) => a.id === requestedId) ?? attempts[0];

  const [expandedSolutions, setExpandedSolutions] = useState<
    Record<string, boolean>
  >(() => {
    const initial: Record<string, boolean> = {};
    const firstPartial = activeAttempt?.questionReviews.find(
      (q) => q.status === 'Partial'
    );
    if (firstPartial) {
      initial[firstPartial.id] = true;
    }
    return initial;
  });

  useEffect(() => {
    const firstPartial = activeAttempt?.questionReviews.find(
      (q) => q.status === 'Partial'
    );
    if (firstPartial) {
      setExpandedSolutions((prev) =>
        Object.keys(prev).length === 0 ? { [firstPartial.id]: true } : prev
      );
    }
  }, [activeAttempt]);

  if (!activeAttempt) {
    return (
      <div className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-lg flex flex-col gap-gutter-md">
        <h2 className="font-headline text-headline-md">
          No Attempt History Recorded Yet
        </h2>
        <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Complete an assigned examination to view score breakdowns and solutions.
        </p>
        <button
          type="button"
          onClick={() => navigate('/student/exams')}
          className="self-start px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg cursor-pointer"
        >
          View Assigned Examinations
        </button>
      </div>
    );
  }

  const scorePercent = Math.round(
    (activeAttempt.totalScore / Math.max(1, activeAttempt.maxScore)) * 100
  );

  const toggleSolution = (reviewId: string) => {
    setExpandedSolutions((prev) => ({
      ...prev,
      [reviewId]: !prev[reviewId],
    }));
  };

  return (
    <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-1">
          <h2 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            {activeAttempt.title}
          </h2>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Submitted on {activeAttempt.submittedAt}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          {attempts.length > 1 && (
            <select
              aria-label="Select attempt record"
              value={activeAttempt.id}
              onChange={(e) => {
                setExpandedSolutions({});
                setSearchParams({ attemptId: e.target.value });
              }}
              className="rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-label text-label-md focus:outline-none focus-visible:ring-2 focus-visible:ring-light-accent dark:focus-visible:ring-dark-accent"
            >
              {attempts.map((att) => (
                <option key={att.id} value={att.id}>
                  {att.shortTitle} ({att.totalScore}/{att.maxScore})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => navigate('/student')}
            className="hidden sm:inline-flex px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-lg cursor-pointer"
          >
            Return to Dashboard
          </button>
          <button
            type="button"
            onClick={() =>
              navigate(
                `/student/bank?subject=${encodeURIComponent(
                  activeAttempt.subject
                )}`
              )
            }
            className="w-full sm:w-auto px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-lg cursor-pointer"
          >
            Practice Weak Topics
          </button>
        </div>
      </div>

      {/* Score Summary Banner */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-xs sm:gap-gutter-md">
        <article className="col-span-2 lg:col-span-1 bg-light-success-tint dark:bg-dark-success-tint border border-light-success/30 dark:border-dark-success/30 rounded-md p-gutter-md lg:p-gutter-lg flex flex-row lg:flex-col items-center lg:items-start justify-between gap-1">
          <span className="font-label text-label-md text-light-on-success-tint dark:text-dark-on-success-tint">
            Total Marks
          </span>
          <span className="font-mono text-headline-md lg:text-headline-lg text-light-on-success-tint dark:text-dark-on-success-tint tabular-nums">
            {activeAttempt.totalScore} / {activeAttempt.maxScore} · {scorePercent}%
          </span>
        </article>

        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-sm sm:p-gutter-md lg:p-gutter-lg flex flex-col gap-1">
          <span className="font-label text-label-sm sm:text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Objective Marks
          </span>
          <span className="font-mono text-mono-lg lg:text-headline-lg tabular-nums">
            {activeAttempt.objectiveScore} / {activeAttempt.objectiveMax}
          </span>
        </article>

        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-sm sm:p-gutter-md lg:p-gutter-lg flex flex-col gap-1">
          <span className="font-label text-label-sm sm:text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Subjective Marks
          </span>
          <span className="font-mono text-mono-lg lg:text-headline-lg tabular-nums">
            {activeAttempt.subjectiveScore} / {activeAttempt.subjectiveMax}
          </span>
        </article>

        <article className="col-span-2 lg:col-span-1 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-sm sm:p-gutter-md lg:p-gutter-lg flex flex-row lg:flex-col items-center lg:items-start justify-between gap-1">
          <span className="font-label text-label-sm sm:text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Time Taken
          </span>
          <span className="font-mono text-mono-lg lg:text-headline-lg tabular-nums">
            {activeAttempt.timeTakenMinutes} mins
          </span>
        </article>
      </section>

      {/* Topic & Chapter Breakdown */}
      <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md">
        <h3 className="font-headline text-headline-sm border-b border-light-outline dark:border-dark-outline pb-gutter-xs">
          Topic &amp; Chapter Breakdown
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md lg:gap-gutter-lg">
          {activeAttempt.chapterBreakdown.map((ch) => {
            const pillBg = ch.isWeak
              ? 'bg-light-warning-tint dark:bg-dark-warning-tint text-light-on-warning-tint dark:text-dark-on-warning-tint'
              : 'bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint';
            const barColor = ch.isWeak
              ? 'bg-light-warning dark:bg-dark-warning'
              : ch.percent >= 85
              ? 'bg-light-success dark:bg-dark-success'
              : 'bg-light-accent dark:bg-dark-accent';

            return (
              <div key={ch.chapter} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-gutter-xs">
                  <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                    {ch.chapter}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-mono text-mono-sm tabular-nums ${pillBg}`}
                  >
                    {ch.percent}%{ch.isWeak ? ' [Weak]' : ''}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-light-outline dark:bg-dark-outline overflow-hidden">
                  <div
                    className={`h-full rounded-full ${barColor}`}
                    style={{ width: `${Math.min(100, ch.percent)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Question-by-Question Review */}
      <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md overflow-hidden">
        <div className="px-gutter-md lg:px-gutter-lg py-gutter-md border-b border-light-outline dark:border-dark-outline">
          <h3 className="font-headline text-headline-sm">
            Question-by-Question Review
          </h3>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-md">
                <th className="py-gutter-sm px-gutter-lg">Q#</th>
                <th className="py-gutter-sm px-gutter-md">Topic</th>
                <th className="py-gutter-sm px-gutter-md">Marks Awarded</th>
                <th className="py-gutter-sm px-gutter-md">Status</th>
                <th className="py-gutter-sm px-gutter-lg text-right">Solution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline dark:divide-dark-outline font-body text-body-md">
              {activeAttempt.questionReviews.map((q) => {
                const isExpanded = Boolean(expandedSolutions[q.id]);
                return (
                  <React.Fragment key={q.id}>
                    <tr>
                      <td className="py-gutter-sm px-gutter-lg font-mono text-mono-sm tabular-nums">
                        {q.label}
                      </td>
                      <td className="py-gutter-sm px-gutter-md">{q.topic}</td>
                      <td className="py-gutter-sm px-gutter-md font-mono text-mono-sm tabular-nums">
                        {q.marksAwarded} / {q.maxMarks}
                      </td>
                      <td className="py-gutter-sm px-gutter-md">
                        <StatusBadge label={q.status} />
                      </td>
                      <td className="py-gutter-sm px-gutter-lg text-right">
                        <button
                          type="button"
                          onClick={() => toggleSolution(q.id)}
                          aria-expanded={isExpanded}
                          className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
                        >
                          {isExpanded
                            ? 'Hide Solution'
                            : 'View Detailed Solutions'}
                        </button>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-light-surface dark:bg-dark-surface">
                        <td colSpan={5} className="px-gutter-lg py-gutter-md">
                          <div className="flex flex-col gap-1">
                            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              Official Marking Solution ({q.label}):
                            </span>
                            <p className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                              {q.solution}
                            </p>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="p-gutter-md flex flex-col gap-gutter-sm md:hidden">
          {activeAttempt.questionReviews.map((q) => {
            const isExpanded = Boolean(expandedSolutions[q.id]);
            const topicShort = q.topic.includes('·')
              ? q.topic.split('·').pop()?.trim()
              : q.topic;
            return (
              <div
                key={q.id}
                className="p-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-gutter-xs">
                  <span className="font-mono text-mono-sm">
                    {q.label} · {topicShort}
                  </span>
                  <StatusBadge
                    label={`${q.marksAwarded} / ${q.maxMarks} · ${q.status}`}
                    tone={
                      q.status === 'Correct'
                        ? 'success'
                        : q.status === 'Partial'
                        ? 'warning'
                        : 'error'
                    }
                  />
                </div>
                <button
                  type="button"
                  onClick={() => toggleSolution(q.id)}
                  className="self-start font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
                >
                  {isExpanded ? 'Hide Solution' : 'View Detailed Solutions'}
                </button>
                {isExpanded && (
                  <div className="p-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-body text-body-sm">
                    <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1">
                      Official Marking Solution ({q.label})
                    </p>
                    <p>{q.solution}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
