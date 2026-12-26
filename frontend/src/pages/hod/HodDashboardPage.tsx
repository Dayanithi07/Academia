import React from 'react';
import { useNavigate } from 'react-router-dom';
import { GitCompare } from 'lucide-react';
import { useApi } from '../../lib/useApi';
import type {
  BoardType,
  DuplicatePair,
  HodSubmission,
  HodSubmissionStatus,
} from '../../types/academia';
import { StatusBadge } from '../../components/common/StatusBadge';
import { SkeletonCard, SkeletonList, SkeletonTable } from '../../components/common/Loader';

interface HodDashboardPageProps {
  submissions: HodSubmission[];
  pendingSubmissionsCount: number;
  pendingDuplicatesCount: number;
  syllabusReadinessPercent: number;
}

export const HodDashboardPage: React.FC<HodDashboardPageProps> = ({
  submissions: propSubmissions,
  pendingSubmissionsCount: propPendingSubmissionsCount,
  pendingDuplicatesCount: propPendingDuplicatesCount,
  syllabusReadinessPercent,
}) => {
  const navigate = useNavigate();

  const { data: liveSubmissions, isLoading: isLoadingSubmissions } = useApi<
    {
      id: string;
      school_id: string;
      title: string;
      board: BoardType;
      class_level: number;
      subject: string;
      chapter: string;
      topic: string | null;
      resource_type: string;
      year: string;
      r2_key: string;
      status: HodSubmissionStatus;
      hod_feedback: string | null;
      created_at: string;
      question_count?: number;
    }[]
  >('/hod/submissions');

  const { data: liveDuplicates, isLoading: isLoadingDuplicates } = useApi<DuplicatePair[]>('/hod/duplicates');

  const { data: livePapers } = useApi<{ id: string; status: string; question_count?: number }[]>('/teacher/papers');

  const { data: liveQuestionEdits } = useApi<{ id: string; paper_id: string }[]>('/hod/question-edits');

  const isInitialLoading =
    (isLoadingSubmissions || isLoadingDuplicates) && propSubmissions.length === 0;

  const submissions: HodSubmission[] = liveSubmissions
    ? liveSubmissions.map((p) => ({
        id: p.id,
        title: p.title,
        reviewTitle: p.title,
        uploadedBy: p.year ? `${p.resource_type} (${p.year})` : p.resource_type,
        schoolName: '',
        board: p.board,
        classLevel: (p.class_level === 10 ? 10 : 12) as 10 | 12,
        subject: p.subject,
        submittedDate: p.created_at,
        questionCount: p.question_count ?? 0,
        aiConfidence: 0,
        duplicateCount: 0,
        status: p.status,
        pdfFilename: p.r2_key,
        totalPages: 0,
        rejectionFeedback: p.hod_feedback ?? undefined,
        pages: [],
        questions: [],
      }))
    : propSubmissions;

  const pendingSubmissionsCount = liveSubmissions
    ? submissions.filter(
        (s) => s.status === 'Submitted' || s.status === 'Resubmitted'
      ).length + (liveQuestionEdits?.length ?? 0)
    : propPendingSubmissionsCount;

  const pendingDuplicatesCount = liveDuplicates
    ? liveDuplicates.filter((d) => !d.status || d.status === 'Pending').length
    : propPendingDuplicatesCount;

  const computedReadiness =
    livePapers && livePapers.length > 0
      ? Math.round(
          (livePapers.filter((p) => p.status === 'Approved').length / livePapers.length) * 100
        )
      : syllabusReadinessPercent;

  const recentPending = submissions.filter(
    (s) => s.status === 'Submitted' || s.status === 'Resubmitted'
  );
  const displayedRecent = (
    recentPending.length > 0 ? recentPending : submissions
  ).slice(0, 3);

  return (
    <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
      {/* Top KPI Cards */}
      {isInitialLoading ? (
        <section
          aria-label="Loading Department Key Metrics"
          className="grid grid-cols-1 lg:grid-cols-3 items-stretch gap-gutter-sm lg:gap-gutter-md"
        >
          <SkeletonCard hasBadge lines={2} />
          <SkeletonCard hasBadge lines={2} />
          <SkeletonCard hasBadge hasProgress lines={2} />
        </section>
      ) : (
      <section
        aria-label="Department Key Metrics"
        className="grid grid-cols-1 lg:grid-cols-3 items-stretch gap-gutter-sm lg:gap-gutter-md"
      >
        {/* KPI 1 */}
        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex lg:flex-col items-center lg:items-stretch justify-between gap-gutter-sm">
          <div className="hidden lg:flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Pending Paper Submissions
            </span>
            <StatusBadge
              label="Awaiting Review"
              tone={pendingSubmissionsCount > 0 ? 'warning' : 'neutral'}
            />
          </div>
          <div className="lg:hidden flex flex-col">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Pending Paper Submissions
            </span>
            <p className="font-mono text-headline-md tabular-nums">
              {pendingSubmissionsCount} Awaiting
            </p>
          </div>
          <div className="lg:hidden">
            <StatusBadge
              label="Review"
              tone={pendingSubmissionsCount > 0 ? 'warning' : 'neutral'}
            />
          </div>
          <p className="hidden lg:block font-mono text-headline-lg tabular-nums">
            {pendingSubmissionsCount} Awaiting Review
          </p>
        </article>

        {/* KPI 2 */}
        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex lg:flex-col items-center lg:items-stretch justify-between gap-gutter-sm">
          <div className="hidden lg:flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Flagged Semantic Duplicates
            </span>
            <GitCompare
              className="w-[18px] h-[18px] text-light-accent dark:text-dark-accent shrink-0"
              aria-hidden="true"
            />
          </div>
          <div className="lg:hidden flex flex-col">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Flagged Semantic Duplicates
            </span>
            <p className="font-mono text-headline-md tabular-nums">
              {pendingDuplicatesCount} Pairs
            </p>
          </div>
          <div className="lg:hidden">
            <StatusBadge label="AI Similarity" />
          </div>
          <p className="hidden lg:block font-mono text-headline-lg tabular-nums">
            {pendingDuplicatesCount} Pairs to Review
          </p>
        </article>

        {/* KPI 3 */}
        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-xs lg:gap-gutter-sm">
          <div className="hidden lg:flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
              School Syllabus Readiness
            </span>
            <StatusBadge label="Class 10 & 12" />
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between lg:block">
              <span className="lg:hidden font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Syllabus Readiness
              </span>
              <p className="font-mono text-mono-md lg:text-headline-lg tabular-nums">
                {computedReadiness}% Approved
              </p>
            </div>
            <div className="w-full h-1.5 rounded-full bg-light-outline dark:bg-dark-outline overflow-hidden">
              <div
                className="h-full bg-light-accent dark:bg-dark-accent rounded-full transition-all duration-surface-enter"
                style={{ width: `${Math.min(100, Math.max(0, computedReadiness))}%` }}
              />
            </div>
            {livePapers && (
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {livePapers.filter((p) => p.status === 'Approved').length} of {livePapers.length} papers approved
              </span>
            )}
          </div>
        </article>
      </section>
      )}

      {/* Primary Operation Cards (Desktop) */}
      <section
        aria-label="HOD Operations"
        className="hidden lg:grid grid-cols-3 items-stretch gap-gutter-md"
      >
        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-sm">Approved Submissions</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Browse approved question papers and review any edited questions awaiting re-approval.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/hod/submissions')}
            className="w-full px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 transition-opacity cursor-pointer"
          >
            Approved Submissions
          </button>
        </article>

        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-sm">AI Duplicate Resolution</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Compare similar questions flagged by AI. Questions are never
              auto-deleted.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/hod/duplicates')}
            className="w-full px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 transition-opacity cursor-pointer"
          >
            Duplicate Review
          </button>
        </article>

        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-sm">Subject &amp; Topic Analytics</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Track chapter accuracy, weak topics, and board readiness across Classes
              10 &amp; 12.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/hod/reports')}
            className="w-full px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 transition-opacity cursor-pointer"
          >
            Academic Reports
          </button>
        </article>
      </section>

      {/* Mobile Operations Stack */}
      <section aria-label="HOD Quick Actions" className="lg:hidden flex flex-col gap-gutter-sm">
        <button
          type="button"
          onClick={() => navigate('/hod/submissions')}
          className="w-full px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg cursor-pointer"
        >
          Pending Paper Submissions
        </button>
        <button
          type="button"
          onClick={() => navigate('/hod/duplicates')}
          className="w-full px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-lg cursor-pointer"
        >
          Duplicate Review
        </button>
        <button
          type="button"
          onClick={() => navigate('/hod/reports')}
          className="w-full px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-lg cursor-pointer"
        >
          Academic Reports
        </button>
      </section>

      {/* Recent Submissions */}
      <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md">
        <header className="flex items-center justify-between border-b border-light-outline dark:border-dark-outline pb-gutter-xs lg:pb-gutter-sm">
          <h2 className="font-headline text-headline-sm">Recent Submissions</h2>
          <span className="hidden sm:inline font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {pendingSubmissionsCount} papers awaiting HOD review
          </span>
        </header>

        {/* Desktop Table */}
        {isInitialLoading ? (
          <>
            <div className="hidden md:block">
              <SkeletonTable rows={3} columns={6} />
            </div>
            <div className="md:hidden">
              <SkeletonList items={2} variant="row" />
            </div>
          </>
        ) : (
        <>
        <div className="hidden md:block w-full overflow-x-auto bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline dark:border-dark-outline">
                <th
                  scope="col"
                  className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                >
                  Paper Title
                </th>
                <th
                  scope="col"
                  className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                >
                  Teacher
                </th>
                <th
                  scope="col"
                  className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                >
                  Class / Subject
                </th>
                <th
                  scope="col"
                  className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                >
                  Extracted Qs
                </th>
                <th
                  scope="col"
                  className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                >
                  Status
                </th>
                <th
                  scope="col"
                  className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                >
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline dark:divide-dark-outline">
              {displayedRecent.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-gutter-md py-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    No pending paper submissions awaiting review.
                  </td>
                </tr>
              ) : (
                displayedRecent.map((sub) => (
                  <tr
                    key={sub.id}
                    className="hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors duration-state-change"
                  >
                    <td className="px-gutter-md py-gutter-sm font-body text-body-sm">
                      {sub.title}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-sm">
                      {sub.uploadedBy}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-body text-body-sm whitespace-nowrap">
                      Class {sub.classLevel} · {sub.subject}
                    </td>
                    <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {sub.questionCount} Qs
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      <StatusBadge label={sub.status} />
                    </td>
                    <td className="px-gutter-md py-gutter-sm">
                      <button
                        type="button"
                        onClick={() => navigate(`/hod/papers/${sub.id}/review`)}
                        className="px-gutter-sm py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 cursor-pointer"
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile List */}
        <div className="md:hidden flex flex-col divide-y divide-light-outline dark:divide-dark-outline">
          {displayedRecent.length === 0 ? (
            <p className="py-gutter-sm font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              No pending paper submissions awaiting review.
            </p>
          ) : (
            displayedRecent.slice(0, 2).map((sub) => (
              <article
                key={sub.id}
                className="flex items-center justify-between gap-gutter-sm py-gutter-xs"
              >
                <div className="flex flex-col min-w-0">
                  <span className="font-title text-title-md truncate">
                    {sub.title.replace(' Set A', '').replace(' 2025', '')}
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {sub.uploadedBy} · {sub.questionCount} Qs · {sub.status}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/hod/papers/${sub.id}/review`)}
                  className="px-gutter-sm py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md shrink-0 cursor-pointer"
                >
                  Open
                </button>
              </article>
            ))
          )}
        </div>
        </>
        )}
      </section>
    </div>
  );
};
