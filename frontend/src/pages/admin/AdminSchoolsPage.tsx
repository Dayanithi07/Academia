import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Plus } from 'lucide-react';
import { MAX_SCHOOLS_CAP } from '../../constants/academia';
import { useApi, apiKey } from '../../lib/useApi';
import { useSessionState } from '../../lib/useSessionState';
import { apiRequest } from '../../services/apiClient';
import type { BoardType, School } from '../../types/academia';
import { CustomSelect } from '../../components/common/CustomSelect';
import { DataTable, type DataTableColumn } from '../../components/common/DataTable';
import { SkeletonList, SkeletonTable, Spinner } from '../../components/common/Loader';
import { Modal } from '../../components/common/Modal';
import { StatusBadge } from '../../components/common/StatusBadge';

interface AdminSchoolsPageProps {
  schools: School[];
}

export const AdminSchoolsPage: React.FC<AdminSchoolsPageProps> = ({
  schools: propSchools,
}) => {
  const queryClient = useQueryClient();
  const nameInputRef = useRef<HTMLInputElement>(null);

  const { data: liveSchools, isLoading: schoolsLoading } = useApi<School[]>('/admin/schools');
  const { data: liveUsers } = useApi<{ school_id: string; role: string; status?: string }[]>('/admin/users');
  const schools = (liveSchools ?? propSchools).map((s) => {
    if (s.students > 0 || !liveUsers) return s;
    const activeStudents = liveUsers.filter(
      (u) =>
        u.school_id === s.id &&
        u.role === 'Student' &&
        (u.status === undefined || u.status === 'Active')
    ).length;
    return {
      ...s,
      students: activeStudents,
    };
  });

  const [editingId, setEditingId] = useSessionState<string | null>('admin_schools.editingId', null);
  const [name, setName] = useSessionState('admin_schools.name', '');
  const [code, setCode] = useSessionState('admin_schools.code', '');
  const [board, setBoard] = useSessionState<BoardType>('admin_schools.board', 'CBSE');
  const [status, setStatus] = useSessionState<'Active' | 'Inactive'>('admin_schools.status', 'Active');
  const [class10, setClass10] = useSessionState('admin_schools.class10', true);
  const [class12, setClass12] = useSessionState('admin_schools.class12', true);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [schoolModalOpen, setSchoolModalOpen] = useSessionState('admin_schools.modalOpen', false);

  const remainingSlots = Math.max(0, MAX_SCHOOLS_CAP - schools.length);
  const editingIndex = editingId
    ? schools.findIndex((s) => s.id === editingId)
    : -1;

  const startCreate = () => {
    setEditingId(null);
    setName('');
    setCode('');
    setBoard('CBSE');
    setStatus('Active');
    setClass10(true);
    setClass12(true);
    setFormError(null);
    setSchoolModalOpen(true);
    nameInputRef.current?.focus();
  };

  const startEdit = (school: School) => {
    setEditingId(school.id);
    setName(school.name);
    setCode(school.code);
    setBoard(school.board);
    setStatus(school.status);
    setClass10(school.classes.includes(10));
    setClass12(school.classes.includes(12));
    setFormError(null);
    setSchoolModalOpen(true);
    nameInputRef.current?.focus();
  };

  const handleToggleStatus = async (school: School) => {
    setTogglingId(school.id);
    setSuccessMessage(null);
    try {
      const nextStatus = school.status === 'Active' ? 'Inactive' : 'Active';
      await apiRequest(`/admin/schools/${school.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await queryClient.invalidateQueries({ queryKey: apiKey('/admin/schools') });
      setSuccessMessage(`${school.name} marked ${nextStatus}.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not update school status.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedCode = code.trim();
    const classes: (10 | 12)[] = [];
    if (class10) classes.push(10);
    if (class12) classes.push(12);

    if (trimmedName.length < 2) {
      setFormError('School name must be at least 2 characters.');
      return;
    }
    if (trimmedCode.length < 2) {
      setFormError('School code must be at least 2 characters.');
      return;
    }
    if (classes.length === 0) {
      setFormError('Select at least one class cohort (Class 10 or Class 12).');
      return;
    }

    setSaving(true);
    setFormError(null);
    setSuccessMessage(null);
    try {
      if (editingId) {
        await apiRequest(`/admin/schools/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: trimmedName,
            code: trimmedCode,
            board,
            classes,
            status,
          }),
        });
        setSuccessMessage(`Updated ${trimmedName} (${trimmedCode}).`);
      } else {
        await apiRequest('/admin/schools', {
          method: 'POST',
          body: JSON.stringify({
            name: trimmedName,
            code: trimmedCode,
            board,
            classes,
            status,
          }),
        });
        setSuccessMessage(`Registered ${trimmedName} (${trimmedCode}).`);
      }
      await queryClient.invalidateQueries({ queryKey: apiKey('/admin/schools') });
      setSchoolModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save school.');
    } finally {
      setSaving(false);
    }
  };

  const schoolColumns: DataTableColumn<School>[] = [
    {
      key: 'name',
      header: 'School Name',
      render: (s) => (
        <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
          {s.name}
        </span>
      ),
    },
    {
      key: 'code',
      header: 'Code',
      render: (s) => (
        <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {s.code}
        </span>
      ),
    },
    {
      key: 'board',
      header: 'Board',
      render: (s) => <span className="font-label text-label-md">{s.board}</span>,
    },
    {
      key: 'classes',
      header: 'Classes',
      render: (s) => (
        <span className="font-body text-body-sm">{s.classes.join(', ')}</span>
      ),
    },
    {
      key: 'students',
      header: 'Students',
      render: (s) => (
        <span className="font-mono text-mono-sm tabular-nums">{s.students}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <StatusBadge label={s.status} bordered={s.status === 'Inactive'} />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (s) => (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => startEdit(s)}
            className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
          >
            Edit
          </button>
          <button
            type="button"
            disabled={togglingId === s.id}
            onClick={() => void handleToggleStatus(s)}
            className={`inline-flex items-center gap-1 font-label text-label-md hover:underline cursor-pointer disabled:opacity-50 ${
              s.status === 'Active'
                ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                : 'text-light-success dark:text-dark-success'
            }`}
          >
            {togglingId === s.id && <Spinner size="xs" />}
            <span>{s.status === 'Active' ? 'Deactivate' : 'Activate'}</span>
          </button>
        </div>
      ),
    },
  ];

  return (
    <>
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm lg:gap-gutter-md">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            School Management ({schools.length} of {MAX_SCHOOLS_CAP} Schools Registered)
          </h1>
          <p className="hidden sm:block font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Manage institutional tenants, CBSE board mappings, and active Class 10 &amp; 12 cohorts.
          </p>
        </div>
        <div className="flex items-center gap-gutter-sm shrink-0">
          <button
            type="button"
            onClick={startCreate}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-gutter-xs px-gutter-sm sm:px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 transition-opacity duration-state-change font-label text-label-md sm:text-label-lg whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Register School</span>
          </button>
        </div>
      </div>

      {successMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-success-tint dark:bg-dark-success-tint border border-light-success/40 text-light-on-success-tint dark:text-dark-on-success-tint"
        >
          <div className="flex items-center gap-gutter-sm">
            <CheckCircle2 className="w-4 h-4 text-light-success dark:text-dark-success shrink-0" />
            <span className="font-body text-body-sm">{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            className="font-label text-label-md hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Registered Institutions (Full Width) */}
      <section className="flex flex-col gap-gutter-sm lg:bg-light-surface-container lg:dark:bg-dark-surface-container lg:border lg:border-light-outline lg:dark:border-dark-outline lg:rounded-md lg:p-gutter-md lg:gap-gutter-md">
          <div className="hidden lg:flex items-center justify-between">
            <h2 className="font-headline text-headline-sm">Registered Institutions</h2>
            <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              {remainingSlots} {remainingSlots === 1 ? 'slot' : 'slots'} remaining
            </span>
          </div>

          {/* Tablet/Desktop Table */}
          <div className="hidden md:block">
            {schoolsLoading ? (
              <SkeletonTable rows={5} columns={6} compact />
            ) : (
              <DataTable
                compact
                columns={schoolColumns}
                rows={schools}
                getRowKey={(s) => s.id}
                emptyState="No schools registered yet. Click Register School to add one."
              />
            )}
          </div>

          {/* Mobile Card List (< md) */}
          <div className="md:hidden flex flex-col gap-gutter-sm">
            {schoolsLoading ? (
              <SkeletonList items={3} variant="row" />
            ) : schools.length === 0 ? (
              <div className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md text-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No schools registered yet. Click Register School to add one.
              </div>
            ) : (
              schools.map((s) => (
              <article
                key={s.id}
                className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-xs"
              >
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-title text-title-md">{s.name}</span>
                  <StatusBadge label={s.status} bordered={s.status === 'Inactive'} />
                </div>
                <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {s.code} · {s.board} · Class {s.classes.join(', ')} · {s.students} {s.students === 1 ? 'Student' : 'Students'}
                </span>
                <div className="flex items-center gap-gutter-md pt-gutter-xs border-t border-light-outline dark:border-dark-outline">
                  <button
                    type="button"
                    onClick={() => startEdit(s)}
                    className="font-label text-label-md text-light-accent dark:text-dark-accent cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={togglingId === s.id}
                    onClick={() => void handleToggleStatus(s)}
                    className={`inline-flex items-center gap-1 font-label text-label-md cursor-pointer disabled:opacity-50 ${
                      s.status === 'Active'
                        ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        : 'text-light-success dark:text-dark-success'
                    }`}
                  >
                    {togglingId === s.id && <Spinner size="xs" />}
                    <span>{s.status === 'Active' ? 'Deactivate' : 'Activate'}</span>
                  </button>
                </div>
              </article>
              ))
            )}
          </div>
      </section>

      {/* Register / Edit School Modal */}
      <Modal
        isOpen={schoolModalOpen}
        title={editingId ? 'Edit School' : 'Register School'}
        subtitle={
          editingId
            ? `Slot ${editingIndex + 1} of ${MAX_SCHOOLS_CAP}`
            : schools.length >= MAX_SCHOOLS_CAP
              ? 'Cap Reached'
              : `Slot ${schools.length + 1} of ${MAX_SCHOOLS_CAP}`
        }
        onClose={() => setSchoolModalOpen(false)}
      >

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-error-tint dark:bg-dark-error-tint border border-light-error/40 text-light-on-error-tint dark:text-dark-on-error-tint"
            >
              <AlertCircle className="w-4 h-4 text-light-error dark:text-dark-error mt-0.5 shrink-0" />
              <span className="font-body text-body-sm">{formError}</span>
            </div>
          )}

          <form className="flex flex-col gap-gutter-md" onSubmit={handleSubmit}>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md">School Name</span>
              <input
                ref={nameInputRef}
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="e.g., Modern Vidya Niketan"
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
              />
            </label>

            <div className="grid grid-cols-2 gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md">School Code</span>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="MVN-05"
                  className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
                />
              </label>

              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md">Board</span>
                <CustomSelect
                  value={board}
                  onChange={(v) => setBoard(v as BoardType)}
                  ariaLabel="Board"
                  size="md"
                  options={[
                    { value: 'CBSE', label: 'CBSE' },
                    { value: 'ICSE', label: 'ICSE (Future)' },
                  ]}
                />
              </div>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md">Status</span>
              <CustomSelect
                value={status}
                onChange={(v) => setStatus(v as 'Active' | 'Inactive')}
                ariaLabel="Status"
                size="md"
                options={[
                  { value: 'Active', label: 'Active' },
                  { value: 'Inactive', label: 'Inactive' },
                ]}
              />
            </div>

            <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-md flex flex-col gap-gutter-sm">
              <h3 className="font-title text-title-md">Configure Board &amp; Classes</h3>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Select enabled board examination cohorts for this school.
              </p>
              <div className="flex items-center gap-gutter-lg pt-gutter-xs">
                <label className="inline-flex items-center gap-gutter-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={class10}
                    onChange={(e) => setClass10(e.target.checked)}
                    className="rounded-sm border-light-outline text-light-accent focus:ring-light-accent"
                  />
                  <span className="font-label text-label-lg">Class 10</span>
                </label>
                <label className="inline-flex items-center gap-gutter-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={class12}
                    onChange={(e) => setClass12(e.target.checked)}
                    className="rounded-sm border-light-outline text-light-accent focus:ring-light-accent"
                  />
                  <span className="font-label text-label-lg">Class 12</span>
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">
              <button
                type="button"
                onClick={() => setSchoolModalOpen(false)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-lg hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors duration-state-change cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 transition-opacity duration-state-change font-label text-label-lg cursor-pointer disabled:opacity-60"
              >
                {saving && <Spinner size="xs" />}
                <span>{saving ? 'Saving...' : 'Save School'}</span>
              </button>
            </div>
          </form>
      </Modal>
    </>
  );
};
