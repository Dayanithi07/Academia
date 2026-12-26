import React, { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import type { TeacherExamRecord, TeacherPaperRecord } from '../../types/academia';
import { StatusBadge } from '../../components/common/StatusBadge';

interface TeacherDashboardPageProps {
  papers: TeacherPaperRecord[];
  exams: TeacherExamRecord[];
  uploadedPapersCount: number;
  rejectedPapersCount: number;
  publishedExamsCount: number;
  pendingScriptsCount: number;
}

export const TeacherDashboardPage: React.FC<TeacherDashboardPageProps> = ({
  papers,
  exams,
  uploadedPapersCount,
  rejectedPapersCount,
  publishedExamsCount,
  pendingScriptsCount,
}) => {
  const navigate = useNavigate();
  const submissionsRef = useRef<HTMLElement>(null);

  const firstPendingExam =
    exams.find((ex) => ex.status !== 'Results Published') ?? exams[0];

  const getPaperSubtext = (paper: TeacherPaperRecord) => {
    if (paper.status === 'Rejected' && paper.hodFeedback) {
      return `HOD Feedback: "${paper.hodFeedback}"`;
    }
    if (paper.status === 'Approved') {
      return `${paper.questionCount} questions extracted · Published to Approved Bank`;
    }
    if (paper.status === 'Submitted') {
      return 'Awaiting HOD approval';
    }
    return 'Saved locally · Not submitted';
  };

  return (
    <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
      {/* Top KPI Cards (4 cards) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-md items-stretch">
        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-1">
          <span className="font-label text-label-md lg:text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Uploaded Papers
          </span>
          <span className="font-mono text-headline-md lg:text-headline-lg tabular-nums">
            {uploadedPapersCount}
          </span>
        </article>

        <article
          className={`rounded-md p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-1 border ${
            rejectedPapersCount > 0
              ? 'bg-light-error-tint dark:bg-dark-error-tint border-light-error/30 dark:border-dark-error/30'
              : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline dark:border-dark-outline'
          }`}
        >
          <span
            className={`font-label text-label-md lg:text-label-lg ${
              rejectedPapersCount > 0
                ? 'text-light-on-error-tint dark:text-dark-on-error-tint'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
            }`}
          >
            <span className="lg:hidden">Rejected</span>
            <span className="hidden lg:inline">Rejected / Needs Correction</span>
          </span>
          <span
            className={`font-mono text-headline-md lg:text-headline-lg tabular-nums ${
              rejectedPapersCount > 0 ? 'text-light-on-error-tint dark:text-dark-on-error-tint' : ''
            }`}
          >
            {rejectedPapersCount}
          </span>
        </article>

        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-1">
          <span className="font-label text-label-md lg:text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Published Exams
          </span>
          <span className="font-mono text-headline-md lg:text-headline-lg tabular-nums">
            {publishedExamsCount}
          </span>
        </article>

        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-1">
          <span className="font-label text-label-md lg:text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span className="lg:hidden">Pending Scripts</span>
            <span className="hidden lg:inline">Scripts Pending Evaluation</span>
          </span>
          <span className="font-mono text-headline-md lg:text-headline-lg tabular-nums">
            {pendingScriptsCount}
          </span>
        </article>
      </section>

      {/* Desktop Action Toolbar */}
      <section className="hidden lg:flex flex-wrap items-center gap-gutter-sm">
        <button
          type="button"
          onClick={() => navigate('/teacher/upload')}
          className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 transition-opacity cursor-pointer"
        >
          Upload Paper / Resource
        </button>
        <button
          type="button"
          onClick={() =>
            submissionsRef.current?.scrollIntoView({ behavior: 'smooth' })
          }
          className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-lg transition-colors cursor-pointer"
        >
          My Submissions
        </button>
        <button
          type="button"
          onClick={() => navigate('/teacher/bank')}
          className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-lg transition-colors cursor-pointer"
        >
          Browse Question Bank
        </button>
        <button
          type="button"
          onClick={() => navigate('/teacher/exams/new')}
          className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-lg transition-colors cursor-pointer"
        >
          Create Examination
        </button>
        <button
          type="button"
          onClick={() =>
            navigate(
              firstPendingExam ? `/teacher/exams/${firstPendingExam.id}/evaluate` : '/teacher/evaluate'
            )
          }
          className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-lg transition-colors cursor-pointer"
        >
          Evaluate Scripts
        </button>
      </section>

      {/* Mobile Action Grid */}
      <div className="grid lg:hidden grid-cols-2 gap-gutter-xs">
        <button
          type="button"
          onClick={() => navigate('/teacher/upload')}
          className="col-span-2 py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg cursor-pointer"
        >
          Upload Paper / Resource
        </button>
        <button
          type="button"
          onClick={() => navigate('/teacher/bank')}
          className="py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer"
        >
          Question Bank
        </button>
        <button
          type="button"
          onClick={() => navigate('/teacher/exams/new')}
          className="py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer"
        >
          Create Exam
        </button>
      </div>

      {/* Main Grid (2 columns on desktop, stacked on mobile) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md lg:gap-gutter-lg items-stretch">
        <article
          ref={submissionsRef}
          className="lg:col-span-7 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md"
        >
          <h2 className="font-headline text-headline-sm border-b border-light-outline dark:border-dark-outline pb-gutter-xs">
            My Paper Submissions
          </h2>

          <div className="flex flex-col divide-y divide-light-outline dark:divide-dark-outline">
            {papers.length === 0 ? (
              <div className="py-gutter-md flex flex-col items-start gap-gutter-xs">
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No papers uploaded yet. Upload a PDF question paper to extract and review questions.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/teacher/upload')}
                  className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
                >
                  Upload Paper
                </button>
              </div>
            ) : (
              papers.map((paper) => (
              <div
                key={paper.id}
                className="py-gutter-sm flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
              >
                <div className="flex flex-col min-w-0">
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/teacher/papers/${paper.id}/extract`)
                    }
                    className="text-left font-title text-title-md text-light-on-surface dark:text-dark-on-surface hover:text-light-accent dark:hover:text-dark-accent transition-colors cursor-pointer truncate"
                  >
                    {paper.title}
                  </button>
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {getPaperSubtext(paper)}
                  </span>
                </div>

                <div className="flex items-center gap-gutter-sm shrink-0">
                  <StatusBadge label={paper.status} />
                  {paper.status === 'Rejected' && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/teacher/papers/${paper.id}/extract`)
                      }
                      className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
                    >
                      Fix &amp; Resubmit
                    </button>
                  )}
                  {paper.status === 'Draft' && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/teacher/papers/${paper.id}/extract`)
                      }
                      className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
                    >
                      Review OCR
                    </button>
                  )}
                  {paper.status === 'Approved' && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/teacher/papers/${paper.id}/extract`)
                      }
                      className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
                    >
                      Edit / Versions
                    </button>
                  )}
                </div>
              </div>
              ))
            )}
          </div>
        </article>

        <article className="lg:col-span-5 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md">
          <h2 className="font-headline text-headline-sm border-b border-light-outline dark:border-dark-outline pb-gutter-xs">
            My Examinations &amp; Evaluation Queue
          </h2>

          <div className="flex flex-col gap-gutter-md">
            {exams.length === 0 ? (
              <div className="py-gutter-sm flex flex-col items-start gap-gutter-xs">
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No examinations created yet. Assemble an exam from the approved question bank.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/teacher/exams/new')}
                  className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
                >
                  Create Examination
                </button>
              </div>
            ) : (
              exams.map((exam) => {
              const progressPct =
                exam.totalScripts > 0
                  ? Math.round((exam.evaluatedCount / exam.totalScripts) * 100)
                  : 0;
              const isPublishedResults = exam.status === 'Results Published';

              return (
                <div
                  key={exam.id}
                  className="p-gutter-md rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline flex flex-col gap-gutter-xs"
                >
                  <div className="flex justify-between items-center gap-gutter-sm">
                    <span className="font-title text-title-md">{exam.title}</span>
                    <span className="font-mono text-mono-sm tabular-nums shrink-0">
                      {exam.evaluatedCount}/{exam.totalScripts} evaluated
                    </span>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-light-outline dark:bg-dark-outline overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isPublishedResults
                          ? 'bg-light-success dark:bg-dark-success'
                          : 'bg-light-accent dark:bg-dark-accent'
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>

                  {isPublishedResults ? (
                    <span className="font-label text-label-md text-light-success dark:text-dark-success mt-1">
                      Results Published
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/teacher/exams/${exam.id}/evaluate`)
                      }
                      className="w-full lg:w-auto lg:self-end mt-1 px-gutter-sm py-1.5 lg:py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 cursor-pointer"
                    >
                      <span className="lg:hidden">Evaluate Submissions</span>
                      <span className="hidden lg:inline">Evaluate Scripts</span>
                    </button>
                  )}
                </div>
              );
              })
            )}
          </div>
        </article>
      </section>
    </div>
  );
};
