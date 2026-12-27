import React, { useEffect, useRef, useState } from 'react';
import { Calendar, Download, ExternalLink, FileSearch, RefreshCw, RotateCcw } from 'lucide-react';
import { useApi } from '../../lib/useApi';
import { useSessionState } from '../../lib/useSessionState';
import { invalidatePath } from '../../services/apiCache';
import type {
  AdminTelemetryResponse,
  AuditActionType,
  AuditLogEntry,
  School,
  SystemHealthMetrics,
  UserRole,
} from '../../types/academia';
import { CustomSelect } from '../../components/common/CustomSelect';
import { SkeletonCard, SkeletonTable } from '../../components/common/Loader';
import { StatusBadge, type BadgeTone } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';

function exportAuditLogsCsv(
  logs: { id: string; timestamp: string; actor: string; school: string; action: string; httpStatus?: string }[]
) {
  const header = 'ID,Timestamp,Actor,School,Action,Status\n';
  const rows = logs
    .map((l) => `${l.id},${l.timestamp},"${l.actor}","${l.school}",${l.action},${l.httpStatus ?? ''}`)
    .join('\n');
  const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'academia_audit_logs.csv';
  a.click();
  URL.revokeObjectURL(url);
}

interface ApiAuditLogRow {
  id: string;
  timestamp: string;
  date?: string;
  actor: string;
  actor_role?: UserRole | 'System';
  actorRole?: UserRole | 'System';
  school: string;
  action: AuditActionType;
  target_resource?: string;
  targetResource?: string;
  ip_address?: string;
  ipAddress?: string;
  http_status?: string;
  httpStatus?: string;
  is_error?: boolean;
  isError?: boolean;
}

interface AdminMonitoringPageProps {
  schools: School[];
  auditLogs: AuditLogEntry[];
  systemHealth?: Partial<SystemHealthMetrics> | null;
}

const ACTION_BADGE_TONE: Record<string, BadgeTone> = {
  PAPER_APPROVE: 'success',
  GRANT_CREATE: 'accent',
  CROSS_TENANT_READ: 'error',
  TAKEDOWN_FLAG: 'error',
  TAKEDOWN_APPROVE: 'error',
  GRANT_REVOKE: 'warning',
  TAKEDOWN_DISMISS: 'neutral',
  EXAM_SUBMIT: 'neutral',
  LOGIN: 'accent',
  SCHOOL_REGISTER: 'success',
  SCHOOL_UPDATE: 'accent',
  USER_CREATE: 'success',
  USER_UPDATE: 'accent',
};

function parseAuditDateMs(log: AuditLogEntry): number | null {
  const raw = (log.date || log.timestamp || '').trim();
  if (!raw) return null;
  const isoCandidate = raw.includes('T') ? raw : raw.replace(' ', 'T');
  const parsed = Date.parse(isoCandidate);
  if (!Number.isNaN(parsed)) return parsed;
  const dateOnlyMatch = raw.match(/(\d{4}-\d{2}-\d{2})/);
  if (dateOnlyMatch) {
    const d = Date.parse(`${dateOnlyMatch[1]}T12:00:00`);
    if (!Number.isNaN(d)) return d;
  }
  return null;
}

