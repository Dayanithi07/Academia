import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi, apiKey } from '../../lib/useApi';
import { useSessionState } from '../../lib/useSessionState';
import { apiRequest, getAccessToken } from '../../services/apiClient';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ChevronDown, Upload, UserCheck, UserPlus } from 'lucide-react';
import { MAX_USERS_CAP } from '../../constants/academia';
import type { School, User, UserRole } from '../../types/academia';
import { DataTable, type DataTableColumn } from '../../components/common/DataTable';
import { CustomSelect } from '../../components/common/CustomSelect';
import { FilterBar } from '../../components/common/FilterBar';
import { SkeletonList, SkeletonTable, Spinner } from '../../components/common/Loader';
import { Modal } from '../../components/common/Modal';
import { StatusBadge } from '../../components/common/StatusBadge';

interface AdminUsersPageProps {
  users: User[];
  schools: School[];
  totalUsersCount: number;
}

const SAMPLE_CSV = `Name,Email,School,Role
Dr. Kavita Rao,k.rao@dpa-cbse.edu.in,Delhi Public Academy,Teacher
Vikram Deshmukh,v.deshmukh@sxh.edu.in,St. Xavier's High School,HOD
Aarav Sharma,aarav.10b@nps.edu.in,National Public School,Student`;

interface ApiUserRow {
  id: string;
  name: string;
  email: string;
  school_id: string;
  school_name: string;
  role: UserRole;
  class_level?: number | null;
  section?: string | null;
  subject?: string | null;
  status: 'Active' | 'Suspended';
  last_login_at?: string | null;
}

