import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, ExternalLink } from 'lucide-react';
import { mockApi } from '../../services/mockApi';
import type {
  AuditLogEntry,
  School,
  SystemHealthMetrics,
} from '../../types/academia';
import { DataTable, type DataTableColumn } from '../../components/common/DataTable';
import { FilterBar } from '../../components/common/FilterBar';
import { Modal } from '../../components/common/Modal';
import { StatCard } from '../../components/dashboard/StatCard';
import { StatusBadge, type BadgeTone } from '../../components/common/StatusBadge';

interface AdminMonitoringPageProps {
  schools: School[];
  auditLogs: AuditLogEntry[];
  systemHealth: SystemHealthMetrics;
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

export const AdminMonitoringPage: React.FC<AdminMonitoringPageProps> = ({
  schools,
  auditLogs,
  systemHealth,
}) => {
  const navigate = useNavigate();

  const [dateRange, setDateRange] = useState('Dec 10, 2026 – Dec 17, 2026');
  const [schoolFilter, setSchoolFilter] = useState('All Schools');
  const [roleFilter, setRoleFilter] = useState('All Roles');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [telemetryOpen, setTelemetryOpen] = useState(false);

  const filteredLogs = auditLogs.filter((log) => {
    const matchesSchool =
      schoolFilter === 'All Schools' || log.school === schoolFilter;
    const matchesRole =
      roleFilter === 'All Roles' || log.actorRole === roleFilter;
    const matchesAction =
      actionFilter === 'ALL' ||
      log.action === actionFilter ||
      (actionFilter === 'TAKEDOWN' && log.action.startsWith('TAKEDOWN'));
    return matchesSchool && matchesRole && matchesAction;
  });

  const auditColumns: DataTableColumn<AuditLogEntry>[] = [
    {
      key: 'id',
      header: 'Log ID',
      render: (l) => (
        <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {l.id}
        </span>
      ),
    },
    {
      key: 'timestamp',
      header: 'Timestamp',
      render: (l) => (
        <span className="font-mono text-mono-sm tabular-nums">{l.timestamp}</span>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (l) => <span className="font-body text-body-sm">{l.actor}</span>,
    },
    {
      key: 'school',
      header: 'School',
      render: (l) => <span className="font-body text-body-sm">{l.school}</span>,
    },
    {
      key: 'action',
      header: 'Action',
      render: (l) => (
        <StatusBadge
          label={l.action}
          tone={ACTION_BADGE_TONE[l.action] ?? 'neutral'}
          mono
        />
      ),
    },
    {
      key: 'targetResource',
      header: 'Target Resource',
      render: (l) => (
        <span className="font-mono text-mono-sm">{l.targetResource}</span>
      ),
    },
    {
      key: 'status',
      header: 'IP / Status',
      render: (l) => (
        <span
          className={`font-mono text-mono-sm whitespace-nowrap ${
            l.isError
              ? 'text-light-error dark:text-dark-error'
              : 'text-light-success dark:text-dark-success'
          }`}
        >
          {l.ipAddress} · {l.httpStatus}
        </span>
      ),
    },
  ];

  return (
    <>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm lg:gap-gutter-md">
        <div className="hidden sm:flex flex-col gap-1">
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Platform Monitoring &amp; Audit Logs
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Real-time infrastructure telemetry and immutable PostgreSQL RLS audit events.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-gutter-xs sm:gap-gutter-sm shrink-0">
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="hidden sm:inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-lg hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Return to Dashboard</span>
          </button>
          <button
            type="button"
            onClick={() => setTelemetryOpen(true)}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm sm:px-gutter-md py-gutter-sm rounded bg-light-surface-container sm:bg-light-surface dark:bg-dark-surface-container sm:dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md sm:text-label-lg hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover whitespace-nowrap cursor-pointer"
          >
            <ExternalLink className="hidden sm:block w-[18px] h-[18px]" aria-hidden="true" />
            <span>Open Grafana/Sentry</span>
          </button>
          <button
            type="button"
            onClick={() => mockApi.exportAuditLogsCsv(filteredLogs)}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm sm:px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md sm:text-label-lg hover:opacity-90 whitespace-nowrap cursor-pointer"
          >
            <Download className="hidden sm:block w-[18px] h-[18px]" aria-hidden="true" />
            <span>Export Audit CSV</span>
          </button>
        </div>
      </div>

      {/* System Health Strip */}
      <section
        aria-label="Infrastructure Metrics"
        className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-md"
      >
        <StatCard
          title="API Avg Response"
          value={`${systemHealth.apiAvgResponseMs}ms`}
        />
        <StatCard
          title="Celery Worker Queue"
          value={`${systemHealth.celeryQueueJobs} jobs`}
        />
        <StatCard
          title="DB Connections"
          value={`${systemHealth.dbConnectionsActive} / ${systemHealth.dbConnectionsPool} pooled`}
        />
        <StatCard
          title="Error Rate"
          value={`${systemHealth.errorRatePercent}%`}
          valueTone="success"
        />
      </section>

      {/* Audit Log Filter Bar */}
      <FilterBar>
        <label className="hidden md:flex md:col-span-3 flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Date Range
          </span>
          <input
            type="text"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
          />
        </label>

        <label className="md:col-span-3 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            School
          </span>
          <select
            value={schoolFilter}
            onChange={(e) => setSchoolFilter(e.target.value)}
            className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm"
          >
            <option value="All Schools">All Schools</option>
            {schools.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        </label>

        <label className="hidden md:flex md:col-span-2 flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Actor Role
          </span>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm"
          >
            <option value="All Roles">All Roles</option>
            <option value="Admin">Admin</option>
            <option value="HOD">HOD</option>
            <option value="Teacher">Teacher</option>
            <option value="Student">Student</option>
            <option value="System">System</option>
          </select>
        </label>

        <label className="md:col-span-2 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Action Type
          </span>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-mono text-mono-sm"
          >
            <option value="ALL">ALL</option>
            <option value="LOGIN">LOGIN</option>
            <option value="TAKEDOWN">TAKEDOWN</option>
            <option value="GRANT_CREATE">GRANT_CREATE</option>
            <option value="PAPER_APPROVE">PAPER_APPROVE</option>
            <option value="EXAM_SUBMIT">EXAM_SUBMIT</option>
            <option value="CROSS_TENANT_READ">CROSS_TENANT_READ</option>
          </select>
        </label>

        <div className="md:col-span-2">
          <button
            type="button"
            onClick={() => {
              setSchoolFilter('All Schools');
              setRoleFilter('All Roles');
              setActionFilter('ALL');
            }}
            className="w-full px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 cursor-pointer whitespace-nowrap"
          >
            Filter Logs
          </button>
        </div>
      </FilterBar>

      {/* Immutable Audit Log Table (md+) */}
      <section className="hidden md:block bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md">
        <DataTable
          compact
          columns={auditColumns}
          rows={filteredLogs}
          getRowKey={(l) => l.id}
          emptyState={
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant text-center">
              No audit events match the selected filter criteria.
            </p>
          }
        />
      </section>

      {/* Mobile Audit Cards (< md) */}
      <section className="md:hidden flex flex-col gap-gutter-sm">
        {filteredLogs.map((l) => (
          <article
            key={l.id}
            className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-1"
          >
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                {l.id} · {l.timestamp}
              </span>
              <StatusBadge
                label={l.action}
                tone={ACTION_BADGE_TONE[l.action] ?? 'neutral'}
                mono
              />
            </div>
            <span className="font-body text-body-sm">
              {l.actor} · {l.school}
            </span>
            <span
              className={`self-start px-2 py-0.5 rounded font-mono text-mono-sm ${
                l.isError
                  ? 'bg-light-error-tint dark:bg-dark-error-tint text-light-on-error-tint dark:text-dark-on-error-tint'
                  : 'bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint'
              }`}
            >
              {l.ipAddress} · {l.httpStatus}
            </span>
          </article>
        ))}
      </section>

      {/* Infrastructure Telemetry Snapshot Modal */}
      <Modal
        isOpen={telemetryOpen}
        title="Grafana & Sentry Telemetry Snapshot"
        subtitle="Live FastAPI, Celery OCR Worker, and PostgreSQL RLS diagnostics"
        onClose={() => setTelemetryOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
          <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-md flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              API p50 / p95 / p99
            </span>
            <span className="font-mono text-mono-md tabular-nums">
              24ms / 42ms / 88ms
            </span>
          </div>
          <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-md flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              OCR Extraction Queue
            </span>
            <span className="font-mono text-mono-md tabular-nums">
              {systemHealth.celeryWorkersOnline}/{systemHealth.celeryWorkersTotal} Workers Idle
            </span>
          </div>
          <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-md flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              RLS Isolation Checks
            </span>
            <span className="font-mono text-mono-md text-light-success dark:text-dark-success">
              100% Enforced
            </span>
          </div>
        </div>

        <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-md flex flex-col gap-gutter-xs">
          <span className="font-title text-title-md">Recent Sentry Security Events</span>
          <span className="font-mono text-mono-sm text-light-error dark:text-dark-error">
            AUD-98410 · 403 Blocked RLS · Attempted cross-tenant read on bank_dpa_private
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            No unhandled FastAPI exceptions in the last 24 hours. Error budget remaining: 99.98%.
          </span>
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
