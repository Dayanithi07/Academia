import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Library, Sparkles } from 'lucide-react';
import { SkeletonCard, SkeletonList } from '../../components/common/Loader';
import { StatusBadge } from '../../components/common/StatusBadge';
import type {
  StudentAiRecommendation,
  StudentAssignedExam,
  StudentAttemptRecord,
  StudentWeakTopic,
} from '../../types/academia';

interface StudentDashboardPageProps {
  exams: StudentAssignedExam[];
  attempts: StudentAttemptRecord[];
  recommendations: StudentAiRecommendation[];
  weakTopics: StudentWeakTopic[];
  overallAccuracy: number;
  totalAttempts: number;
  loading?: boolean;
}

export const StudentDashboardPage: React.FC<StudentDashboardPageProps> = ({
  exams,
  attempts,
  recommendations,
  weakTopics,
  overallAccuracy,
  totalAttempts,
  loading = false,
}) => {
  const navigate = useNavigate();

  if (loading) {
    return (
      <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
        <SkeletonCard lines={2} />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm lg:gap-gutter-md">
          <SkeletonCard hasBadge lines={2} />
          <SkeletonCard hasProgress lines={2} />
          <SkeletonCard lines={2} />
        </div>
        <SkeletonList items={3} variant="row" />
      </div>
    );
  }

  const liveOrNextExam =
    exams.find((e) => e.status === 'Live Now') ??
    exams.find((e) => e.status === 'Upcoming') ??
    exams[0];

  const topWeakTopic = weakTopics[1] ?? weakTopics[0];
  const topRecommendation = recommendations[0];

  const goPracticeRecommendation = (rec?: StudentAiRecommendation) => {
    if (!rec) {
      navigate('/student/bank');
      return;
    }
    const params = new URLSearchParams({
      subject: rec.subject,
      chapter: rec.chapter,
    });
    navigate(`/student/bank?${params.toString()}`);
  };

  return (
    <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
      {/* Welcome Banner */}
      <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md lg:gap-gutter-lg">
        <div className="flex flex-col gap-1">
          <h2 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Welcome back, Ananya!
          </h2>
          <p className="font-body text-body-sm lg:text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Your Physics board mock exam is live until 6:00 PM today. AI practice sets are updated from your last attempt.
          </p>
        </div>

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-gutter-xs sm:gap-gutter-sm shrink-0">
          <button
            type="button"
            onClick={() => navigate('/student/exams')}
            className="px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md lg:text-label-lg whitespace-nowrap cursor-pointer"
          >
            Assigned Examinations
          </button>
          <button
            type="button"
            onClick={() => goPracticeRecommendation(topRecommendation)}
            className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-lg inline-flex items-center justify-center gap-gutter-xs whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Start Recommended Practice</span>
          </button>
        </div>
      </section>

      {/* Top 3 Summary Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm lg:gap-gutter-md items-stretch">
        {/* Card 1: Upcoming / Live Exam */}
        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-sm lg:gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Upcoming / Live Exam
              </span>
              <StatusBadge label="Due in 4h 20m" tone="success" />
            </div>
            <h3 className="font-title text-title-md lg:text-title-lg text-light-on-surface dark:text-dark-on-surface">
              {liveOrNextExam?.title ?? 'Class 12 Physics Mock Test 3'}
            </h3>
            <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              {liveOrNextExam
                ? `${liveOrNextExam.totalMarks} Marks · ${liveOrNextExam.durationMinutes} mins`
                : '80 Marks · 180 mins'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/student/exams')}
            className="self-start font-label text-label-md lg:text-label-lg text-light-accent dark:text-dark-accent hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Assigned Examinations</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </article>

        {/* Card 2: Overall Accuracy */}
        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-sm lg:gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Overall Accuracy
            </span>
            <div className="flex items-baseline gap-gutter-sm">
              <span className="font-mono text-headline-md lg:text-display-lg tabular-nums">
                {overallAccuracy}%
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                across {totalAttempts} attempts
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-light-outline dark:bg-dark-outline mt-1 overflow-hidden">
              <div
                className="h-full bg-light-accent dark:bg-dark-accent rounded-full transition-all"
                style={{ width: `${Math.min(100, overallAccuracy)}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/student/performance')}
            className="self-start font-label text-label-md lg:text-label-lg text-light-accent dark:text-dark-accent hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Performance Dashboard</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </article>

        {/* Card 3: Weak Topic Alert */}
        <article className="bg-light-warning-tint dark:bg-dark-warning-tint border border-light-warning/30 dark:border-dark-warning/30 rounded-md p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-sm lg:gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-md text-light-on-warning-tint dark:text-dark-on-warning-tint">
                Weak Topic Alert
              </span>
              <span className="px-2 py-0.5 rounded-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-mono text-mono-sm tabular-nums">
                {topWeakTopic?.accuracyPercent ?? 45}% accuracy
              </span>
            </div>
            <h3 className="font-title text-title-md lg:text-title-lg text-light-on-warning-tint dark:text-dark-on-warning-tint">
              Electrostatics — Gauss&apos;s Law
            </h3>
            <p className="font-body text-body-sm text-light-on-warning-tint dark:text-dark-on-warning-tint">
              Carries {topWeakTopic?.boardWeightagePercent ?? 8}% board weightage in Class 12 Physics.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              goPracticeRecommendation(
                recommendations.find((r) => r.topic.includes('Gauss')) ?? topRecommendation
              )
            }
            className="self-start px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-md cursor-pointer"
          >
            Start Recommended Practice
          </button>
        </article>
      </section>

      {/* Bottom 2 Columns */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md lg:gap-gutter-lg items-stretch">
        {/* Left: AI Recommended Practice Topics */}
        <article className="lg:col-span-7 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between border-b border-light-outline dark:border-dark-outline pb-gutter-xs">
            <h2 className="font-headline text-headline-sm">
              AI Recommended Practice Topics
            </h2>
            <StatusBadge label={`${recommendations.length} Topics Queued`} tone="accent" />
          </div>

          <div className="flex flex-col gap-gutter-sm">
            {recommendations.map((rec, index) => (
              <div
                key={rec.id}
                className="p-gutter-sm lg:p-gutter-md rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm lg:gap-gutter-md"
              >
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-gutter-xs lg:gap-gutter-sm">
                    <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                      {rec.topic}
                    </span>
                    <StatusBadge label={rec.tagLabel} tone={rec.tagTone} />
                  </div>
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {rec.subject} · {rec.chapter.split('—')[0].trim()} · {rec.approvedQuestionsCount} Approved Questions
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => goPracticeRecommendation(rec)}
                  className={`shrink-0 px-gutter-md py-gutter-xs rounded font-label text-label-md cursor-pointer ${
                    index === 0
                      ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90'
                      : 'bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover'
                  }`}
                >
                  Practice
                </button>
              </div>
            ))}
          </div>
        </article>

        {/* Right: Quick Bank Access + Recent Exam Results */}
        <div className="lg:col-span-5 flex flex-col gap-gutter-md lg:gap-gutter-lg">
          <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm">
            <h2 className="font-headline text-headline-sm border-b border-light-outline dark:border-dark-outline pb-gutter-xs">
              Approved Question Bank Quick Access
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Explore 1,420 HOD-verified previous year and sample board questions by subject and difficulty.
            </p>
            <button
              type="button"
              onClick={() => navigate('/student/bank')}
              className="self-start mt-1 px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-lg inline-flex items-center gap-gutter-xs cursor-pointer"
            >
              <Library className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>Browse Question Bank</span>
            </button>
          </article>

          <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm flex-1">
            <h2 className="font-headline text-headline-sm border-b border-light-outline dark:border-dark-outline pb-gutter-xs">
              Recent Exam Results
            </h2>
            <div className="flex flex-col divide-y divide-light-outline dark:divide-dark-outline">
              {attempts.slice(0, 3).map((att) => {
                const pct = Math.round((att.totalScore / att.maxScore) * 100);
                const pillTone = pct >= 80 ? 'success' : 'accent';
                return (
                  <button
                    key={att.id}
                    type="button"
                    onClick={() => navigate(`/student/results?attemptId=${att.id}`)}
                    className="py-gutter-sm flex items-center justify-between gap-gutter-sm text-left hover:opacity-85 cursor-pointer"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                        {att.shortTitle}
                      </span>
                      <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Submitted {att.submittedAt.split(',')[0]} · {att.timeTakenMinutes} mins
                      </span>
                    </div>
                    <StatusBadge
                      label={`${att.totalScore} / ${att.maxScore} · ${pct}%`}
                      tone={pillTone}
                      mono
                    />
                  </button>
                );
              })}
            </div>
          </article>
        </div>
      </section>
    </div>
  );
};
