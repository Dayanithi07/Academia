import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, Sparkles } from 'lucide-react';
import { SkeletonCard, SkeletonList } from '../../components/common/Loader';
import { queryClient } from '../../lib/queryClient';
import { useApi } from '../../lib/useApi';
import { useSessionState } from '../../lib/useSessionState';
import { invalidatePath } from '../../services/apiCache';
import {
  mapApiRecommendations,
  type ApiPerformance,
  type ApiRecommendation,
} from '../../services/liveExam';
import type {
  StudentAiRecommendation,
  StudentSubjectMastery,
  StudentWeakTopic,
} from '../../types/academia';

interface StudentPerformancePageProps {
  mastery: StudentSubjectMastery[];
  weakTopics: StudentWeakTopic[];
  recommendations: StudentAiRecommendation[];
  loading?: boolean;
}

export const StudentPerformancePage: React.FC<StudentPerformancePageProps> = ({
  mastery,
  weakTopics,
  recommendations,
  loading = false,
}) => {
  const navigate = useNavigate();
  const [whyOpenMap, setWhyOpenMap] = useSessionState<Record<string, boolean>>('student_perf.whyOpenMap', {});
  const [selectedSubject, setSelectedSubject] = useSessionState<string>('student_perf.selectedSubject', 'All');
  const [refreshing, setRefreshing] = useState(false);

  const recPath =
    selectedSubject === 'All'
      ? '/student/recommendations'
      : `/student/recommendations?subject=${encodeURIComponent(selectedSubject)}`;
  const perfQuery = useApi<ApiPerformance>('/student/performance', undefined, { enabled: !loading });
  const recQuery = useApi<ApiRecommendation[]>(recPath, undefined, { enabled: !loading });

  const subjects = useMemo(() => {
    const set = new Set<string>();
    mastery.forEach((m) => set.add(m.subject));
    recommendations.forEach((r) => set.add(r.subject));
    return ['All', ...Array.from(set).sort()];
  }, [mastery, recommendations]);

  const displayedRecommendations = useMemo(() => {
    if (recQuery.data) {
      const acc = perfQuery.data
        ? Math.round(perfQuery.data.overall_accuracy_percent)
        : recommendations[0]?.accuracyPercent ?? 0;
      return mapApiRecommendations(recQuery.data, acc);
    }
    if (selectedSubject === 'All') return recommendations;
    return recommendations.filter((r) => r.subject === selectedSubject);
  }, [recQuery.data, perfQuery.data, recommendations, selectedSubject]);

  if (loading) {
    return (
      <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md lg:gap-gutter-lg">
          <SkeletonCard hasProgress lines={3} />
          <SkeletonCard lines={3} />
        </div>
        <SkeletonList items={4} variant="row" />
      </div>
    );
  }

  const toggleWhy = (id: string) => {
    setWhyOpenMap((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const startRecommendedPractice = (rec: StudentAiRecommendation) => {
    const params = new URLSearchParams({
      subject: rec.subject,
      chapter: rec.chapter,
      topic: rec.topic,
      questionId: rec.id,
      mode: 'practice',
    });
    navigate(`/student/bank?${params.toString()}`);
  };

  const handleRefreshPlan = async () => {
    setRefreshing(true);
    try {
      invalidatePath('/student/performance');
      invalidatePath('/student/recommendations');
      invalidatePath(recPath);
      await queryClient.invalidateQueries({
        predicate: (q) =>
          Array.isArray(q.queryKey) &&
          q.queryKey[0] === 'api' &&
          typeof q.queryKey[1] === 'string' &&
          (q.queryKey[1].startsWith('/student/performance') ||
            q.queryKey[1].startsWith('/student/recommendations')),
      });
      await Promise.all([perfQuery.refetch(), recQuery.refetch()]);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
      {/* Desktop Header Row */}
      <div className="hidden lg:flex items-center justify-between gap-gutter-md">
        <h2 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
          Performance Analytics &amp; AI Practice Recommendations
        </h2>
      </div>

      {/* Top Analytics Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md lg:gap-gutter-lg items-stretch">
        {/* Subject & Chapter Mastery Chart */}
        <article className="lg:col-span-7 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md">
          <h3 className="font-headline text-headline-sm border-b border-light-outline dark:border-dark-outline pb-gutter-xs">
            Subject &amp; Chapter Mastery Chart
          </h3>
          <div className="flex flex-col gap-gutter-sm pt-1">
            {mastery.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-gutter-sm">
                Complete at least one examination to view your subject mastery breakdown.
              </p>
            ) : (
              mastery.map((item) => (
              <div key={item.subject} className="flex flex-col gap-1">
                <div className="flex justify-between font-label text-label-md">
                  <span className="text-light-on-surface dark:text-dark-on-surface">
                    {item.subject}
                  </span>
                  <span className="font-mono tabular-nums">{item.percent}%</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-light-outline dark:bg-dark-outline overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      item.tone === 'success'
                        ? 'bg-light-success dark:bg-dark-success'
                        : 'bg-light-accent dark:bg-dark-accent'
                    }`}
                    style={{ width: `${Math.min(100, item.percent)}%` }}
                  />
                </div>
              </div>
              ))
            )}
          </div>
        </article>

        {/* Identified Weak Topics */}
        <article className="lg:col-span-5 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md">
          <h3 className="font-headline text-headline-sm border-b border-light-outline dark:border-dark-outline pb-gutter-xs">
            Identified Weak Topics
          </h3>
          <div className="flex flex-col divide-y divide-light-outline dark:divide-dark-outline">
            {weakTopics.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-gutter-sm">
                No weak topics identified yet.
              </p>
            ) : (
              weakTopics.map((wt) => (
              <div
                key={wt.id}
                className="py-gutter-sm flex items-center justify-between gap-gutter-sm"
              >
                <div className="flex flex-col">
                  <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                    {wt.topic}
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Board Weightage: {wt.boardWeightagePercent}%
                  </span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full font-mono text-mono-sm tabular-nums ${
                    wt.severity === 'error'
                      ? 'bg-light-error-tint dark:bg-dark-error-tint text-light-on-error-tint dark:text-dark-on-error-tint'
                      : 'bg-light-warning-tint dark:bg-dark-warning-tint text-light-on-warning-tint dark:text-dark-on-warning-tint'
                  }`}
                >
                  {wt.accuracyPercent}%
                </span>
              </div>
              ))
            )}
          </div>
        </article>
      </section>

      {/* AI Recommended Practice Queue */}
      <section className="flex flex-col gap-gutter-sm lg:gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <h3 className="font-headline text-headline-sm lg:text-headline-md">
            AI Recommended Practice Queue
          </h3>
          <button
            type="button"
            onClick={() => void handleRefreshPlan()}
            disabled={refreshing || recQuery.isFetching}
            className="px-gutter-md py-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md inline-flex items-center gap-gutter-xs cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-4 h-4 ${refreshing || recQuery.isFetching ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{refreshing || recQuery.isFetching ? 'Refreshing...' : 'Refresh AI Plan'}</span>
          </button>
        </div>

        {subjects.length > 1 && (
          <div className="flex flex-wrap items-center gap-gutter-xs" role="group" aria-label="Filter recommendations by subject">
            {subjects.map((sub) => {
              const active = selectedSubject === sub;
              return (
                <button
                  key={sub}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedSubject(sub)}
                  className={`px-3 py-1 rounded-full font-label text-label-sm border cursor-pointer transition-colors ${
                    active
                      ? 'bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint border-light-accent/40 dark:border-dark-accent/40'
                      : 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {sub}
                </button>
              );
            })}
          </div>
        )}

        {displayedRecommendations.length === 0 ? (
          <div className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-lg text-center flex flex-col items-center gap-gutter-sm">
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {selectedSubject === 'All'
                ? 'No AI practice recommendations available yet. Browse the approved question bank or complete an examination first.'
                : `No AI practice recommendations available for ${selectedSubject} yet.`}
            </p>
            <button
              type="button"
              onClick={() => navigate('/student/bank')}
              className="px-gutter-md py-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
            >
              Browse Question Bank
            </button>
          </div>
        ) : (
          displayedRecommendations.map((rec, index) => {
          const isTop = index === 0;
          const isWhyOpen = Boolean(whyOpenMap[rec.id]);
          const shortChapter = rec.chapter.includes(':')
            ? rec.chapter.split(':')[1].split('—')[0].trim()
            : rec.chapter;

          return (
            <article
              key={rec.id}
              className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-mono text-mono-sm ${
                      isTop
                        ? 'bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint'
                        : 'bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline'
                    }`}
                  >
                    #{rec.priorityRank} Priority
                  </span>
                  <span className="font-title text-title-md lg:text-title-lg text-light-on-surface dark:text-dark-on-surface">
                    {rec.subject} · {shortChapter} · {rec.topic}
                  </span>
                </div>
                <div className="flex items-center gap-gutter-xs shrink-0">
                  <span className="px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-sm">
                    {rec.difficulty}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-mono text-mono-sm tabular-nums">
                    {rec.marksSet} Marks Set
                  </span>
                </div>
              </div>

              <div
                className={`p-gutter-sm lg:p-gutter-md rounded border flex items-start gap-gutter-sm ${
                  isTop
                    ? 'bg-light-accent-tint dark:bg-dark-accent-tint border-light-accent/30 dark:border-dark-accent/30 text-light-on-accent-tint dark:text-dark-on-accent-tint'
                    : 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                <Sparkles
                  className="w-[18px] h-[18px] text-light-accent dark:text-dark-accent shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <p className="font-body text-body-sm">
                  <strong className="font-semibold">
                    Explainable AI Reason:
                  </strong>{' '}
                  {rec.reasonText}
                </p>
              </div>

              {isWhyOpen && (
                <div className="p-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {rec.historyDetail}
                </div>
              )}

              <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-gutter-xs sm:gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => toggleWhy(rec.id)}
                  aria-expanded={isWhyOpen}
                  className="px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md lg:text-label-lg cursor-pointer"
                >
                  {isWhyOpen ? 'Hide Why Recommended' : 'View Why Recommended'}
                </button>
                <button
                  type="button"
                  onClick={() => startRecommendedPractice(rec)}
                  className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-md lg:text-label-lg cursor-pointer"
                >
                  Start Recommended Practice
                </button>
              </div>
            </article>
          );
          })
        )}
      </section>
    </div>
  );
};