function formatLastLogin(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getCurrentUserIdFromToken(): string | null {
  try {
    const token = getAccessToken();
    if (!token) return null;
    const payload = JSON.parse(atob((token.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/'))) as {
      sub?: string;
    };
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

export const AdminUsersPage: React.FC<AdminUsersPageProps> = ({
  users,
  schools: propSchools,
  totalUsersCount: _totalUsersCount,
}) => {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const currentUserId = getCurrentUserIdFromToken();
  const { data: liveSchools } = useApi<School[]>('/admin/schools');
  const schools = liveSchools ?? propSchools;

  // Filters
  const [searchQuery, setSearchQuery] = useSessionState('admin_users.search', '');
  const [schoolFilter, setSchoolFilter] = useSessionState('admin_users.schoolFilter', 'All Schools');
  const [roleFilter, setRoleFilter] = useSessionState('admin_users.roleFilter', 'All Roles');
  const [statusFilter, setStatusFilter] = useSessionState('admin_users.statusFilter', 'All');

  // Create / Edit User Form
  const [editingId, setEditingId] = useSessionState<string | null>('admin_users.editingId', null);
  const [fullName, setFullName] = useSessionState('admin_users.fullName', '');
  const [email, setEmail] = useSessionState('admin_users.email', '');
  const [assignSchoolId, setAssignSchoolId] = useSessionState('admin_users.assignSchoolId', schools[0]?.id ?? '');
  const [assignRole, setAssignRole] = useSessionState<UserRole>('admin_users.assignRole', 'Teacher');
  const [assignClassLevel, setAssignClassLevel] = useSessionState<string>('admin_users.assignClassLevel', '12');
  const [assignSection, setAssignSection] = useSessionState<string>('admin_users.assignSection', 'A');
  const [assignSubject, setAssignSubject] = useSessionState<string>('admin_users.assignSubject', 'Physics');
  const [tempPassword, setTempPassword] = useState('TempPass#2026');
  const [formError, setFormError] = useState<string | null>(null);
  const [userModalOpen, setUserModalOpen] = useSessionState('admin_users.modalOpen', false);
  const [saving, setSaving] = useState(false);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [approvalsError, setApprovalsError] = useState<string | null>(null);

  // Bulk CSV Modal
  const [csvModalOpen, setCsvModalOpen] = useSessionState('admin_users.csvModalOpen', false);
  const [csvText, setCsvText] = useSessionState('admin_users.csvText', '');
  const [csvError, setCsvError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const { data: liveUsers, isLoading: usersLoading } = useApi<ApiUserRow[]>('/admin/users');

  useEffect(() => {
    if (!editingId && !assignSchoolId && schools.length > 0) {
      setAssignSchoolId(schools[0].id);
    }
  }, [editingId, assignSchoolId, schools]);

  const schoolNameById = new Map(schools.map((s) => [s.id, s.name]));

  const effectiveUsers: User[] = liveUsers
    ? liveUsers.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        schoolId: u.school_id,
        schoolName: schoolNameById.get(u.school_id) ?? u.school_name,
        role: u.role,
        classLevel: u.class_level ?? null,
        section: u.section ?? null,
        subject: u.subject ?? null,
        status: u.status,
        lastLogin: formatLastLogin(u.last_login_at),
      }))
    : users;

  const filteredUsers = effectiveUsers.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q);
    const matchesSchool =
      schoolFilter === 'All Schools' || u.schoolName === schoolFilter;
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
    setAssignClassLevel('12');
    setAssignSection('A');
    setAssignSubject('Physics');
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
    setAssignClassLevel(user.classLevel ? String(user.classLevel) : '12');
    setAssignSection(user.section ?? 'A');
    setAssignSubject(user.subject ?? 'Physics');
    setTempPassword('TempPass#2026');
    setFormError(null);
    setUserModalOpen(true);
    nameInputRef.current?.focus();
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim()) {
      setFormError('Full name and email address are required.');
      return;
    }
    if (!assignSchoolId) {
      setFormError('Please select a school.');
      return;
    }
    setSaving(true);
    setFormError(null);
    setSuccessMessage(null);
    try {
      const profilePayload =
        assignRole === 'Student'
          ? { class_level: Number(assignClassLevel) || 12, section: assignSection || 'A', subject: null }
          : assignRole === 'Teacher' || assignRole === 'HOD'
          ? { class_level: Number(assignClassLevel) || 12, section: null, subject: assignSubject || 'Physics' }
          : { class_level: null, section: null, subject: null };
      if (editingId) {
        const updated = await apiRequest<ApiUserRow>(`/admin/users/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: fullName.trim(),
            email: email.trim(),
            school_id: assignSchoolId,
            role: assignRole,
            ...profilePayload,
          }),
        });
        queryClient.setQueryData<ApiUserRow[]>(apiKey('/admin/users'), (prev) =>
          prev ? prev.map((u) => (u.id === updated.id ? updated : u)) : prev
        );
        setSuccessMessage(`Updated ${fullName.trim()} (${assignRole}).`);
      } else {
        const created = await apiRequest<ApiUserRow>('/admin/users', {
          method: 'POST',
          body: JSON.stringify({
            name: fullName.trim(),
            email: email.trim(),
            school_id: assignSchoolId,
            role: assignRole,
            ...profilePayload,
            password: tempPassword,
          }),
        });
        queryClient.setQueryData<ApiUserRow[]>(apiKey('/admin/users'), (prev) =>
          prev ? [created, ...prev] : [created]
        );
        setSuccessMessage(`Created ${fullName.trim()} (${assignRole}).`);
      }
      await queryClient.invalidateQueries({ queryKey: apiKey('/admin/users') });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'registration-requests'] });
      setUserModalOpen(false);
      resetForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save user.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (user: User) => {
    setTogglingUserId(user.id);
    setSuccessMessage(null);
    try {
      const nextStatus = user.status === 'Active' ? 'Suspended' : 'Active';
      const updated = await apiRequest<ApiUserRow>(`/admin/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      queryClient.setQueryData<ApiUserRow[]>(apiKey('/admin/users'), (prev) =>
        prev ? prev.map((u) => (u.id === updated.id ? updated : u)) : prev
      );
      await queryClient.invalidateQueries({ queryKey: apiKey('/admin/users') });
      setSuccessMessage(`${user.name} is now ${nextStatus}.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not update user status.');
    } finally {
      setTogglingUserId(null);
    }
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
    if (!csvText.trim()) {
      setCsvError('Paste CSV rows or upload a .csv file before importing.');
      return;
    }
    setImporting(true);
    setCsvError(null);
    try {
      const res = await apiRequest<{ imported_count: number }>('/admin/users/bulk-import', {
        method: 'POST',
        body: JSON.stringify({ csv_text: csvText }),
      });
      await queryClient.invalidateQueries({ queryKey: apiKey('/admin/users') });
      setCsvModalOpen(false);
      setSuccessMessage(
        `Imported ${res.imported_count} ${res.imported_count === 1 ? 'account' : 'accounts'} from CSV.`
      );
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : 'CSV import failed.');
    } finally {
      setImporting(false);
    }
  };

  const userColumns: DataTableColumn<User>[] = [
    {
      key: 'name',
      header: 'Name',
      render: (u) => (
        <div className="flex flex-col">
          <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface inline-flex items-center gap-1.5">
            <span>{u.name}</span>
            {currentUserId && u.id === currentUserId && (
              <span className="px-1.5 py-0.5 rounded bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint font-label text-label-sm">
                You
              </span>
            )}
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
            disabled={togglingUserId === u.id || (Boolean(currentUserId) && u.id === currentUserId)}
            title={
              currentUserId && u.id === currentUserId
                ? 'You cannot suspend your own account'
                : undefined
            }
            onClick={() => void handleToggleStatus(u)}
            className={`inline-flex items-center gap-1 font-label text-label-md hover:underline cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:no-underline ${
              u.status === 'Active'
                ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                : 'text-light-success dark:text-dark-success'
            }`}
          >
            {togglingUserId === u.id && <Spinner size="xs" />}
            <span>{u.status === 'Active' ? 'Suspend' : 'Activate'}</span>
          </button>
        </div>
      ),
    },
  ];

  const { data: pendingRequests = [], isLoading: requestsLoading } = useQuery({
    queryKey: ['admin', 'registration-requests'],
    queryFn: () =>
      apiRequest<
        {
          id: string;
          email: string;
          role: UserRole;
          name: string;
          roll_no?: string | null;
          class_grade: number;
          school_id?: string | null;
          created_at?: string;
          status: string;
        }[]
      >('/admin/registration-requests'),
  });

  const updateRequestRoleMutation = useMutation({
    mutationFn: ({ id, role }: { id: string; role: UserRole }) =>
      apiRequest(`/admin/registration-requests/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }),
    onSuccess: () => {
      setApprovalsError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'registration-requests'] });
      void queryClient.invalidateQueries({ queryKey: apiKey('/admin/users') });
    },
    onError: (err) => {
      setApprovalsError(err instanceof Error ? err.message : 'Could not update request role.');
    },
  });

  const decideMutation = useMutation({
    mutationFn: ({
      id,
      decision,
      role,
    }: {
      id: string;
      decision: 'Approved' | 'Rejected';
      role?: UserRole;
    }) =>
      apiRequest(`/admin/registration-requests/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, role }),
      }),
    onSuccess: () => {
      setApprovalsError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'registration-requests'] });
      void queryClient.invalidateQueries({ queryKey: apiKey('/admin/users') });
    },
    onError: (err) => {
      setApprovalsError(err instanceof Error ? err.message : 'Could not process decision.');
    },
  });

  const [showApprovalsModal, setShowApprovalsModal] = useState(false);
  const [expandedReqId, setExpandedReqId] = useState<string | null>(null);

  const pendingOnly = pendingRequests.filter((r) => r.status === 'Pending');

  return (
    <>
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between flex-wrap gap-gutter-sm lg:gap-gutter-md min-w-0">
        <div className="hidden sm:flex flex-col gap-1">
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
            User Management ({effectiveUsers.length.toLocaleString()} / {MAX_USERS_CAP.toLocaleString()} Users)
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Provision school-scoped Admin, HOD, Teacher, and Student accounts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => setShowApprovalsModal(true)}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm sm:px-gutter-md py-gutter-sm rounded bg-light-surface-container sm:bg-light-surface dark:bg-dark-surface-container sm:dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md sm:text-label-lg hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors duration-state-change whitespace-nowrap cursor-pointer"
          >
            <UserCheck className="hidden sm:block w-[18px] h-[18px]" aria-hidden="true" />
            <span>Approvals ({pendingOnly.length})</span>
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
            onClick={() => {
              resetForm();
              setUserModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-sm sm:px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md sm:text-label-lg hover:opacity-90 transition-opacity duration-state-change whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="hidden sm:block w-[18px] h-[18px]" aria-hidden="true" />
            <span>Create User</span>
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

        <div className="md:col-span-3 flex flex-col gap-1">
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

        <div className="md:col-span-3 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Role
          </span>
          <CustomSelect
            value={roleFilter}
            onChange={setRoleFilter}
            ariaLabel="Filter by role"
            options={[
              { value: 'All Roles', label: 'All Roles' },
              { value: 'Admin', label: 'Admin' },
              { value: 'HOD', label: 'HOD' },
              { value: 'Teacher', label: 'Teacher' },
              { value: 'Student', label: 'Student' },
            ]}
          />
        </div>

        <div className="md:col-span-2 flex flex-col gap-1">
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Status
          </span>
          <CustomSelect
            value={statusFilter}
            onChange={setStatusFilter}
            ariaLabel="Filter by status"
            options={[
              { value: 'All', label: 'All' },
              { value: 'Active', label: 'Active' },
              { value: 'Suspended', label: 'Suspended' },
            ]}
          />
        </div>
      </FilterBar>

      {/* Users Table (Full Width) */}
      <section className="lg:bg-light-surface-container lg:dark:bg-dark-surface-container lg:border lg:border-light-outline lg:dark:border-dark-outline lg:rounded-md lg:p-gutter-md">
          {/* Desktop / Tablet Table */}
          <div className="hidden md:block">
            {usersLoading ? (
              <SkeletonTable rows={6} columns={5} compact />
            ) : (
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
                        setSchoolFilter('All Schools');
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
            )}
          </div>

          {/* Mobile User Cards (< md) */}
          <div className="md:hidden flex flex-col gap-gutter-sm">
            {usersLoading ? (
              <SkeletonList items={4} variant="row" />
            ) : filteredUsers.length === 0 ? (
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
                        disabled={togglingUserId === u.id}
                        onClick={() => void handleToggleStatus(u)}
                        className={`inline-flex items-center gap-1 font-label text-label-md cursor-pointer disabled:opacity-50 ${
                          u.status === 'Active'
                            ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                            : 'text-light-success dark:text-dark-success'
                        }`}
                      >
                        {togglingUserId === u.id && <Spinner size="xs" />}
                        <span>{u.status === 'Active' ? 'Suspend' : 'Activate'}</span>
                      </button>
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>
      </section>

      {/* Create / Edit User Modal */}
      <Modal
        isOpen={userModalOpen}
        title={editingId ? 'Edit User' : 'Create User'}
        onClose={() => setUserModalOpen(false)}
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
              <CustomSelect
                value={assignSchoolId}
                onChange={setAssignSchoolId}
                placeholder={schools.length === 0 ? 'No schools available' : 'Select school'}
                options={[
                  { value: '', label: schools.length === 0 ? 'No schools available' : 'Select school' },
                  ...schools.map((s) => ({ value: s.id, label: s.name })),
                ]}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Assign Role</span>
              <CustomSelect
                value={assignRole}
                onChange={(v) => setAssignRole(v as UserRole)}
                options={[
                  { value: 'Teacher', label: 'Teacher' },
                  { value: 'HOD', label: 'HOD' },
                  { value: 'Student', label: 'Student' },
                  { value: 'Admin', label: 'Admin' },
                ]}
              />
            </label>

            {assignRole === 'Student' && (
              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md">Class</span>
                  <CustomSelect
                    value={assignClassLevel}
                    onChange={setAssignClassLevel}
                    options={[
                      { value: '10', label: 'Class 10' },
                      { value: '12', label: 'Class 12' },
                    ]}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md">Section</span>
                  <CustomSelect
                    value={assignSection}
                    onChange={setAssignSection}
                    options={[
                      { value: 'A', label: 'Section A' },
                      { value: 'B', label: 'Section B' },
                      { value: 'C', label: 'Section C' },
                    ]}
                  />
                </label>
              </div>
            )}

            {(assignRole === 'Teacher' || assignRole === 'HOD') && (
              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md">Primary Subject</span>
                  <CustomSelect
                    value={assignSubject}
                    onChange={setAssignSubject}
                    options={[
                      { value: 'Physics', label: 'Physics' },
                      { value: 'Chemistry', label: 'Chemistry' },
                      { value: 'Mathematics', label: 'Mathematics' },
                      { value: 'Biology', label: 'Biology' },
                      { value: 'Science', label: 'Science' },
                      { value: 'English', label: 'English' },
                      { value: 'Social Science', label: 'Social Science' },
                    ]}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md">Primary Class</span>
                  <CustomSelect
                    value={assignClassLevel}
                    onChange={setAssignClassLevel}
                    options={[
                      { value: '10', label: 'Class 10' },
                      { value: '12', label: 'Class 12' },
                    ]}
                  />
                </label>
              </div>
            )}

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
              className="w-full inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 transition-opacity duration-state-change cursor-pointer disabled:opacity-60"
            >
              {saving && <Spinner size="xs" />}
              <span>{saving ? 'Saving...' : 'Save User'}</span>
            </button>
          </form>
      </Modal>

      {/* Pending Registration Approvals Modal */}
      <Modal
        isOpen={showApprovalsModal}
        title={`Pending Registration Approvals (${pendingOnly.length})`}
        subtitle="Review details, adjust assigned role if needed, and approve or reject."
        onClose={() => setShowApprovalsModal(false)}
      >
        {approvalsError && (
          <div
            role="alert"
            className="flex items-start gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-error-tint dark:bg-dark-error-tint border border-light-error/40 text-light-on-error-tint dark:text-dark-on-error-tint mb-2"
          >
            <AlertCircle className="w-4 h-4 text-light-error dark:text-dark-error mt-0.5 shrink-0" />
            <span className="font-body text-body-sm">{approvalsError}</span>
          </div>
        )}
        {requestsLoading ? (
          <SkeletonList items={3} variant="row" />
        ) : pendingOnly.length === 0 ? (
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-4 text-center">
            No pending registration requests.
          </p>
        ) : (
          <div className="flex flex-col gap-2 max-h-[60vh] overflow-y-auto pr-1">
            {pendingOnly.map((req) => {
              const isExpanded = expandedReqId === req.id;
              const reqSchoolName =
                schools.find((s) => s.id === req.school_id)?.name ?? req.school_id ?? '—';
              return (
                <div
                  key={req.id}
                  className="rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedReqId(isExpanded ? null : req.id)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors cursor-pointer"
                  >
                    <span className="font-body text-body-sm font-medium text-light-on-surface dark:text-dark-on-surface truncate">
                      {req.name} ({req.email})
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusBadge label={req.role} />
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 text-light-on-surface-variant dark:text-dark-on-surface-variant transition-transform duration-200 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </button>
                  <div
                    className={`grid transition-all duration-200 ease-out ${
                      isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="px-3 pb-3 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low flex flex-col gap-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-body-sm">
                          <div>
                            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Class: </span>
                            <span className="font-medium text-light-on-surface dark:text-dark-on-surface">{req.class_grade}</span>
                          </div>
                          {req.roll_no && (
                            <div>
                              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Roll No: </span>
                              <span className="font-medium text-light-on-surface dark:text-dark-on-surface">{req.roll_no}</span>
                            </div>
                          )}
                          <div className="break-all">
                            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">School: </span>
                            <span className="font-medium text-light-on-surface dark:text-dark-on-surface">{reqSchoolName}</span>
                          </div>
                          <div>
                            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Submitted: </span>
                            <span className="font-medium text-light-on-surface dark:text-dark-on-surface">
                              {req.created_at ? new Date(req.created_at).toLocaleDateString() : '—'}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                              Role:
                            </span>
                            <div className="w-36">
                              <CustomSelect
                                value={req.role}
                                disabled={updateRequestRoleMutation.isPending}
                                ariaLabel={`Assign role for ${req.name}`}
                                onChange={(nextRole) =>
                                  updateRequestRoleMutation.mutate({
                                    id: req.id,
                                    role: nextRole as UserRole,
                                  })
                                }
                                options={[
                                  { value: 'Student', label: 'Student' },
                                  { value: 'Teacher', label: 'Teacher' },
                                  { value: 'HOD', label: 'HOD' },
                                  { value: 'Admin', label: 'Admin' },
                                ]}
                              />
                            </div>
                            {updateRequestRoleMutation.isPending && <Spinner size="xs" />}
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={decideMutation.isPending || updateRequestRoleMutation.isPending}
                              onClick={() =>
                                decideMutation.mutate({
                                  id: req.id,
                                  decision: 'Approved',
                                  role: req.role,
                                })
                              }
                              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                            >
                              {decideMutation.isPending && <Spinner size="xs" />}
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={decideMutation.isPending || updateRequestRoleMutation.isPending}
                              onClick={() =>
                                decideMutation.mutate({ id: req.id, decision: 'Rejected' })
                              }
                              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-md border border-red-300 dark:border-red-700 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 cursor-pointer"
                            >
                              {decideMutation.isPending && <Spinner size="xs" />}
                              <span>Reject</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Modal>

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
              className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant file:mr-3 file:rounded-md file:border file:border-light-outline file:bg-light-surface file:px-3 file:py-1.5 file:text-xs file:font-medium"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">CSV Roster Data</span>
            <textarea
              rows={6}
              value={csvText}
              placeholder={SAMPLE_CSV}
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
              className="inline-flex items-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer disabled:opacity-60"
            >
              {importing && <Spinner size="xs" />}
              <span>{importing ? 'Importing...' : 'Import Accounts'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
};
