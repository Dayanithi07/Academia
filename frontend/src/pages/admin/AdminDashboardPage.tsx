import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Building2, Flag, Search, Users } from 'lucide-react';
import { MAX_SCHOOLS_CAP, MAX_USERS_CAP } from '../../constants/academia';
import { useApi } from '../../lib/useApi';
import type {
  ActivityEvent,
  AdminTelemetryResponse,
  AuditLogEntry,
  School,
  SystemHealthMetrics,
  TakedownRequest,
  UserRole,
} from '../../types/academia';
import { DataTable, type DataTableColumn } from '../../components/common/DataTable';
import { SkeletonCard, SkeletonList, SkeletonTable } from '../../components/common/Loader';
import { StatCard } from '../../components/dashboard/StatCard';
import { StatusBadge, type BadgeTone } from '../../components/common/StatusBadge';

interface AdminDashboardPageProps {
  schools: School[];
  totalUsersCount: number;
  pendingTakedownsCount: number;
  systemHealth: SystemHealthMetrics;
  activities: ActivityEvent[];
  auditLogs: AuditLogEntry[];
}

const ACTION_TONE: Record<string, BadgeTone> = {
  PAPER_APPROVE: 'success',
  GRANT_CREATE: 'accent',
  TAKEDOWN_FLAG: 'error',
  TAKEDOWN_APPROVE: 'error',
  CROSS_TENANT_READ: 'error',
  GRANT_REVOKE: 'warning',
  TAKEDOWN_DISMISS: 'neutral',
  EXAM_SUBMIT: 'neutral',
};

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
  schools: propSchools,
  totalUsersCount: propTotalUsersCount,
  pendingTakedownsCount: propPendingTakedownsCount,
  systemHealth: propSystemHealth,
  activities: propActivities,
  auditLogs: propAuditLogs,
}) => {
  const navigate = useNavigate();
  const [mobileSearch, setMobileSearch] = useState('');

  const { data: liveSchools, isLoading: schoolsLoading } = useApi<School[]>('/admin/schools');

  const { data: liveUsers, isLoading: usersLoading } = useApi<
    {
          id: string;
          name: string;
          email: string;
          school_id: string;
          school_name: string | null;
          role: UserRole;
          status: 'Active' | 'Suspended';
        }[]
  >('/admin/users');

  const { data: liveTakedowns, isLoading: takedownsLoading } = useApi<TakedownRequest[]>('/admin/takedowns');

  const { data: liveAuditLogs, isLoading: auditLogsLoading } = useApi<AuditLogEntry[]>('/admin/audit-logs');

  const { data: liveTelemetry, isLoading: telemetryLoading } = useApi<AdminTelemetryResponse>('/admin/telemetry');

  const kpiLoading = schoolsLoading || usersLoading || takedownsLoading;

  const schools = liveSchools ?? propSchools;
  const schoolsCount = liveTelemetry?.counts.schools ?? schools.length;
  const users = liveUsers ?? [];
  const totalUsersCount =
    liveTelemetry?.counts.users ??
    (liveUsers ? users.length : propTotalUsersCount);
  const adminsHodsCount = users.filter(
    (u) => u.role === 'Admin' || u.role === 'HOD'
  ).length;
  const teachersCount = users.filter((u) => u.role === 'Teacher').length;
  const studentsCount = users.filter((u) => u.role === 'Student').length;
  const pendingTakedownsCount = liveTakedowns
    ? liveTakedowns.filter((t) => t.status === 'Pending').length
    : propPendingTakedownsCount;
  const auditLogs = liveAuditLogs ?? propAuditLogs;

  const systemHealth = {
    ...propSystemHealth,
    apiLatencyMs: liveTelemetry?.api_latency_ms ?? propSystemHealth.apiLatencyMs,
    apiAvgResponseMs:
      liveTelemetry?.api_avg_response_ms ?? propSystemHealth.apiAvgResponseMs,
    postgresRlsStatus:
      liveTelemetry?.postgres_rls_status ?? propSystemHealth.postgresRlsStatus,
    activeConcurrentExams:
      liveTelemetry?.counts.active_concurrent_exams ??
      propSystemHealth.activeConcurrentExams,
    activeExamTakers:
      liveTelemetry?.counts.active_exam_takers ??
      propSystemHealth.activeExamTakers,
    concurrentTakersCap:
      liveTelemetry?.counts.concurrent_takers_cap ??
      propSystemHealth.concurrentTakersCap,
  };
  const rlsBypassed = systemHealth.postgresRlsStatus.toLowerCase().includes('bypassed');
  const workersDown = systemHealth.celeryWorkersOnline === 0;
  const isPlatformHealthy =
    (liveTelemetry ? liveTelemetry.db_healthy && liveTelemetry.redis_healthy : true) &&
    !rlsBypassed &&
    !workersDown;
  const activities: ActivityEvent[] = liveTelemetry
    ? liveTelemetry.recent_activities.map((a) => ({
        id: a.id,
        description: a.description,
        timeAgo: a.time_ago,
      }))
    : propActivities;

  const filteredLogs = mobileSearch.trim()
    ? auditLogs.filter(
        (l) =>
          l.actor.toLowerCase().includes(mobileSearch.toLowerCase()) ||
          l.school.toLowerCase().includes(mobileSearch.toLowerCase()) ||
          l.action.toLowerCase().includes(mobileSearch.toLowerCase()) ||
          l.id.toLowerCase().includes(mobileSearch.toLowerCase())
      )
    : auditLogs;

  const visibleLogs = filteredLogs.slice(0, 4);

  const schoolNameById = new Map(schools.map((s) => [s.id, s.name]));
  const formatTimestamp = (raw: string) => {
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const auditColumns: DataTableColumn<AuditLogEntry>[] = [
    {
      key: 'timestamp',
      header: 'Timestamp',
      render: (row) => (
        <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums whitespace-nowrap">
          {formatTimestamp(row.timestamp)}
        </span>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (row) => (
        <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
          {row.actor}
        </span>
      ),
    },
    {
      key: 'school',
      header: 'School',
      render: (row) => (
        <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {schoolNameById.get(row.school) ?? row.school}
        </span>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (row) => {
        const tone = ACTION_TONE[row.action] ?? 'neutral';
        const colorClass =
          tone === 'success'
            ? 'text-light-success dark:text-dark-success'
            : tone === 'accent'
              ? 'text-light-accent dark:text-dark-accent'
              : tone === 'error'
                ? 'text-light-error dark:text-dark-error'
                : tone === 'warning'
                  ? 'text-light-warning dark:text-dark-warning'
                  : 'text-light-on-surface dark:text-dark-on-surface';
        return (
          <span className={`font-mono text-mono-sm ${colorClass}`}>{row.action}</span>
        );
      },
    },
  ];

  const progressPct = Math.min(100, Math.round((schoolsCount / MAX_SCHOOLS_CAP) * 100));

  return (
    <>
      {/* Mobile Quick Search (< lg) */}
      <div className="lg:hidden relative flex items-center w-full">
        <Search
          className="w-[18px] h-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="search"
          value={mobileSearch}
          onChange={(e) => setMobileSearch(e.target.value)}
          placeholder="Search schools, users, audit IDs..."
          aria-label="Quick search"
          className="w-full rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline pl-9 pr-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
        />
      </div>

      {/* Top KPI Row (4 cards) */}
      {kpiLoading ? (
        <section
          aria-label="Loading platform key metrics"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-stretch gap-gutter-sm lg:gap-gutter-md"
        >
          <SkeletonCard hasProgress lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard hasBadge lines={2} />
          <SkeletonCard lines={2} />
        </section>
      ) : (
      <section
        aria-label="Platform Key Metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-stretch gap-gutter-sm lg:gap-gutter-md"
      >
        <StatCard
          title="Registered Schools"
          value={`${schoolsCount} / ${MAX_SCHOOLS_CAP}`}
          subtitle="5-school platform cap"
          progressPercent={progressPct}
          icon={
            <Building2
              className="w-[18px] h-[18px] text-light-accent dark:text-dark-accent"
              aria-hidden="true"
            />
          }
          onClick={() => navigate('/admin/schools')}
        />

        <StatCard
          title="Total Active Users"
          value={`${totalUsersCount.toLocaleString()} / ${MAX_USERS_CAP.toLocaleString()}`}
          subtitle={`${adminsHodsCount} ${adminsHodsCount === 1 ? 'Admin/HOD' : 'Admins/HODs'} · ${teachersCount} ${teachersCount === 1 ? 'Teacher' : 'Teachers'} · ${studentsCount} ${studentsCount === 1 ? 'Student' : 'Students'}`}
          icon={
            <Users
              className="w-[18px] h-[18px] text-light-accent dark:text-dark-accent"
              aria-hidden="true"
            />
          }
          onClick={() => navigate('/admin/users')}
        />

        <StatCard
          title="Active Concurrent Exams"
          value={String(systemHealth.activeConcurrentExams)}
          subtitle={`${systemHealth.activeExamTakers} / ${systemHealth.concurrentTakersCap} active takers`}
          badge={<StatusBadge label="Live" tone="success" dot />}
          onClick={() => navigate('/admin/monitoring')}
        />

        <StatCard
          title="Pending Takedown Requests"
          value={`${pendingTakedownsCount} Flagged`}
          subtitle="Awaiting content governance review"
          icon={
            <Flag
              className="w-[18px] h-[18px] text-light-error dark:text-dark-error"
              aria-hidden="true"
            />
          }
          onClick={() => navigate('/admin/content')}
        />
      </section>
      )}

      {/* Quick Action Cards / Navigation Grid (4 cards) */}
      <section
        aria-label="Administration Modules"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-stretch gap-gutter-sm lg:gap-gutter-md"
      >
        <article className="h-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
              School Management
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Register schools, configure CBSE boards, and toggle Class 10 &amp; 12 access.
            </p>
          </header>
          <footer className="pt-gutter-sm border-t border-light-outline dark:border-dark-outline">
            <button
              type="button"
              onClick={() => navigate('/admin/schools')}
              className="w-full inline-flex items-center justify-center px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 transition-opacity duration-state-change font-label text-label-lg whitespace-nowrap cursor-pointer"
            >
              Manage Schools
            </button>
          </footer>
        </article>

        <article className="h-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
              User Management
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Provision HOD, Teacher, and Student accounts or import CSV rosters.
            </p>
          </header>
          <footer className="pt-gutter-sm border-t border-light-outline dark:border-dark-outline">
            <button
              type="button"
              onClick={() => navigate('/admin/users')}
              className="w-full inline-flex items-center justify-center px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 transition-opacity duration-state-change font-label text-label-lg whitespace-nowrap cursor-pointer"
            >
              Manage Users
            </button>
          </footer>
        </article>

        <article className="h-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
              Content &amp; Cross-School Sharing
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Review takedown flags and manage cross-school question bank grants.
            </p>
          </header>
          <footer className="pt-gutter-sm border-t border-light-outline dark:border-dark-outline">
            <button
              type="button"
              onClick={() => navigate('/admin/content')}
              className="w-full inline-flex items-center justify-center px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 transition-opacity duration-state-change font-label text-label-lg whitespace-nowrap cursor-pointer"
            >
              Content &amp; Grants
            </button>
          </footer>
        </article>

        <article className="h-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
              System Health &amp; Audit Logs
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Inspect API latency, Celery worker queues, and immutable RLS audit trails.
            </p>
          </header>
          <footer className="pt-gutter-sm border-t border-light-outline dark:border-dark-outline">
            <button
              type="button"
              onClick={() => navigate('/admin/monitoring')}
              className="w-full inline-flex items-center justify-center px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 transition-opacity duration-state-change font-label text-label-lg whitespace-nowrap cursor-pointer"
            >
              Platform Monitoring
            </button>
          </footer>
        </article>
      </section>

      {/* Bottom Section (12-column responsive split) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-stretch">
        {/* Left: Recent School Activity & System Health */}
        <article className="lg:col-span-5 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md">
          <header className="flex items-center justify-between border-b border-light-outline dark:border-dark-outline pb-gutter-sm">
            <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
              Recent School Activity &amp; System Health
            </h2>
            <StatusBadge
              label={isPlatformHealthy ? 'Healthy' : 'Degraded'}
              tone={isPlatformHealthy ? 'success' : 'warning'}
              dot
            />
          </header>

          {telemetryLoading ? (
            <div className="grid grid-cols-3 gap-gutter-xs sm:gap-gutter-sm">
              <SkeletonCard lines={1} />
              <SkeletonCard lines={1} />
              <SkeletonCard lines={1} />
            </div>
          ) : (
          <div className="grid grid-cols-3 gap-gutter-xs sm:gap-gutter-sm">
            <div className="min-w-0 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-sm flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                API Avg Latency
              </span>
              <span className="font-mono text-mono-md sm:text-mono-lg text-light-on-surface dark:text-dark-on-surface tabular-nums break-words">
                {systemHealth.apiAvgResponseMs}ms
              </span>
            </div>
            <div className="min-w-0 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-sm flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Celery Workers
              </span>
              <span
                className={`font-mono text-mono-md sm:text-mono-lg tabular-nums break-words ${
                  workersDown
                    ? 'text-light-warning dark:text-dark-warning'
                    : 'text-light-on-surface dark:text-dark-on-surface'
                }`}
              >
                {systemHealth.celeryWorkersOnline}/{systemHealth.celeryWorkersTotal} Online
              </span>
            </div>
            <div className="min-w-0 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-sm flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                PostgreSQL RLS
              </span>
              <span
                className={`font-mono text-mono-sm sm:text-mono-md break-words ${
                  rlsBypassed
                    ? 'text-light-warning dark:text-dark-warning'
                    : 'text-light-success dark:text-dark-success'
                }`}
              >
                {systemHealth.postgresRlsStatus}
              </span>
            </div>
          </div>
          )}

          <ul className="flex flex-col divide-y divide-light-outline dark:divide-dark-outline">
            {activities.slice(0, 4).map((act) => (
              <li
                key={act.id}
                className="py-gutter-sm flex items-center justify-between gap-gutter-sm"
              >
                <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                  {act.description}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums shrink-0">
                  {act.timeAgo}
                </span>
              </li>
            ))}
          </ul>
        </article>

        {/* Right: Recent Audit Events */}
        <article className="lg:col-span-7 min-w-0 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md">
          <header className="flex items-center justify-between border-b border-light-outline dark:border-dark-outline pb-gutter-sm">
            <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
              Recent Audit Events
            </h2>
            <button
              type="button"
              onClick={() => navigate('/admin/monitoring')}
              className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
            >
              Immutable Log
            </button>
          </header>

          {/* Desktop / Tablet Table */}
          <div className="hidden sm:block">
            {auditLogsLoading ? (
              <SkeletonTable rows={4} columns={4} />
            ) : (
              <DataTable
                columns={auditColumns}
                rows={visibleLogs}
                getRowKey={(r) => r.id}
              />
            )}
          </div>

          {/* Mobile Compact List (< sm) */}
          <div className="sm:hidden">
            {auditLogsLoading ? (
              <SkeletonList items={4} variant="row" />
            ) : (
              <ul className="flex flex-col divide-y divide-light-outline dark:divide-dark-outline">
                {visibleLogs.map((row) => (
                  <li
                    key={row.id}
                    className="py-gutter-sm flex items-center justify-between gap-gutter-sm"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface truncate">
                        {row.actor.replace(/\s*\(.*?\)/, '')} · {schoolNameById.get(row.school) ?? row.school}
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        {formatTimestamp(row.timestamp)}
                      </span>
                    </div>
                    <StatusBadge
                      label={row.action}
                      tone={ACTION_TONE[row.action] ?? 'neutral'}
                      mono
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </article>
      </section>
    </>
  );
};
