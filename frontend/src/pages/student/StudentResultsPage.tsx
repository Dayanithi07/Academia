import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, Flag, Search } from 'lucide-react';
import { CustomSelect } from '../../components/common/CustomSelect';
import { SkeletonCard, SkeletonTable, Spinner } from '../../components/common/Loader';
import { StatusBadge } from '../../components/common/StatusBadge';
import { appealStudentResult, confirmStudentResult } from '../../services/liveExam';
import { useSessionState } from '../../lib/useSessionState';
import type { StudentAttemptRecord } from '../../types/academia';
import { formatMathText } from '../../utils/mathText';

interface StudentResultsPageProps {
  attempts: StudentAttemptRecord[];
  loading?: boolean;
  onRefreshResults?: () => Promise<void>;
}

export const StudentResultsPage: React.FC<StudentResultsPageProps> = ({
  attempts,
  loading = false,
  onRefreshResults,
}) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = searchParams.get('attemptId');

  const [tab, setTab] = useSessionState<'unconfirmed' | 'confirmed'>('student_results.tab', 'unconfirmed');
  const [search, setSearch] = useSessionState('student_results.search', '');
  const [subjectFilter, setSubjectFilter] = useSessionState('student_results.subjectFilter', 'All');

  // Sort most recent date on top
  const sortedAttempts = useMemo(
    () =>
      [...attempts].sort((a, b) =>
        (b.submittedAtIso ?? '').localeCompare(a.submittedAtIso ?? '')
      ),
    [attempts]
  );

  const unconfirmedAttempts = useMemo(
    () => sortedAttempts.filter((a) => !a.studentConfirmed),
    [sortedAttempts]
  );
  const confirmedAttempts = useMemo(
    () => sortedAttempts.filter((a) => Boolean(a.studentConfirmed)),
    [sortedAttempts]
  );

  useEffect(() => {
    if (!requestedId && unconfirmedAttempts.length === 0 && confirmedAttempts.length > 0) {
      setTab('confirmed');
    }
  }, [requestedId, unconfirmedAttempts.length, confirmedAttempts.length]);

  const tabAttempts = tab === 'confirmed' ? confirmedAttempts : unconfirmedAttempts;

  const subjects = useMemo(
    () => ['All', ...Array.from(new Set(tabAttempts.map((a) => a.subject).filter(Boolean)))],
    [tabAttempts]
  );

  const filteredAttempts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tabAttempts.filter((a) => {
      if (subjectFilter !== 'All' && a.subject !== subjectFilter) return false;
      if (q && !`${a.title} ${a.subject}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tabAttempts, search, subjectFilter]);

  const activeAttempt = requestedId
    ? sortedAttempts.find((a) => a.id === requestedId)
    : undefined;

  const attemptScopeKey = requestedId || activeAttempt?.id || 'none';
  const [expandedSolutions, setExpandedSolutions] = useSessionState<Record<string, boolean>>(`student_results:${attemptScopeKey}.solutions`, {});
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [showAppealBox, setShowAppealBox] = useSessionState(`student_results:${attemptScopeKey}.showAppeal`, false);
  const [appealScope, setAppealScope] = useSessionState<'common' | 'specific'>(`student_results:${attemptScopeKey}.appealScope`, 'specific');
  const [appealQids, setAppealQids] = useSessionState<string[]>(`student_results:${attemptScopeKey}.appealQids`, []);
  const [appealReason, setAppealReason] = useSessionState(`student_results:${attemptScopeKey}.appealReason`, '');
  const [appealBusy, setAppealBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setActionMsg(null);
  }, [activeAttempt?.id]);

  if (loading) {
    return (
      <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-md">
          <SkeletonCard lines={1} />
          <SkeletonCard lines={1} />
          <SkeletonCard lines={1} />
          <SkeletonCard lines={1} />
        </div>
        <SkeletonTable rows={5} columns={4} />
      </div>
    );
  }

  if (sortedAttempts.length === 0) {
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

  // Main Screen: List of Exams (Pending Evaluation, Corrected / Unconfirmed, Confirmed)
  if (!activeAttempt) {
    return (
      <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
        <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex flex-wrap items-center gap-2" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'unconfirmed'}
                onClick={() => setTab('unconfirmed')}
                className={`px-gutter-md py-gutter-xs rounded font-label text-label-md cursor-pointer transition-colors ${
                  tab === 'unconfirmed'
                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                    : 'bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                Pending &amp; Unconfirmed ({unconfirmedAttempts.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'confirmed'}
                onClick={() => setTab('confirmed')}
                className={`px-gutter-md py-gutter-xs rounded font-label text-label-md cursor-pointer transition-colors ${
                  tab === 'confirmed'
                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                    : 'bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                Confirmed Results ({confirmedAttempts.length})
              </button>
            </div>

            {tabAttempts.length > 1 && (
              <div className="flex flex-wrap items-center gap-gutter-xs">
                <div className="relative min-w-[180px]">
                  <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search exams..."
                    aria-label="Search exam results"
                    className="h-9 pl-8 pr-3 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface font-body text-body-sm"
                  />
                </div>
                {subjects.length > 2 && (
                  <div className="w-40">
                    <CustomSelect
                      ariaLabel="Filter by subject"
                      value={subjectFilter}
                      onChange={setSubjectFilter}
                      options={subjects.map((s) => ({ value: s, label: s === 'All' ? 'All Subjects' : s }))}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {filteredAttempts.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {tab === 'confirmed'
                ? 'No confirmed results yet. Open a corrected exam to review and confirm your marks.'
                : 'No pending or unconfirmed results.'}
            </p>
          ) : (
            <div className="flex flex-col gap-gutter-sm">
              {filteredAttempts.map((att) => {
                const attPending = att.status === 'Submitted';
                const attAppealed = att.appealStatus === 'Appealed';
                const pct = Math.round((att.totalScore / Math.max(1, att.maxScore)) * 100);
                const badgeLabel = att.studentConfirmed
                  ? `Confirmed · ${pct}%`
                  : attPending
                  ? 'Pending Evaluation'
                  : attAppealed
                  ? 'Appeal Sent'
                  : 'Corrected · Review Marks';
                const badgeTone = att.studentConfirmed
                  ? 'success'
                  : attPending || attAppealed
                  ? 'warning'
                  : 'accent';

                return (
                  <div
                    key={att.id}
                    className="p-gutter-md rounded-md border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface flex flex-wrap items-center justify-between gap-gutter-sm"
                  >
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-title text-title-md">{att.title}</span>
                        <StatusBadge label={badgeLabel} tone={badgeTone} />
                      </div>
                      <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {att.subject || 'Examination'} · Submitted {att.submittedAt} · {att.timeTakenMinutes} mins
                      </span>
                    </div>

                    <div className="flex items-center gap-gutter-md shrink-0">
                      <div className="text-right">
                        <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                          Scored Marks
                        </span>
                        <span className="font-mono text-mono-md font-semibold tabular-nums">
                          {attPending ? 'Pending' : `${att.totalScore} / ${att.maxScore}`}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSearchParams({ attemptId: att.id })}
                        className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-md cursor-pointer"
                      >
                        <span>Open</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  // Detail Screen: Opened Exam Result & Breakdown of Attempted Questions Only
  const isPendingEval = activeAttempt.status === 'Submitted';
  const isConfirmed = Boolean(activeAttempt.studentConfirmed);
  const isAppealed = activeAttempt.appealStatus === 'Appealed';
  const scorePercent = Math.round(
    (activeAttempt.totalScore / Math.max(1, activeAttempt.maxScore)) * 100
  );
  const attemptedQuestions = activeAttempt.questionReviews.filter((q) => q.attempted !== false);

  const toggleSolution = (reviewId: string) => {
    setExpandedSolutions((prev) => ({ ...prev, [reviewId]: !prev[reviewId] }));
  };

  const toggleAppealQuestion = (qid: string) => {
    setAppealQids((prev) =>
      prev.includes(qid) ? prev.filter((id) => id !== qid) : [...prev, qid]
    );
  };

  const handleConfirm = async () => {
    setConfirmBusy(true);
    setActionMsg(null);
    try {
      await confirmStudentResult(activeAttempt.id);
      if (onRefreshResults) await onRefreshResults();
      setTab('confirmed');
      setSearchParams({});
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleAppealSubmit = async () => {
    if (appealScope === 'specific' && appealQids.length === 0) {
      setActionMsg({ ok: false, text: 'Select at least one question or switch to General Review.' });
      return;
    }
    if (appealReason.trim().length < 3) {
      setActionMsg({ ok: false, text: 'Please describe the correction issue (at least 3 characters).' });
      return;
    }
    setAppealBusy(true);
    setActionMsg(null);
    try {
      await appealStudentResult(
        activeAttempt.id,
        appealScope === 'specific' ? appealQids : [],
        appealReason.trim()
      );
      if (onRefreshResults) await onRefreshResults();
      setShowAppealBox(false);
      setActionMsg({ ok: true, text: 'Appeal sent to teacher. Result remains in Unconfirmed Results.' });
    } catch (err) {
      setActionMsg({ ok: false, text: (err as Error).message });
    } finally {
      setAppealBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
      {/* Detail Top Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className="inline-flex items-center gap-1.5 self-start px-3 py-1.5 mb-1 rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface-container hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-sm cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Results</span>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
              {activeAttempt.title}
            </h2>
            {isConfirmed && <StatusBadge label="Confirmed Result" tone="success" />}
            {isAppealed && <StatusBadge label="Appeal Sent to Teacher" tone="warning" />}
            {activeAttempt.appealStatus === 'Resolved' && !isConfirmed && (
              <StatusBadge label="Re-evaluation Complete" tone="accent" />
            )}
          </div>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Submitted on {activeAttempt.submittedAt}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          {!isPendingEval && !isConfirmed && (
            <>
              <button
                type="button"
                disabled={confirmBusy || isAppealed}
                onClick={() => void handleConfirm()}
                className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-light-success dark:bg-dark-success text-white hover:opacity-90 font-label text-label-md cursor-pointer disabled:opacity-50"
              >
                {confirmBusy ? <Spinner size="sm" /> : <CheckCircle2 className="w-4 h-4" aria-hidden="true" />}
                <span>Accept Marks &amp; Confirm</span>
              </button>
              <button
                type="button"
                disabled={isAppealed}
                onClick={() => setShowAppealBox((v) => !v)}
                className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded border border-light-warning dark:border-dark-warning text-light-on-warning-tint dark:text-dark-on-warning-tint bg-light-warning-tint dark:bg-dark-warning-tint hover:opacity-90 font-label text-label-md cursor-pointer disabled:opacity-50"
              >
                <Flag className="w-4 h-4" aria-hidden="true" />
                <span>{isAppealed ? 'Appeal Pending Teacher Review' : 'Appeal / Request Review'}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() =>
              navigate(`/student/bank?subject=${encodeURIComponent(activeAttempt.subject)}`)
            }
            className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-md cursor-pointer"
          >
            Practice Weak Topics
          </button>
        </div>
      </div>

      {actionMsg && (
        <div
          role={actionMsg.ok ? 'status' : 'alert'}
          className={`rounded-md p-gutter-sm border font-body text-body-sm ${
            actionMsg.ok
              ? 'bg-light-success-tint dark:bg-dark-success-tint border-light-success/30 text-light-on-success-tint dark:text-dark-on-success-tint'
              : 'bg-light-error-tint dark:bg-dark-error-tint border-light-error/30 text-light-error dark:text-dark-error'
          }`}
        >
          {actionMsg.ok ? '✓' : '⚠'} {actionMsg.text}
        </div>
      )}

      {/* Appeal Form (Specific Attempted Questions or Common) */}
      {showAppealBox && !isPendingEval && !isConfirmed && !isAppealed && (
        <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-warning/40 dark:border-dark-warning/40 rounded-md p-gutter-md flex flex-col gap-gutter-sm">
          <h3 className="font-headline text-headline-sm">Request Correction Review / Appeal</h3>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setAppealScope('specific')}
              className={`px-3 py-1.5 rounded font-label text-label-sm border cursor-pointer ${
                appealScope === 'specific'
                  ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-transparent'
                  : 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline'
              }`}
            >
              Specific Question(s)
            </button>
            <button
              type="button"
              onClick={() => setAppealScope('common')}
              className={`px-3 py-1.5 rounded font-label text-label-sm border cursor-pointer ${
                appealScope === 'common'
                  ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-transparent'
                  : 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline'
              }`}
            >
              General / Entire Script
            </button>
          </div>

          {appealScope === 'specific' && (
            <div className="flex flex-wrap gap-2">
              {attemptedQuestions.map((q) => {
                const picked = appealQids.includes(q.id);
                return (
                  <label
                    key={q.id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-label-sm cursor-pointer ${
                      picked
                        ? 'border-light-primary dark:border-dark-primary bg-light-accent-tint/40 dark:bg-dark-accent-tint/30'
                        : 'border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={picked}
                      onChange={() => toggleAppealQuestion(q.id)}
                    />
                    <span className="font-mono">{q.label}</span>
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      ({q.marksAwarded}/{q.maxMarks})
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          <textarea
            rows={3}
            value={appealReason}
            onChange={(e) => setAppealReason(e.target.value)}
            placeholder="Explain why you are requesting re-evaluation..."
            className="w-full p-2.5 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface font-body text-body-sm"
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={appealBusy}
              onClick={() => void handleAppealSubmit()}
              className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer disabled:opacity-50"
            >
              {appealBusy ? <Spinner size="sm" /> : 'Submit Appeal to Teacher'}
            </button>
            <button
              type="button"
              onClick={() => setShowAppealBox(false)}
              className="px-gutter-md py-gutter-xs rounded border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </section>
      )}

      {/* Score Summary Banner */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-xs sm:gap-gutter-md">
        <article className="col-span-2 lg:col-span-1 bg-light-success-tint dark:bg-dark-success-tint border border-light-success/30 dark:border-dark-success/30 rounded-md p-gutter-md lg:p-gutter-lg flex flex-row lg:flex-col items-center lg:items-start justify-between gap-1">
          <span className="font-label text-label-md text-light-on-success-tint dark:text-dark-on-success-tint">
            Total Marks
          </span>
          <span className="font-mono text-headline-md lg:text-headline-lg text-light-on-success-tint dark:text-dark-on-success-tint tabular-nums">
            {isPendingEval
              ? 'Pending Evaluation'
              : `${activeAttempt.totalScore} / ${activeAttempt.maxScore} · ${scorePercent}%`}
          </span>
        </article>

        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-sm sm:p-gutter-md lg:p-gutter-lg flex flex-col gap-1">
          <span className="font-label text-label-sm sm:text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Objective Marks (MCQ)
          </span>
          <span className="font-mono text-mono-lg lg:text-headline-lg tabular-nums">
            {isPendingEval ? 'Pending' : `${activeAttempt.objectiveScore} / ${activeAttempt.objectiveMax}`}
          </span>
        </article>

        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-sm sm:p-gutter-md lg:p-gutter-lg flex flex-col gap-1">
          <span className="font-label text-label-sm sm:text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Subjective Marks (Written)
          </span>
          <span className="font-mono text-mono-lg lg:text-headline-lg tabular-nums">
            {isPendingEval ? 'Pending' : `${activeAttempt.subjectiveScore} / ${activeAttempt.subjectiveMax}`}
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

      {isPendingEval && (
        <div
          role="status"
          className="bg-light-warning-tint dark:bg-dark-warning-tint border border-light-warning/30 dark:border-dark-warning/30 rounded-md p-gutter-md font-body text-body-md text-light-on-warning-tint dark:text-dark-on-warning-tint"
        >
          Your examination script has been submitted and is awaiting teacher evaluation. Marks and official solutions will appear here once evaluated.
        </div>
      )}

      {activeAttempt.teacherRemarks && !isPendingEval && (
        <div className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block mb-1">
            Teacher Remarks
          </span>
          <p className="font-body text-body-md">{activeAttempt.teacherRemarks}</p>
        </div>
      )}

      {/* Topic & Chapter Breakdown (shown after teacher evaluation) */}
      {!isPendingEval && activeAttempt.chapterBreakdown.length > 0 && (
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
      )}

      {/* Breakdown of Attempted Questions Only */}
      <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md overflow-hidden">
        <div className="px-gutter-md lg:px-gutter-lg py-gutter-md border-b border-light-outline dark:border-dark-outline flex items-center justify-between gap-2">
          <h3 className="font-headline text-headline-sm">
            Attempted Questions Breakdown ({attemptedQuestions.length} of {activeAttempt.questionReviews.length})
          </h3>
        </div>

        {attemptedQuestions.length === 0 ? (
          <div className="p-gutter-md font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            No questions were attempted in this submission.
          </div>
        ) : (
          <>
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
                  {attemptedQuestions.map((q) => {
                    const isExpanded = Boolean(expandedSolutions[q.id]);
                    return (
                      <React.Fragment key={q.id}>
                        <tr>
                          <td className="py-gutter-sm px-gutter-lg font-mono text-mono-sm tabular-nums">
                            {q.label}
                          </td>
                          <td className="py-gutter-sm px-gutter-md">
                            <span>{q.topic}</span>
                            {q.teacherRemark && (
                              <span className="block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                Note: {q.teacherRemark}
                              </span>
                            )}
                          </td>
                          <td className="py-gutter-sm px-gutter-md font-mono text-mono-sm tabular-nums">
                            {isPendingEval ? `— / ${q.maxMarks}` : `${q.marksAwarded} / ${q.maxMarks}`}
                          </td>
                          <td className="py-gutter-sm px-gutter-md">
                            <StatusBadge label={isPendingEval ? 'Pending' : q.status} />
                          </td>
                          <td className="py-gutter-sm px-gutter-lg text-right">
                            <button
                              type="button"
                              onClick={() => toggleSolution(q.id)}
                              aria-expanded={isExpanded}
                              className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
                            >
                              {isExpanded ? 'Hide Solution' : 'View Detailed Solutions'}
                            </button>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-light-surface dark:bg-dark-surface">
                            <td colSpan={5} className="px-gutter-lg py-gutter-md">
                              <div className="flex flex-col gap-1">
                                {q.stem && (
                                  <p className="font-body text-body-sm font-medium mb-1">
                                    {formatMathText(q.stem)}
                                  </p>
                                )}
                                <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                  Official Marking Solution ({q.label}):
                                </span>
                                <p className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                                  {q.solution ? formatMathText(q.solution) : 'No explanation provided.'}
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
              {attemptedQuestions.map((q) => {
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
                        label={
                          isPendingEval
                            ? `Pending · ${q.maxMarks}M`
                            : `${q.marksAwarded} / ${q.maxMarks} · ${q.status}`
                        }
                        tone={
                          isPendingEval
                            ? 'warning'
                            : q.status === 'Correct'
                            ? 'success'
                            : q.status === 'Partial'
                            ? 'warning'
                            : 'error'
                        }
                      />
                    </div>
                    {q.teacherRemark && (
                      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Note: {q.teacherRemark}
                      </p>
                    )}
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
                        <p>{q.solution ? formatMathText(q.solution) : 'No explanation provided.'}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
