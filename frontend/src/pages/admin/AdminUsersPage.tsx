import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Upload, UserPlus } from 'lucide-react';
import { MAX_USERS_CAP } from '../../data/mockData';
import type { School, User, UserRole } from '../../types/academia';
import { DataTable, type DataTableColumn } from '../../components/common/DataTable';
import { FilterBar } from '../../components/common/FilterBar';
import { Modal } from '../../components/common/Modal';
import { StatusBadge } from '../../components/common/StatusBadge';

interface AdminUsersPageProps {
  users: User[];
  schools: School[];
  totalUsersCount: number;
  onSaveUser: (input: {
    id?: string;
    name: string;
    email: string;
    schoolId: string;
    role: UserRole;
    tempPassword?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onToggleUserStatus: (userId: string) => Promise<void>;
  onBulkImportCsv: (
    csvText: string
  ) => Promise<{ ok: boolean; importedCount: number; error?: string }>;
}

const SAMPLE_CSV = `Name,Email,School,Role
Dr. Kavita Rao,k.rao@dpa-cbse.edu.in,Delhi Public Academy,Teacher
Vikram Deshmukh,v.deshmukh@sxh.edu.in,St. Xavier's High School,HOD
Aarav Sharma,aarav.10b@nps.edu.in,National Public School,Student`;

export const AdminUsersPage: React.FC<AdminUsersPageProps> = ({
  users,
  schools,
  totalUsersCount,
  onSaveUser,
  onToggleUserStatus,
  onBulkImportCsv,
}) => {
  const navigate = useNavigate();
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('All 5 Schools');
  const [roleFilter, setRoleFilter] = useState('All Roles');
  const [statusFilter, setStatusFilter] = useState('All');

  // Create / Edit User Form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [assignSchoolId, setAssignSchoolId] = useState(schools[0]?.id ?? '');
  const [assignRole, setAssignRole] = useState<UserRole>('Teacher');
  const [tempPassword, setTempPassword] = useState('TempPass#2026');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Bulk CSV Modal
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q);
    const matchesSchool =
      schoolFilter === 'All 5 Schools' || u.schoolName === schoolFilter;
    const matchesRole = roleFilter === 'All Roles' || u.role === roleFilter;
    const matchesStatus = statusFilter === 'All' || u.status === statusFilter;
    return matchesSearch && matchesSchool && matchesRole && matchesStatus;
  });

  const resetForm = () => {
    setEditingId(null);
    setFullName('');
    setEmail('');
    setAssignSchoolId(schools[0]?.id ?? '');
    setAssignRole('Teacher');
    setTempPassword('TempPass#2026');
    setFormError(null);
    nameInputRef.current?.focus();
  };

  const startEdit = (user: User) => {
    setEditingId(user.id);
    setFullName(user.name);
    setEmail(user.email);
    setAssignSchoolId(user.schoolId);
    setAssignRole(user.role);
    setTempPassword('TempPass#2026');
    setFormError(null);
    nameInputRef.current?.focus();
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await onSaveUser({
      id: editingId ?? undefined,
      name: fullName,
      email,
      schoolId: assignSchoolId,
      role: assignRole,
      tempPassword,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error ?? 'Could not save user.');
      return;
    }

    resetForm();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
        setCsvError(null);
      }
    };
    reader.readAsText(file);
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setImporting(true);
    const res = await onBulkImportCsv(csvText);
    setImporting(false);
    if (!res.ok) {
      setCsvError(res.error ?? 'CSV import failed.');
      return;
    }
    setCsvError(null);
    setCsvModalOpen(false);
  };

  const userColumns: DataTableColumn<User>[] = [
    {
      key: 'name',
      header: 'Name',
      render: (u) => (
        <div className="flex flex-col">
          <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
            {u.name}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {u.email}
          </span>
        </div>
      ),
    },
    {
      key: 'school',
      header: 'School',
      render: (u) => <span className="font-body text-body-sm">{u.schoolName}</span>,
    },
    {
      key: 'role',
      header: 'Role',
      render: (u) => <StatusBadge label={u.role} />,
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) => <StatusBadge label={u.status} />,
    },
    {
      key: 'lastLogin',
      header: 'Last Login',
      render: (u) => (
        <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
          {u.lastLogin}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (u) => (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => startEdit(u)}
            className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => onToggleUserStatus(u.id)}
            className={`font-label text-label-md hover:underline cursor-pointer ${
              u.status === 'Active'
                ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                : 'text-light-success dark:text-dark-success'
            }`}
          >
            {u.status === 'Active' ? 'Suspend' : 'Activate'}
          </button>
        </div>
      ),
    },
  ];

  return (
    <>
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm lg:gap-gutter-md">
        <div className="hidden sm:flex flex-col gap-1">
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
            User Management ({totalUsersCount.toLocaleString()} / {MAX_USERS_CAP.toLocaleString()} Users)
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Provision school-scoped Admin, HOD, Teacher, and Student accounts.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-gutter-sm shrink-0">
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="hidden sm:inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-lg hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors duration-state-change whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Return to Dashboard</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setCsvError(null);
              setCsvModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm sm:px-gutter-md py-gutter-sm rounded bg-light-surface-container sm:bg-light-surface dark:bg-dark-surface-container sm:dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md sm:text-label-lg hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors duration-state-change whitespace-nowrap cursor-pointer"
          >
            <Upload className="hidden sm:block w-[18px] h-[18px]" aria-hidden="true" />
            <span>Bulk Import CSV</span>
          </button>
          <button
            type="button"
            onClick={resetForm}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm sm:px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md sm:text-label-lg hover:opacity-90 transition-opacity duration-state-change whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="hidden sm:block w-[18px] h-[18px]" aria-hidden="true" />
            <span>Create User</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <FilterBar>
        <label className="md:col-span-4 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Search User
          </span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name or email..."
            className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-md py-gutter-sm font-body text-body-sm focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
          />
        </label>

        <label className="md:col-span-3 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Assign School
          </span>
          <select
            value={schoolFilter}
            onChange={(e) => setSchoolFilter(e.target.value)}
            className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
          >
            <option value="All 5 Schools">All 5 Schools</option>
            {schools.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        </label>

        <label className="md:col-span-3 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Assign Role
          </span>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
          >
            <option value="All Roles">All Roles</option>
            <option value="Admin">Admin</option>
            <option value="HOD">HOD</option>
            <option value="Teacher">Teacher</option>
            <option value="Student">Student</option>
          </select>
        </label>

        <label className="md:col-span-2 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Status
          </span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
          >
            <option value="All">All</option>
            <option value="Active">Active</option>
            <option value="Suspended">Suspended</option>
          </select>
        </label>
      </FilterBar>

      {/* Main Split: Users Table (8 cols) + Create/Edit User Card (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md lg:gap-gutter-lg items-start">
        <section className="lg:col-span-8 lg:bg-light-surface-container lg:dark:bg-dark-surface-container lg:border lg:border-light-outline lg:dark:border-dark-outline lg:rounded-md lg:p-gutter-md">
          {/* Desktop / Tablet Table */}
          <div className="hidden md:block">
            <DataTable
              compact
              columns={userColumns}
              rows={filteredUsers}
              getRowKey={(u) => u.id}
              emptyState={
                <div className="flex flex-col items-center gap-gutter-sm py-gutter-md text-center">
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    No users match the active search or filter criteria.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSchoolFilter('All 5 Schools');
                      setRoleFilter('All Roles');
                      setStatusFilter('All');
                    }}
                    className="px-gutter-md py-1.5 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer"
                  >
                    Clear Filters
                  </button>
                </div>
              }
            />
          </div>

          {/* Mobile User Cards (< md) */}
          <div className="md:hidden flex flex-col gap-gutter-sm">
            {filteredUsers.length === 0 ? (
              <div className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md text-center">
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No users match the current filters.
                </p>
              </div>
            ) : (
              filteredUsers.map((u) => (
                <article
                  key={u.id}
                  className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-xs"
                >
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-title text-title-md">{u.name}</span>
                    <StatusBadge label={u.status} />
                  </div>
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {u.email} · {u.role} · {u.schoolName}
                  </span>
                  <div className="flex items-center justify-between pt-gutter-xs border-t border-light-outline dark:border-dark-outline">
                    <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      Last login: {u.lastLogin}
                    </span>
                    <div className="flex gap-gutter-md">
                      <button
                        type="button"
                        onClick={() => startEdit(u)}
                        className="font-label text-label-md text-light-accent dark:text-dark-accent cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleUserStatus(u.id)}
                        className={`font-label text-label-md cursor-pointer ${
                          u.status === 'Active'
                            ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                            : 'text-light-success dark:text-dark-success'
                        }`}
                      >
                        {u.status === 'Active' ? 'Suspend' : 'Activate'}
                      </button>
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>

        {/* Right Card: Create / Edit User */}
        <section className="lg:col-span-4 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md">
          <header className="flex items-center justify-between border-b border-light-outline dark:border-dark-outline pb-gutter-sm">
            <h2 className="font-headline text-headline-sm">
              {editingId ? 'Edit User' : 'Create / Edit User'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
              >
                New User
              </button>
            )}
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

          <form className="flex flex-col gap-gutter-md" onSubmit={handleSaveUser}>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Full Name</span>
              <input
                ref={nameInputRef}
                type="text"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="e.g., Dr. Kavita Rao"
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-md py-gutter-sm font-body text-body-sm focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Email Address</span>
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="k.rao@dpa-cbse.edu.in"
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-md py-gutter-sm font-body text-body-sm focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Assign School</span>
              <select
                value={assignSchoolId}
                onChange={(e) => setAssignSchoolId(e.target.value)}
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
              >
                {schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Assign Role</span>
              <select
                value={assignRole}
                onChange={(e) => setAssignRole(e.target.value as UserRole)}
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
              >
                <option value="Teacher">Teacher</option>
                <option value="HOD">HOD</option>
                <option value="Student">Student</option>
                <option value="Admin">Admin</option>
              </select>
            </label>

            {!editingId && (
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md">Temporary Password</span>
                <input
                  type="password"
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-md py-gutter-sm font-mono text-mono-sm focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
                />
              </label>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 transition-opacity duration-state-change cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save User'}
            </button>
          </form>
        </section>
      </div>

      {/* Bulk Import CSV Modal */}
      <Modal
        isOpen={csvModalOpen}
        title="Bulk Import CSV Roster"
        subtitle="Format: Name,Email,School,Role (one account per line)"
        onClose={() => setCsvModalOpen(false)}
      >
        <form onSubmit={handleBulkImport} className="flex flex-col gap-gutter-md">
          {csvError && (
            <div
              role="alert"
              className="flex items-start gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-error-tint dark:bg-dark-error-tint border border-light-error/40 text-light-on-error-tint dark:text-dark-on-error-tint"
            >
              <AlertCircle className="w-4 h-4 text-light-error dark:text-dark-error mt-0.5 shrink-0" />
              <span className="font-body text-body-sm">{csvError}</span>
            </div>
          )}

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Upload .csv File (optional)</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileUpload}
              className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">CSV Roster Payload</span>
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                if (csvError) setCsvError(null);
              }}
              className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-gutter-sm font-mono text-mono-sm focus:outline-none focus:border-light-accent"
            />
          </label>

          <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">
            <button
              type="button"
              onClick={() => setCsvModalOpen(false)}
              className="px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={importing}
              className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer disabled:opacity-60"
            >
              {importing ? 'Importing...' : 'Import Accounts'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
};
