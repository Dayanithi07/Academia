import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Plus } from 'lucide-react';
import { MAX_SCHOOLS_CAP } from '../../data/mockData';
import type { BoardType, School } from '../../types/academia';
import { DataTable, type DataTableColumn } from '../../components/common/DataTable';
import { StatusBadge } from '../../components/common/StatusBadge';

interface AdminSchoolsPageProps {
  schools: School[];
  onSaveSchool: (input: {
    id?: string;
    name: string;
    code: string;
    board: BoardType;
    classes: (10 | 12)[];
  }) => Promise<{ ok: boolean; error?: string }>;
  onToggleSchoolStatus: (schoolId: string) => Promise<void>;
}

export const AdminSchoolsPage: React.FC<AdminSchoolsPageProps> = ({
  schools,
  onSaveSchool,
  onToggleSchoolStatus,
}) => {
  const navigate = useNavigate();
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [board, setBoard] = useState<BoardType>('CBSE');
  const [class10, setClass10] = useState(true);
  const [class12, setClass12] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const remainingSlots = Math.max(0, MAX_SCHOOLS_CAP - schools.length);
  const editingIndex = editingId
    ? schools.findIndex((s) => s.id === editingId)
    : -1;

  const startCreate = () => {
    setEditingId(null);
    setName('');
    setCode('');
    setBoard('CBSE');
    setClass10(true);
    setClass12(true);
    setFormError(null);
    nameInputRef.current?.focus();
  };

  const startEdit = (school: School) => {
    setEditingId(school.id);
    setName(school.name);
    setCode(school.code);
    setBoard(school.board);
    setClass10(school.classes.includes(10));
    setClass12(school.classes.includes(12));
    setFormError(null);
    nameInputRef.current?.focus();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const classes: (10 | 12)[] = [];
    if (class10) classes.push(10);
    if (class12) classes.push(12);

    setSaving(true);
    const res = await onSaveSchool({
      id: editingId ?? undefined,
      name,
      code,
      board,
      classes,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error ?? 'Could not save school.');
      return;
    }

    startCreate();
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
            onClick={() => onToggleSchoolStatus(s.id)}
            className={`font-label text-label-md hover:underline cursor-pointer ${
              s.status === 'Active'
                ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                : 'text-light-success dark:text-dark-success'
            }`}
          >
            {s.status === 'Active' ? 'Deactivate' : 'Activate'}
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
            onClick={() => navigate('/admin')}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-gutter-xs px-gutter-sm sm:px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors duration-state-change font-label text-label-md sm:text-label-lg whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Return to Dashboard</span>
          </button>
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

      {/* 2-Column Layout: 60% Left Table / 40% Right Drawer Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md lg:gap-gutter-lg items-start">
        {/* Left (7 cols on lg): Registered Institutions */}
        <section className="lg:col-span-7 flex flex-col gap-gutter-sm lg:bg-light-surface-container lg:dark:bg-dark-surface-container lg:border lg:border-light-outline lg:dark:border-dark-outline lg:rounded-md lg:p-gutter-md lg:gap-gutter-md">
          <div className="hidden lg:flex items-center justify-between">
            <h2 className="font-headline text-headline-sm">Registered Institutions</h2>
            <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              {remainingSlots} {remainingSlots === 1 ? 'slot' : 'slots'} remaining
            </span>
          </div>

          {/* Tablet/Desktop Table */}
          <div className="hidden md:block">
            <DataTable
              compact
              columns={schoolColumns}
              rows={schools}
              getRowKey={(s) => s.id}
            />
          </div>

          {/* Mobile Card List (< md) */}
          <div className="md:hidden flex flex-col gap-gutter-sm">
            {schools.map((s) => (
              <article
                key={s.id}
                className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-xs"
              >
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-title text-title-md">{s.name}</span>
                  <StatusBadge label={s.status} bordered={s.status === 'Inactive'} />
                </div>
                <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {s.code} · {s.board} · Class {s.classes.join(', ')} · {s.students} Students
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
                    onClick={() => onToggleSchoolStatus(s.id)}
                    className={`font-label text-label-md cursor-pointer ${
                      s.status === 'Active'
                        ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        : 'text-light-success dark:text-dark-success'
                    }`}
                  >
                    {s.status === 'Active' ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Right (5 cols on lg): Register / Configure School Drawer Card */}
        <section className="lg:col-span-5 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md">
          <header className="flex items-center justify-between border-b border-light-outline dark:border-dark-outline pb-gutter-sm">
            <h2 className="font-headline text-headline-sm">
              {editingId ? 'Configure School' : 'Register / Configure School'}
            </h2>
            <span className="font-mono text-mono-sm text-light-accent dark:text-dark-accent tabular-nums">
              {editingId
                ? `Slot ${editingIndex + 1} of ${MAX_SCHOOLS_CAP}`
                : schools.length >= MAX_SCHOOLS_CAP
                  ? 'Cap Reached'
                  : `Slot ${schools.length + 1} of ${MAX_SCHOOLS_CAP}`}
            </span>
          </header>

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

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md">Board</span>
                <select
                  value={board}
                  onChange={(e) => setBoard(e.target.value as BoardType)}
                  className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
                >
                  <option value="CBSE">CBSE</option>
                  <option value="ICSE">ICSE (Future)</option>
                </select>
              </label>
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
                onClick={startCreate}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-lg hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors duration-state-change cursor-pointer"
              >
                Reset
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 transition-opacity duration-state-change font-label text-label-lg cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save School'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </>
  );
};
