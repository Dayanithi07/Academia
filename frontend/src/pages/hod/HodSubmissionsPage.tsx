import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import type { HodSubmission } from '../../types/academia';
import { StatusBadge } from '../../components/common/StatusBadge';

interface HodSubmissionsPageProps {
  submissions: HodSubmission[];
}

export const HodSubmissionsPage: React.FC<HodSubmissionsPageProps> = ({
  submissions,
}) => {
  const navigate = useNavigate();

  const [classFilter, setClassFilter] = useState<'ALL' | '10' | '12'>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [teacherFilter, setTeacherFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('PENDING');

  const subjects = useMemo(
    () => Array.from(new Set(submissions.map((s) => s.subject))),
    [submissions]
  );

  const teachers = useMemo(
    () => Array.from(new Set(submissions.map((s) => s.uploadedBy))),
    [submissions]
  );

  const filtered = useMemo(() => {
    return submissions.filter((sub) => {
      if (classFilter !== 'ALL' && String(sub.classLevel) !== classFilter) {
        return false;
      }
      if (subjectFilter !== 'ALL' && sub.subject !== subjectFilter) {
        return false;
      }
      if (teacherFilter !== 'ALL' && sub.uploadedBy !== teacherFilter) {
        return false;
      }
      if (statusFilter === 'PENDING') {
        return sub.status === 'Submitted' || sub.status === 'Resubmitted';
      }
      if (statusFilter !== 'ALL' && sub.status !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [submissions, classFilter, subjectFilter, teacherFilter, statusFilter]);

  const resetFilters = () => {
    setClassFilter('ALL');
    setSubjectFilter('ALL');
    setTeacherFilter('ALL');
    setStatusFilter('PENDING');
  };

  return (
    <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
      {/* Desktop Header */}
      <div className="hidden lg:flex items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg">
            Pending Paper Submissions
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Review AI-extracted papers before publishing to the school&apos;s
            approved question bank.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/hod')}
          className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-[18px] h-[18px]" aria-hidden="true" />
          <span>Return to Dashboard</span>
        </button>
      </div>

      {/* Desktop 4-Column Filter Bar */}
      <section className="hidden lg:grid bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md grid-cols-12 gap-gutter-md items-end">
        <div className="col-span-3 flex flex-col gap-1">
          <label
            htmlFor="hod-filter-class"
            className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
          >
            Filter by Class
          </label>
          <select
            id="hod-filter-class"
            value={classFilter}
            onChange={(e) =>
              setClassFilter(e.target.value as 'ALL' | '10' | '12')
            }
            className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm"
          >
            <option value="ALL">All Classes (10 &amp; 12)</option>
            <option value="10">Class 10</option>
            <option value="12">Class 12</option>
          </select>
        </div>

        <div className="col-span-3 flex flex-col gap-1">
          <label
            htmlFor="hod-filter-subject"
            className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
          >
            Subject
          </label>
          <select
            id="hod-filter-subject"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm"
          >
            <option value="ALL">All Subjects</option>
            {subjects.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>
        </div>

        <div className="col-span-3 flex flex-col gap-1">
          <label
            htmlFor="hod-filter-teacher"
            className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
          >
            Teacher
          </label>
          <select
            id="hod-filter-teacher"
            value={teacherFilter}
            onChange={(e) => setTeacherFilter(e.target.value)}
            className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm"
          >
            <option value="ALL">All Teachers</option>
            {teachers.map((teacher) => (
              <option key={teacher} value={teacher}>
                {teacher}
              </option>
            ))}
          </select>
        </div>

        <div className="col-span-3 flex flex-col gap-1">
          <label
            htmlFor="hod-filter-status"
            className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
          >
            Status
          </label>
          <select
            id="hod-filter-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm"
          >
            <option value="PENDING">Submitted &amp; Resubmitted</option>
            <option value="Submitted">Submitted</option>
            <option value="Resubmitted">Resubmitted</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
            <option value="ALL">All Statuses</option>
          </select>
        </div>
      </section>

      {/* Mobile Compact Filter Row */}
      <section className="lg:hidden bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-sm grid grid-cols-2 gap-gutter-xs">
        <select
          aria-label="Subject"
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-1.5 font-body text-body-sm"
        >
          <option value="ALL">All Subjects</option>
          {subjects.map((subj) => (
            <option key={subj} value={subj}>
              {subj}
            </option>
          ))}
        </select>
        <select
          aria-label="Teacher"
          value={teacherFilter}
          onChange={(e) => setTeacherFilter(e.target.value)}
          className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-1.5 font-body text-body-sm"
        >
          <option value="ALL">All Teachers</option>
          {teachers.map((teacher) => (
            <option key={teacher} value={teacher}>
              {teacher}
            </option>
          ))}
        </select>
      </section>

      {filtered.length === 0 ? (
        <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-lg flex flex-col items-center justify-center gap-gutter-sm text-center">
          <p className="font-title text-title-md">
            No paper submissions match the current filters.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
          >
            Reset Filters
          </button>
        </section>
      ) : (
        <>
          {/* Desktop / Tablet Table */}
          <section className="hidden md:block bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md">
            <div className="w-full overflow-x-auto bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-light-outline dark:border-dark-outline">
                    <th
                      scope="col"
                      className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                    >
                      Paper Title
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                    >
                      Uploaded By
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                    >
                      Submitted
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                    >
                      Extracted
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                    >
                      AI Confidence
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                    >
                      Duplicates
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                    >
                      Status
                    </th>
                    <th
                      scope="col"
                      className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                    >
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline dark:divide-dark-outline">
                  {filtered.map((sub) => (
                    <tr
                      key={sub.id}
                      className="hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors duration-state-change"
                    >
                      <td className="px-gutter-sm py-gutter-sm font-body text-body-sm">
                        {sub.title}
                      </td>
                      <td className="px-gutter-sm py-gutter-sm font-body text-body-sm whitespace-nowrap">
                        {sub.uploadedBy}
                      </td>
                      <td className="px-gutter-sm py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                        {sub.submittedDate}
                      </td>
                      <td className="px-gutter-sm py-gutter-sm font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {sub.questionCount} Qs
                      </td>
                      <td className="px-gutter-sm py-gutter-sm font-mono text-mono-sm text-light-success dark:text-dark-success tabular-nums">
                        {sub.aiConfidence}%
                      </td>
                      <td className="px-gutter-sm py-gutter-sm">
                        <StatusBadge
                          label={String(sub.duplicateCount)}
                          tone={sub.duplicateCount > 0 ? 'warning' : 'neutral'}
                          mono
                        />
                      </td>
                      <td className="px-gutter-sm py-gutter-sm">
                        <StatusBadge label={sub.status} />
                      </td>
                      <td className="px-gutter-sm py-gutter-sm">
                        <button
                          type="button"
                          onClick={() => navigate(`/hod/papers/${sub.id}/review`)}
                          className="px-gutter-sm py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md whitespace-nowrap hover:opacity-90 cursor-pointer"
                        >
                          Open Submitted Paper
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Mobile Stacked Cards */}
          <section className="md:hidden flex flex-col gap-gutter-sm">
            {filtered.map((sub) => (
              <article
                key={sub.id}
                className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-title text-title-md">{sub.title}</span>
                  <StatusBadge label={sub.status} />
                </div>
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {sub.uploadedBy} · {sub.submittedDate} · {sub.questionCount} Qs
                </span>
                <div className="flex items-center gap-gutter-sm font-mono text-mono-sm pt-1">
                  <StatusBadge
                    label={`${sub.aiConfidence}% AI Conf`}
                    tone="success"
                    mono
                  />
                  <StatusBadge
                    label={`${sub.duplicateCount} Duplicates`}
                    tone={sub.duplicateCount > 0 ? 'warning' : 'neutral'}
                    mono
                  />
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/hod/papers/${sub.id}/review`)}
                  className="mt-1 w-full px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
                >
                  Open Submitted Paper
                </button>
              </article>
            ))}
          </section>
        </>
      )}
    </div>
  );
};
