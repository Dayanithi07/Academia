import { enterFullscreen } from '../../lib/useExamIntegrity';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SkeletonList } from '../../components/common/Loader';
import { Modal } from '../../components/common/Modal';
import { StatusBadge } from '../../components/common/StatusBadge';
import type { StudentAssignedExam } from '../../types/academia';

interface StudentExamsPageProps {
  exams: StudentAssignedExam[];
  loading?: boolean;
}

export const StudentExamsPage: React.FC<StudentExamsPageProps> = ({ exams, loading = false }) => {
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<'active' | 'completed'>('active');
  const [selectedExamId, setSelectedExamId] = useState<string | null>(
    exams.find((e) => e.status === 'Live Now')?.id ?? null
  );
  const [instructionsExam, setInstructionsExam] =
    useState<StudentAssignedExam | null>(null);

  const activeExams = exams.filter(
    (e) => e.status === 'Live Now' || e.status === 'Upcoming'
  );
  const completedExams = exams.filter((e) => e.status === 'Submitted');
  const resolvedSelectedId =
    selectedExamId && exams.some((e) => e.id === selectedExamId)
      ? selectedExamId
      : activeExams[0]?.id ?? null;

  return (
    <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm lg:gap-gutter-md">
        <div className="flex flex-col gap-1">
          <h2 className="hidden lg:block font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Assigned Examinations
          </h2>
          <p className="hidden lg:block font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            View scheduled board mocks, inspect examination rules, and launch live assessments.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div
        className="grid grid-cols-2 sm:flex sm:items-center gap-gutter-xs sm:gap-gutter-sm lg:border-b lg:border-light-outline lg:dark:border-dark-outline lg:pb-gutter-sm"
        role="tablist"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'active'}
          onClick={() => setActiveTab('active')}
          className={`px-gutter-sm sm:px-gutter-md py-gutter-xs rounded font-label text-label-md lg:text-label-lg transition-colors cursor-pointer ${
            activeTab === 'active'
              ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
              : 'bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover'
          }`}
        >
          Active &amp; Upcoming ({activeExams.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'completed'}
          onClick={() => setActiveTab('completed')}
          className={`px-gutter-sm sm:px-gutter-md py-gutter-xs rounded font-label text-label-md lg:text-label-lg transition-colors cursor-pointer ${
            activeTab === 'completed'
              ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
              : 'bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover'
          }`}
        >
          <span className="sm:hidden">Completed ({completedExams.length})</span>
          <span className="hidden sm:inline">
            Completed / Attempt History ({completedExams.length})
          </span>
        </button>
      </div>

      {/* Active & Upcoming Panel */}
      {loading ? (
        <SkeletonList items={3} variant="row" />
      ) : activeTab === 'active' && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md lg:gap-gutter-lg items-stretch">
          {activeExams.map((exam) => {
            const isSelected = resolvedSelectedId === exam.id;
            const isLive = exam.status === 'Live Now';

            return (
              <article
                key={exam.id}
                className={`bg-light-surface-container dark:bg-dark-surface-container rounded-md p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-sm lg:gap-gutter-md border transition-colors ${
                  isSelected
                    ? 'border-light-accent dark:border-dark-accent ring-1 ring-light-accent/30'
                    : 'border-light-outline dark:border-dark-outline'
                }`}
              >
                <div className="flex flex-col gap-gutter-xs lg:gap-gutter-sm">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <StatusBadge
                      label={exam.status}
                      tone={isLive ? 'success' : 'accent'}
                    />
                    <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {exam.dueLabel}
                    </span>
                  </div>

                  <h3 className="font-headline text-headline-sm lg:text-headline-md text-light-on-surface dark:text-dark-on-surface">
                    {exam.title}
                  </h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Subject: {exam.subject} · Class {exam.classLevel} · {exam.board} Board Pattern
                  </p>

                  <div className="hidden sm:grid grid-cols-3 gap-gutter-sm pt-gutter-xs">
                    <div className="p-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline">
                      <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                        Total Marks
                      </span>
                      <span className="font-mono text-mono-md tabular-nums">
                        {exam.totalMarks}
                      </span>
                    </div>
                    <div className="p-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline">
                      <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                        Duration
                      </span>
                      <span className="font-mono text-mono-md tabular-nums">
                        {exam.durationMinutes} mins
                      </span>
                    </div>
                    <div className="p-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline">
                      <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                        Questions
                      </span>
                      <span className="font-mono text-mono-md tabular-nums">
                        {exam.questionCount}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-gutter-xs sm:gap-gutter-sm pt-gutter-xs lg:pt-gutter-sm sm:border-t sm:border-light-outline sm:dark:border-dark-outline">
                  {isLive ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedExamId(exam.id)}
                        className={`px-gutter-sm py-2 sm:py-gutter-xs rounded border font-label text-label-md cursor-pointer ${
                          isSelected
                            ? 'bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint border-light-accent dark:border-dark-accent'
                            : 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover'
                        }`}
                      >
                        <span className="sm:hidden">
                          {isSelected ? 'Selected' : 'Select Exam'}
                        </span>
                        <span className="hidden sm:inline">
                          {isSelected ? 'Selected Exam' : 'Select Examination'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setInstructionsExam(exam)}
                        className="px-gutter-sm py-2 sm:py-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md cursor-pointer"
                      >
                        View Instructions
                      </button>
                      <button
                        type="button"
                        disabled={exam.status === 'Submitted' || Boolean(exam.attemptId)}
                        onClick={() => navigate(`/student/exams/${exam.id}/live`)}
                        className="col-span-2 sm:ml-auto px-gutter-md py-2.5 sm:py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {exam.status === 'Submitted' || exam.attemptId ? 'Submitted' : 'Start Examination'}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedExamId(exam.id)}
                        className="hidden sm:inline-flex px-gutter-sm py-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md cursor-pointer"
                      >
                        Select Examination
                      </button>
                      <button
                        type="button"
                        onClick={() => setInstructionsExam(exam)}
                        className="hidden sm:inline-flex px-gutter-sm py-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md cursor-pointer"
                      >
                        View Instructions
                      </button>
                      <button
                        type="button"
                        disabled
                        className="col-span-2 sm:ml-auto px-gutter-md py-2 sm:py-gutter-sm rounded bg-light-surface-container-hover dark:bg-dark-surface-container-hover text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline dark:border-dark-outline font-label text-label-md lg:text-label-lg cursor-not-allowed"
                      >
                        {exam.startsInLabel ?? 'Scheduled'}
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Completed / Attempt History Panel */}
      {!loading && activeTab === 'completed' && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md lg:gap-gutter-lg items-stretch">
          {completedExams.map((exam) => (
            <article
              key={exam.id}
              className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-sm lg:gap-gutter-md"
            >
              <div className="flex flex-col gap-gutter-xs lg:gap-gutter-sm">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <StatusBadge label="Submitted" tone="neutral" />
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                    Score: {exam.scoreSummary ?? 'Evaluated'}
                  </span>
                </div>
                <h3 className="font-headline text-headline-sm lg:text-headline-md text-light-on-surface dark:text-dark-on-surface">
                  {exam.title}
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Subject: {exam.subject} · Class {exam.classLevel} · {exam.dueLabel}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">
                <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  Time Taken: {exam.timeTakenMinutes ?? 60} mins
                </span>
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      exam.attemptId
                        ? `/student/results?attemptId=${exam.attemptId}`
                        : '/student/results'
                    )
                  }
                  className="w-full sm:w-auto px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-md lg:text-label-lg cursor-pointer"
                >
                  View Attempt History
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

      {/* Examination Instructions Modal */}
      <Modal
        isOpen={instructionsExam !== null}
        title="Examination Instructions"
        subtitle={instructionsExam?.title}
        onClose={() => setInstructionsExam(null)}
      >
        <div className="flex flex-col gap-gutter-md">
          <ul className="flex flex-col gap-gutter-xs font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant list-disc pl-5">
            <li>
              Total duration is{' '}
              <strong className="text-light-on-surface dark:text-dark-on-surface">
                {instructionsExam?.durationMinutes ?? 180} minutes
              </strong>{' '}
              synchronized with the server clock.
            </li>
            <li>
              Responses autosave every 5 seconds. You may mark questions for review and revisit them anytime before submission.
            </li>
            <li>
              <strong className="text-light-on-surface dark:text-dark-on-surface">
                Auto-Submit Policy:
              </strong>{' '}
              The examination will automatically submit when the server countdown reaches{' '}
              <span className="font-mono text-mono-sm">00:00:00</span>.
            </li>
            <li>
              Do not refresh or exit full-screen mode during an active session.
            </li>
          </ul>

          <div className="flex justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">
            <button
              type="button"
              onClick={() => setInstructionsExam(null)}
              className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-lg cursor-pointer"
            >
              Close
            </button>
            {instructionsExam?.status === 'Live Now' && !instructionsExam?.attemptId && (
              <button
                type="button"
                onClick={() => {
                  const targetId = instructionsExam.id;
                  setInstructionsExam(null);
                  // Must run inside this click: browsers refuse fullscreen without a user gesture.
                  void enterFullscreen();
                  navigate(`/student/exams/${targetId}/live`);
                }}
                className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg cursor-pointer"
              >
                Start Examination
              </button>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
};
