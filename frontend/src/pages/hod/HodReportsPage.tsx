import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApi } from '../../lib/useApi';
import { useSessionState } from '../../lib/useSessionState';
import type {
  SubjectPerformanceMetric,
  TopicGapRecord,
} from '../../types/academia';
import { StatusBadge } from '../../components/common/StatusBadge';
import { CustomSelect } from '../../components/common/CustomSelect';
import { SkeletonList, SkeletonTable } from '../../components/common/Loader';

interface HodReportsPageProps {
  subjectPerformance: SubjectPerformanceMetric[];
  topicGaps: TopicGapRecord[];
  onExportReport: (
    classLabel: string,
    subjectLabel: string,
    rows: TopicGapRecord[]
  ) => void;
}

export const HodReportsPage: React.FC<HodReportsPageProps> = ({
  subjectPerformance,
  topicGaps,
  onExportReport,
}) => {
  const navigate = useNavigate();

  const [selectedClass, setSelectedClass] = useSessionState<'12' | '10'>('hod_reports.selectedClass', '12');
  const [selectedSubject, setSelectedSubject] = useSessionState<string>('hod_reports.selectedSubject', 'ALL');

  const { data: liveReport, isLoading: isLoadingReport } = useApi<{
    subject_summary: { subject: string; approved_questions: number }[];
    total_approved: number;
  }>('/hod/reports');

  const isInitialLoading = isLoadingReport && subjectPerformance.length === 0;

  const effectiveSubjectPerformance = useMemo(() => {
    if (subjectPerformance.length > 0) return subjectPerformance;
    const total = liveReport?.total_approved ?? 0;
    return (liveReport?.subject_summary ?? []).map((row) => ({
      classLevel: Number(selectedClass) as 10 | 12,
      subject: row.subject,
      averagePercent:
        total > 0 ? Math.round((row.approved_questions / total) * 100) : 0,
    }));
  }, [subjectPerformance, liveReport, selectedClass]);

  const classSubjects = useMemo(() => {
    return effectiveSubjectPerformance.filter(
      (s) => String(s.classLevel) === selectedClass
    );
  }, [effectiveSubjectPerformance, selectedClass]);

  const displayedPerformance = useMemo(() => {
    if (selectedSubject === 'ALL') return classSubjects;
    return classSubjects.filter((s) => s.subject === selectedSubject);
  }, [classSubjects, selectedSubject]);

  const filteredGaps = useMemo(() => {
    return topicGaps.filter((g) => {
      if (String(g.classLevel) !== selectedClass) return false;
      if (selectedSubject !== 'ALL' && g.subject !== selectedSubject) {
        return false;
      }
      return true;
    });
  }, [topicGaps, selectedClass, selectedSubject]);

  const heatmapCards = filteredGaps.slice(0, 4);

  const handleClassChange = (nextClass: '12' | '10') => {
    setSelectedClass(nextClass);
    setSelectedSubject('ALL');
  };

  return (
    <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
      {/* Desktop Top Action & Filter Bar */}
      <div className="hidden lg:flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <h1 className="font-headline text-headline-lg">
          School Academic Performance &amp; Learning Gaps
        </h1>
        <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
          <CustomSelect
            ariaLabel="Filter by Class"
            value={selectedClass}
            onChange={(v) => handleClassChange(v as '12' | '10')}
            className="!w-36"
            options={[
              { value: '12', label: 'Class 12' },
              { value: '10', label: 'Class 10' },
            ]}
          />

          <CustomSelect
            ariaLabel="Filter by Subject"
            value={selectedSubject}
            onChange={setSelectedSubject}
            className="!w-44"
            options={[
              { value: 'ALL', label: 'All Subjects' },
              ...Array.from(
                new Set(['Physics', 'Mathematics', 'Chemistry', 'Science', ...classSubjects.map((s) => s.subject)])
              ).map((sub) => ({
                value: sub,
                label: sub,
              })),
            ]}
          />

          <button
            type="button"
            onClick={() =>
              onExportReport(
                `Class ${selectedClass}`,
                selectedSubject,
                filteredGaps
              )
            }
            className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg whitespace-nowrap hover:opacity-90 cursor-pointer"
          >
            Export Report CSV
          </button>
        </div>
      </div>

      {/* Mobile Compact Filter Grid */}
      <div className="lg:hidden grid grid-cols-2 gap-gutter-xs">
        <CustomSelect
          ariaLabel="Class"
          value={selectedClass}
          onChange={(v) => handleClassChange(v as '12' | '10')}
          options={[
            { value: '12', label: 'Class 12' },
            { value: '10', label: 'Class 10' },
          ]}
        />
        <CustomSelect
          ariaLabel="Subject"
          value={selectedSubject}
          onChange={setSelectedSubject}
          options={[
            { value: 'ALL', label: 'All Subjects' },
            ...classSubjects.map((s) => ({
              value: s.subject,
              label: s.subject,
            })),
          ]}
        />
      </div>

      {/* Top Charts Row (2 cards) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch">
        {/* Subject-Wise Average Performance */}
        <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md">
          <h2 className="font-headline text-headline-sm lg:border-b lg:border-light-outline lg:dark:border-dark-outline lg:pb-gutter-xs">
            <span className="hidden lg:inline">
              Subject-Wise Average Performance
            </span>
            <span className="lg:hidden">Subject-Wise Performance</span>
          </h2>
          <div className="flex flex-col gap-gutter-sm">
            {isInitialLoading ? (
              <SkeletonList items={3} variant="row" />
            ) : displayedPerformance.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-gutter-sm">
                No subject performance data available yet.
              </p>
            ) : (
              displayedPerformance.map((metric) => (
                <div key={metric.subject} className="flex flex-col gap-1">
                  <div className="flex justify-between font-label text-label-md">
                    <span>{metric.subject}</span>
                    <span className="font-mono tabular-nums">
                      {metric.averagePercent}%
                    </span>
                  </div>
                  <div className="w-full h-2 lg:h-2.5 rounded-full bg-light-outline dark:bg-dark-outline overflow-hidden">
                    <div
                      className="h-full bg-light-accent dark:bg-dark-accent rounded-full transition-all duration-surface-enter"
                      style={{ width: `${metric.averagePercent}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </article>

        {/* Chapter & Topic Gap Heatmap (Desktop) */}
        <article className="hidden lg:flex bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-lg flex-col gap-gutter-md">
          <h2 className="font-headline text-headline-sm border-b border-light-outline dark:border-dark-outline pb-gutter-xs">
            Chapter &amp; Topic Gap Heatmap
          </h2>
          {heatmapCards.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-gutter-sm">
              No topic gap heatmap data available yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              {heatmapCards.map((gap) => {
                const cardColors =
                  gap.severity === 'Critical Gap'
                    ? 'bg-light-error-tint dark:bg-dark-error-tint text-light-on-error-tint dark:text-dark-on-error-tint border-light-error/30 dark:border-dark-error/30'
                    : gap.severity === 'Moderate Gap'
                    ? 'bg-light-warning-tint dark:bg-dark-warning-tint text-light-on-warning-tint dark:text-dark-on-warning-tint border-light-warning/30 dark:border-dark-warning/30'
                    : 'bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint border-light-success/30 dark:border-dark-success/30';

                return (
                  <div
                    key={gap.id}
                    className={`p-gutter-md rounded border flex flex-col gap-1 ${cardColors}`}
                  >
                    <span className="font-label text-label-md">
                      {gap.heatmapLabel}
                    </span>
                    <span className="font-mono text-headline-md tabular-nums">
                      {gap.avgAccuracy}%
                    </span>
                    <span className="font-body text-body-sm">
                      {gap.severity} · {gap.weakStudents} students
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </article>
      </section>

      {/* Bottom Table: Chapter & Topic Gap Breakdown (Desktop) */}
      <section className="hidden md:flex bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex-col gap-gutter-sm">
        <h2 className="font-headline text-headline-sm">
          Chapter &amp; Topic Gap Breakdown
        </h2>
        {isInitialLoading ? (
          <SkeletonTable rows={5} columns={7} />
        ) : (
        <div className="w-full overflow-x-auto bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline dark:border-dark-outline">
                <th
                  scope="col"
                  className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                >
                  Subject
                </th>
                <th
                  scope="col"
                  className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                >
                  Chapter
                </th>
                <th
                  scope="col"
                  className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                >
                  Topic
                </th>
                <th
                  scope="col"
                  className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                >
                  Attempts
                </th>
                <th
                  scope="col"
                  className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                >
                  Avg Accuracy
                </th>
                <th
                  scope="col"
                  className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                >
                  Weak Students
                </th>
                <th
                  scope="col"
                  className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                >
                  Trend
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline dark:divide-dark-outline">
              {filteredGaps.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-gutter-sm py-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    No chapter or topic gap records found for the selected filters.
                  </td>
                </tr>
              ) : (
                filteredGaps.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors duration-state-change"
                  >
                    <td className="px-gutter-sm py-gutter-sm font-body text-body-sm">
                      {row.subject}
                    </td>
                    <td className="px-gutter-sm py-gutter-sm font-body text-body-sm">
                      {row.chapter}
                    </td>
                    <td className="px-gutter-sm py-gutter-sm font-body text-body-sm">
                      {row.topic}
                    </td>
                    <td className="px-gutter-sm py-gutter-sm font-mono text-mono-sm tabular-nums">
                      {row.attempts}
                    </td>
                    <td className="px-gutter-sm py-gutter-sm">
                      <StatusBadge
                        label={`${row.avgAccuracy}%`}
                        tone={
                          row.severity === 'Critical Gap'
                            ? 'error'
                            : row.severity === 'Moderate Gap'
                            ? 'warning'
                            : 'success'
                        }
                        mono
                      />
                    </td>
                    <td className="px-gutter-sm py-gutter-sm font-mono text-mono-sm tabular-nums">
                      {row.weakStudents}
                    </td>
                    <td className="px-gutter-sm py-gutter-sm font-mono text-mono-sm tabular-nums">
                      {row.trend}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        )}
      </section>

      {/* Mobile Topic Gap Breakdown */}
      <section className="md:hidden bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm">
        <h2 className="font-headline text-headline-sm">Topic Gap Breakdown</h2>
        {filteredGaps.length === 0 ? (
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-gutter-sm">
            No topic gap records found for the selected filters.
          </p>
        ) : (
          filteredGaps.map((row) => {
            const mobileTone =
              row.severity === 'Critical Gap'
                ? 'bg-light-error-tint dark:bg-dark-error-tint text-light-on-error-tint dark:text-dark-on-error-tint'
                : row.severity === 'Moderate Gap'
                ? 'bg-light-warning-tint dark:bg-dark-warning-tint text-light-on-warning-tint dark:text-dark-on-warning-tint'
                : 'bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint';

            return (
              <div
                key={row.id}
                className={`p-gutter-sm rounded flex justify-between items-center gap-gutter-sm ${mobileTone}`}
              >
                <div>
                  <span className="font-title text-title-md">
                    {row.chapter} · {row.topic}
                  </span>
                  <p className="font-body text-body-sm">
                    {row.weakStudents} weak students
                  </p>
                </div>
                <span className="font-mono text-headline-md tabular-nums shrink-0">
                  {row.avgAccuracy}%
                </span>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
};