function formatAuditTimestamp(raw: string): string {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const AdminMonitoringPage: React.FC<AdminMonitoringPageProps> = ({
  schools: propSchools,
  auditLogs,
  systemHealth,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const weekAgoIso = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  const [datePreset, setDatePreset] = useSessionState<'24h' | '7d' | '30d' | 'All' | 'Custom'>('admin_monitoring.datePreset', '7d');
  const [customOpen, setCustomOpen] = useState(false);
  const [customFrom, setCustomFrom] = useSessionState('admin_monitoring.customFrom', weekAgoIso);
  const [customTo, setCustomTo] = useSessionState('admin_monitoring.customTo', todayIso);
  const [customError, setCustomError] = useState<string | null>(null);
  const [customLabel, setCustomLabel] = useSessionState<string | null>('admin_monitoring.customLabel', null);
  const [schoolFilter, setSchoolFilter] = useSessionState('admin_monitoring.schoolFilter', 'All Schools');
  const [roleFilter, setRoleFilter] = useSessionState('admin_monitoring.roleFilter', 'All Roles');
  const [actionFilter, setActionFilter] = useSessionState('admin_monitoring.actionFilter', 'ALL');
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const customPopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!customOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (customPopoverRef.current && !customPopoverRef.current.contains(e.target as Node)) {
        setCustomOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCustomOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [customOpen]);

  const { data: liveSchools } = useApi<School[]>('/admin/schools');
  const schools = liveSchools ?? propSchools;
  const schoolNameById = new Map(schools.map((s) => [s.id, s.name]));

  const { data: liveAuditLogs, isLoading: auditLogsLoading, isFetching } =
    useApi<ApiAuditLogRow[]>('/admin/audit-logs');
  const { data: liveTelemetry, isFetching: telemetryFetching } =
    useApi<AdminTelemetryResponse>('/admin/telemetry');

  const effectiveLogs: AuditLogEntry[] = liveAuditLogs
    ? liveAuditLogs.map((row) => {
        const httpStatus = row.httpStatus ?? row.http_status ?? '200 OK';
        const isError =
          row.isError ??
          row.is_error ??
          (httpStatus.startsWith('4') || httpStatus.startsWith('5'));
        const resolvedSchool = schoolNameById.get(row.school) ?? row.school;
        return {
          id: String(row.id),
          timestamp: formatAuditTimestamp(row.timestamp),
          date: row.date ?? row.timestamp,
          actor: row.actor,
          actorRole: row.actorRole ?? row.actor_role ?? 'System',
          school: resolvedSchool,
          action: row.action,
          targetResource: row.targetResource ?? row.target_resource ?? '—',
          ipAddress: row.ipAddress ?? row.ip_address ?? '—',
          httpStatus,
          isError,
        };
      })
    : auditLogs.map((l) => ({
        ...l,
        timestamp: /^\d{4}-\d{2}-\d{2}/.test(l.timestamp)
          ? formatAuditTimestamp(l.timestamp)
          : l.timestamp,
        school: schoolNameById.get(l.school) ?? l.school,
      }));

  const nowMs = Date.now();
  const filteredLogs = effectiveLogs.filter((log) => {
    const matchesSchool =
      schoolFilter === 'All Schools' || log.school === schoolFilter;
    const matchesRole =
      roleFilter === 'All Roles' || log.actorRole === roleFilter;
    const matchesAction =
      actionFilter === 'ALL' ||
      log.action === actionFilter ||
      (actionFilter === 'TAKEDOWN' && log.action.startsWith('TAKEDOWN'));

    let matchesDate = true;
    if (datePreset !== 'All') {
      const logMs = parseAuditDateMs(log);
      if (logMs !== null) {
        if (datePreset === '24h') {
          matchesDate = nowMs - logMs <= 86_400_000;
        } else if (datePreset === '7d') {
          matchesDate = nowMs - logMs <= 7 * 86_400_000;
        } else if (datePreset === '30d') {
          matchesDate = nowMs - logMs <= 30 * 86_400_000;
        } else if (datePreset === 'Custom') {
          const fromMs = customFrom ? Date.parse(`${customFrom}T00:00:00`) : null;
          const toMs = customTo ? Date.parse(`${customTo}T23:59:59.999`) : null;
          if (fromMs !== null && !Number.isNaN(fromMs) && logMs < fromMs) matchesDate = false;
          if (toMs !== null && !Number.isNaN(toMs) && logMs > toMs) matchesDate = false;
        }
      }
    }

    return matchesSchool && matchesRole && matchesAction && matchesDate;
  });

  const handleResetFilters = () => {
    setDatePreset('7d');
    setCustomLabel(null);
    setCustomError(null);
    setCustomOpen(false);
    setSchoolFilter('All Schools');
    setRoleFilter('All Roles');
    setActionFilter('ALL');
  };

  const apiAvgMs = liveTelemetry?.api_avg_response_ms ?? systemHealth?.apiAvgResponseMs;
  const apiAvgDisplay = apiAvgMs != null ? `${apiAvgMs}ms` : '-- ms';
  const celeryJobsDisplay = `${systemHealth?.celeryQueueJobs ?? 0} queued`;
  const dbActive = systemHealth?.dbConnectionsActive ?? 2;
  const dbPool = systemHealth?.dbConnectionsPool ?? 14;
  const dbHealthy = liveTelemetry?.db_healthy ?? true;
  const redisHealthy = liveTelemetry?.redis_healthy ?? true;
  const postgresRlsStatus =
    liveTelemetry?.postgres_rls_status ?? systemHealth?.postgresRlsStatus ?? 'Active';
  const errorRate = liveTelemetry?.error_rate_percent ?? systemHealth?.errorRatePercent;
  const errorRateDisplay = errorRate != null ? `${errorRate}%` : '0.00%';
  const rlsBypassed = postgresRlsStatus.toLowerCase().includes('bypassed');
  const workersDown = systemHealth?.celeryWorkersOnline === 0;
  const isPlatformHealthy = dbHealthy && redisHealthy && !rlsBypassed && !workersDown;

  return (
    <>
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
              Platform Monitoring &amp; Audit Logs
            </h1>
            <StatusBadge
              label={isPlatformHealthy ? 'Healthy' : 'Degraded'}
              tone={isPlatformHealthy ? 'success' : 'warning'}
              dot
            />
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Real-time infrastructure telemetry and immutable PostgreSQL RLS audit events.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              invalidatePath('/admin/audit-logs');
              invalidatePath('/admin/telemetry');
            }}
            disabled={isFetching || telemetryFetching}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md sm:text-label-lg hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-4 h-4 ${isFetching || telemetryFetching ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isFetching || telemetryFetching ? 'Refreshing…' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTelemetryOpen(true)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md sm:text-label-lg hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover whitespace-nowrap cursor-pointer"
          >
            <ExternalLink className="w-4 h-4" aria-hidden="true" />
            <span>Health Snapshot</span>
          </button>
          <button
            type="button"
            onClick={() => exportAuditLogsCsv(filteredLogs)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md sm:text-label-lg hover:opacity-90 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Export Audit CSV</span>
          </button>
        </div>
      </div>

      {/* System Health Strip */}
      {auditLogsLoading ? (
        <section
          aria-label="Loading infrastructure metrics"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
        >
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </section>
      ) : (
      <section
        aria-label="Infrastructure Metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <article className="h-full min-w-0 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md sm:p-gutter-lg flex flex-col justify-between gap-2">
          <h2 className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
            API Avg Response
          </h2>
          <p className="font-mono text-2xl font-bold break-words tabular-nums text-light-on-surface dark:text-dark-on-surface">
            {apiAvgDisplay}
          </p>
          <div className="flex items-center gap-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
            <span className="break-words">Average over recent requests</span>
          </div>
        </article>

        <article className="h-full min-w-0 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md sm:p-gutter-lg flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Celery Worker Queue
            </h2>
            {workersDown && <StatusBadge label="Degraded" tone="warning" dot />}
          </div>
          <p className="font-mono text-2xl font-bold break-words tabular-nums text-light-on-surface dark:text-dark-on-surface">
            {celeryJobsDisplay}
          </p>
          <div className="flex items-center gap-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                !redisHealthy ? 'bg-red-500' : workersDown ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
              aria-hidden="true"
            />
            <span className="break-words">
              {!redisHealthy
                ? 'Redis unreachable · sessions fall back to the database'
                : workersDown
                  ? '0 workers online · Redis reachable'
                  : 'Redis reachable'}
            </span>
          </div>
        </article>

        <article className="h-full min-w-0 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md sm:p-gutter-lg flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
              DB Connections &amp; RLS
            </h2>
            {(rlsBypassed || !dbHealthy) && <StatusBadge label="Degraded" tone="warning" dot />}
          </div>
          <p className="font-mono text-2xl font-bold break-words tabular-nums text-light-on-surface dark:text-dark-on-surface">
            {dbActive} / {dbPool}
            <span className="ml-1.5 font-body text-sm font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant">
              pooled
            </span>
          </p>
          <div className="flex items-center gap-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                !dbHealthy
                  ? 'bg-red-500'
                  : rlsBypassed
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
              }`}
              aria-hidden="true"
            />
            <span className="break-words">
              DB {dbHealthy ? 'healthy' : 'degraded'} · RLS {postgresRlsStatus}
            </span>
          </div>
        </article>

        <article className="h-full min-w-0 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md sm:p-gutter-lg flex flex-col justify-between gap-2">
          <h2 className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Error Rate
          </h2>
          <p className="font-mono text-2xl font-bold break-words tabular-nums text-light-success dark:text-dark-success">
            {errorRateDisplay}
          </p>
          <div className="flex items-center gap-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
            <span className="break-words">Share of recent requests that failed</span>
          </div>
        </article>
      </section>
      )}

      {/* Audit Log Filter Bar */}
      <section
        aria-label="Filter controls"
        className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end gap-3"
      >
        <div ref={customPopoverRef} className="flex flex-col gap-1 relative min-w-0 sm:col-span-2 lg:w-auto">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Date Range
          </span>
          <div className="overflow-x-auto max-w-full">
            <div
              className="inline-flex items-center rounded-xl bg-neutral-200/80 dark:bg-dark-surface p-1 gap-1 w-max"
              role="group"
              aria-label="Date range presets"
            >
              {(
                [
                  { id: '24h', label: '24h' },
                  { id: '7d', label: '7d' },
                  { id: '30d', label: '30d' },
                  { id: 'All', label: 'All' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setDatePreset(preset.id);
                    setCustomOpen(false);
                    setCustomError(null);
                  }}
                  aria-pressed={datePreset === preset.id}
                  className={`px-3 py-1 rounded-lg font-label text-label-sm cursor-pointer whitespace-nowrap transition-colors duration-state-change ${
                    datePreset === preset.id
                      ? 'bg-neutral-900 text-white shadow-sm font-medium'
                      : 'text-neutral-600 hover:text-neutral-900 dark:text-dark-on-surface-variant dark:hover:text-dark-on-surface'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCustomOpen((o) => !o)}
                aria-pressed={datePreset === 'Custom'}
                aria-expanded={customOpen}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-label text-label-sm cursor-pointer whitespace-nowrap transition-colors duration-state-change ${
                  datePreset === 'Custom'
                    ? 'bg-neutral-900 text-white shadow-sm font-medium'
                    : 'text-neutral-600 hover:text-neutral-900 dark:text-dark-on-surface-variant dark:hover:text-dark-on-surface'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{datePreset === 'Custom' && customLabel ? customLabel : 'Custom'}</span>
              </button>
            </div>
          </div>

          {customOpen && (
            <div className="absolute top-full left-0 mt-2 z-50 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface shadow-lg p-3 flex flex-col gap-2.5">
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    From
                  </span>
                  <input
                    type="date"
                    value={customFrom}
                    max={customTo || undefined}
                    onChange={(e) => {
                      setCustomFrom(e.target.value);
                      setCustomError(null);
                    }}
                    className="rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface-container px-2 py-1.5 text-xs text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-accent"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    To
                  </span>
                  <input
                    type="date"
                    value={customTo}
                    min={customFrom || undefined}
                    onChange={(e) => {
                      setCustomTo(e.target.value);
                      setCustomError(null);
                    }}
                    className="rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface-container px-2 py-1.5 text-xs text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-accent"
                  />
                </label>
              </div>
              {customError && (
                <p className="text-xs text-light-error dark:text-dark-error">{customError}</p>
              )}
              <div className="flex items-center justify-between pt-1.5 border-t border-light-outline dark:border-dark-outline">
                <button
                  type="button"
                  onClick={() => {
                    setCustomLabel(null);
                    setCustomError(null);
                    setDatePreset('7d');
                    setCustomFrom(weekAgoIso);
                    setCustomTo(todayIso);
                    setCustomOpen(false);
                  }}
                  className="text-xs font-medium text-neutral-600 hover:text-neutral-900 dark:text-dark-on-surface-variant dark:hover:text-dark-on-surface hover:underline cursor-pointer"
                >
                  Clear dates
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (customFrom && customTo && customFrom > customTo) {
                      setCustomError('Start date must be before end date.');
                      return;
                    }
                    const fmt = (d: string) =>
                      new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                    const label = customFrom && customTo ? `${fmt(customFrom)} – ${fmt(customTo)}` : 'Custom';
                    setCustomLabel(label);
                    setCustomError(null);
                    setDatePreset('Custom');
                    setCustomOpen(false);
                  }}
                  className="rounded-lg bg-neutral-900 text-white px-3 py-1 text-xs font-medium shadow-sm hover:bg-neutral-800 cursor-pointer"
                >
                  Apply
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1 min-w-0 lg:flex-1 lg:min-w-[160px]">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            School
          </span>
          <CustomSelect
            value={schoolFilter}
            onChange={setSchoolFilter}
            ariaLabel="Filter by school"
            options={[
              {
                value: 'All Schools',
                label: schools.length > 0 ? `All Schools (${schools.length})` : 'All Schools',
              },
              ...schools.map((s) => ({ value: s.name, label: s.name })),
            ]}
          />
        </div>

        <div className="flex flex-col gap-1 min-w-0 lg:w-40">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Actor Role
          </span>
          <CustomSelect
            value={roleFilter}
            onChange={setRoleFilter}
            ariaLabel="Filter by actor role"
            options={[
              { value: 'All Roles', label: 'All Roles' },
              { value: 'Admin', label: 'Admin' },
              { value: 'HOD', label: 'HOD' },
              { value: 'Teacher', label: 'Teacher' },
              { value: 'Student', label: 'Student' },
              { value: 'System', label: 'System' },
            ]}
          />
        </div>

        <div className="flex flex-col gap-1 min-w-0 lg:w-48">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Action Type
          </span>
          <CustomSelect
            value={actionFilter}
            onChange={setActionFilter}
            ariaLabel="Filter by action type"
            options={[
              { value: 'ALL', label: 'ALL' },
              { value: 'LOGIN', label: 'LOGIN' },
              { value: 'TAKEDOWN', label: 'TAKEDOWN' },
              { value: 'GRANT_CREATE', label: 'GRANT_CREATE' },
              { value: 'PAPER_APPROVE', label: 'PAPER_APPROVE' },
              { value: 'EXAM_SUBMIT', label: 'EXAM_SUBMIT' },
              { value: 'CROSS_TENANT_READ', label: 'CROSS_TENANT_READ' },
            ]}
          />
        </div>

        <div className="flex items-end sm:col-span-2 lg:col-span-1 lg:w-auto">
          <button
            type="button"
            onClick={handleResetFilters}
            className="w-full lg:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </section>

      {/* Immutable Audit Log Table */}
      <section className="min-w-0 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
            Immutable Audit Trail
          </h2>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
            Showing {filteredLogs.length} of {effectiveLogs.length} {effectiveLogs.length === 1 ? 'event' : 'events'}
          </span>
        </div>
        {auditLogsLoading ? (
          <SkeletonTable rows={5} columns={6} />
        ) : filteredLogs.length === 0 ? (
          <div className="w-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-8 flex flex-col items-center justify-center text-center gap-3">
            <div className="w-10 h-10 rounded-full bg-light-surface-container dark:bg-dark-surface-container flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <FileSearch className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1">
              <p className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                No matching audit events
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No audit events match the selected filter criteria.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Filters</span>
            </button>
          </div>
        ) : (
          <div className="w-full overflow-x-auto bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded">
            <table className="w-full min-w-[680px] text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline dark:border-dark-outline bg-light-surface-container/40 dark:bg-dark-surface-container/40">
                  <th
                    scope="col"
                    className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                  >
                    Timestamp
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                  >
                    Actor
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                  >
                    School
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                  >
                    Action
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                  >
                    Resource
                  </th>
                  <th
                    scope="col"
                    className="px-gutter-sm py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap"
                  >
                    IP
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline dark:divide-dark-outline">
                {filteredLogs.map((l) => (
                  <tr
                    key={l.id}
                    className="hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors duration-state-change"
                  >
                    <td className="px-gutter-sm py-gutter-sm font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {l.timestamp}
                    </td>
                    <td className="px-gutter-sm py-gutter-sm font-body text-body-sm">
                      {l.actor}
                    </td>
                    <td className="px-gutter-sm py-gutter-sm font-body text-body-sm">
                      {l.school}
                    </td>
                    <td className="px-gutter-sm py-gutter-sm whitespace-nowrap">
                      <StatusBadge
                        label={l.action}
                        tone={ACTION_BADGE_TONE[l.action] ?? 'neutral'}
                        mono
                      />
                    </td>
                    <td className="px-gutter-sm py-gutter-sm font-mono text-mono-sm">
                      {l.targetResource}
                    </td>
                    <td className="px-gutter-sm py-gutter-sm">
                      <span
                        className={`font-mono text-mono-sm whitespace-nowrap ${
                          l.isError
                            ? 'text-light-error dark:text-dark-error'
                            : 'text-light-success dark:text-dark-success'
                        }`}
                      >
                        {l.ipAddress} · {l.httpStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Infrastructure Telemetry Snapshot Modal */}
      <Modal
        isOpen={telemetryOpen}
        title="Platform Health Snapshot"
        subtitle="Live API, database and Redis diagnostics"
        onClose={() => setTelemetryOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
          <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-md flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              API Latency / Avg
            </span>
            <span className="font-mono text-mono-md tabular-nums">
              {liveTelemetry?.api_latency_ms ?? systemHealth?.apiLatencyMs ?? '--'}ms / {apiAvgDisplay}
            </span>
          </div>
          <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-md flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              DB &amp; Redis Health
            </span>
            <span className="font-mono text-mono-md tabular-nums">
              DB: {dbHealthy ? 'Healthy' : 'Degraded'} · Redis: {redisHealthy ? 'Healthy' : 'Degraded'}
            </span>
          </div>
          <div className="min-w-0 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-md flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              RLS Isolation Checks
            </span>
            <span
              className={`font-mono text-mono-md break-words ${
                rlsBypassed
                  ? 'text-light-warning dark:text-dark-warning'
                  : 'text-light-success dark:text-dark-success'
              }`}
            >
              {postgresRlsStatus}
            </span>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setTelemetryOpen(false)}
            className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
          >
            Close Snapshot
          </button>
        </div>
      </Modal>
    </>
  );
};
