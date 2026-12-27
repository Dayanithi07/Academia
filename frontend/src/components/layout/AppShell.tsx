import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { prefetchRoute } from '../../lib/prefetch';
import { useApi } from '../../lib/useApi';
import { getUserName, getUserProfile } from '../../services/apiClient';
import { type ApiDuplicate, type ApiPaper, toDuplicatePair } from '../../services/schoolApi';
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  ClipboardCheck,
  ClipboardList,
  FileCheck2,
  FileSpreadsheet,
  FileUp,
  FolderKanban,
  GitCompare,
  GraduationCap,
  LayoutDashboard,
  Library,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import type {
  AuditLogEntry,
  BankQuestionItem,
  DuplicatePair,
  HodSubmission,
  NotificationItem,
  School,
  TeacherExamRecord,
  TeacherPaperRecord,
  TopicGapRecord,
  User,
} from '../../types/academia';
import { StatusBadge } from '../common/StatusBadge';

export type PortalType = 'Admin' | 'HOD' | 'Teacher' | 'Student';

interface AppShellProps {
  children: React.ReactNode;
  portal?: PortalType;
  pageTitle: string;
  mobileSubtitle?: string;
  searchPlaceholder?: string;
  showSearch?: boolean;
  showNotifications?: boolean;
  showProfileName?: boolean;
  hideMobileThemeToggle?: boolean;
  desktopHeaderAction?: {
    label: string;
    onClick: () => void;
  };
  mobileHeaderAction?: {
    label: string;
    onClick: () => void;
    variant?: 'secondary' | 'primary';
  };
  mobileHeaderBadge?: string;
  pendingTakedownsCount: number;
  pendingSubmissionsCount?: number;
  pendingDuplicatesCount?: number;
  pendingScriptsCount?: number;
  activeStudentExamsCount?: number;
  isDark: boolean;
  onToggleTheme: () => void;
  onLogout: () => void;
  userEmail: string;
  schools: School[];
  users: User[];
  auditLogs: AuditLogEntry[];
  hodSubmissions?: HodSubmission[];
  duplicatePairs?: DuplicatePair[];
  topicGaps?: TopicGapRecord[];
  teacherPapers?: TeacherPaperRecord[];
  bankQuestions?: BankQuestionItem[];
  teacherExams?: TeacherExamRecord[];
  notifications: NotificationItem[];
  /** Shown under the student's name/portal, for example "School · CBSE · Class 12". */
  studentLabel?: string;
  onMarkAllRead: () => void;
}

const ADMIN_NAV_ITEMS = [
  { path: '/admin', label: 'Admin Dashboard', Icon: LayoutDashboard },
  { path: '/admin/schools', label: 'School Management', Icon: Building2 },
  { path: '/admin/users', label: 'User Management', Icon: Users },
  { path: '/admin/content', label: 'Content & Grants', Icon: FolderKanban },
  { path: '/admin/monitoring', label: 'Platform Monitoring', Icon: Activity },
];

const HOD_NAV_ITEMS = [
  { path: '/hod', label: 'HOD Dashboard', Icon: LayoutDashboard },
  { path: '/hod/submissions', label: 'Approved Submissions', Icon: ClipboardList },
  { path: '/hod/duplicates', label: 'Duplicate Review', Icon: GitCompare },
  { path: '/hod/reports', label: 'Academic Reports', Icon: BarChart3 },
  { path: '/hod/syllabus', label: 'Syllabus Manager', Icon: Library },
];

const TEACHER_NAV_ITEMS = [
  { path: '/teacher', label: 'Teacher Dashboard', Icon: LayoutDashboard },
  { path: '/teacher/upload', label: 'Upload Paper', Icon: FileUp },
  { path: '/teacher/bank', label: 'Question Bank', Icon: Library },
  { path: '/teacher/workspace', label: 'Shared Workspace', Icon: Users },
  { path: '/teacher/exams/new', label: 'Create Examination', Icon: FileSpreadsheet },
  {
    path: '/teacher/evaluate',
    label: 'Evaluate Scripts',
    Icon: ClipboardCheck,
  },
];

const STUDENT_NAV_ITEMS = [
  { path: '/student', label: 'Student Dashboard', Icon: LayoutDashboard },
  { path: '/student/exams', label: 'Assigned Exams', Icon: ClipboardList },
  { path: '/student/results', label: 'Results & History', Icon: FileCheck2 },
  { path: '/student/bank', label: 'Question Bank', Icon: Library },
  { path: '/student/performance', label: 'Performance & AI', Icon: TrendingUp },
];

export const AppShell: React.FC<AppShellProps> = ({
  children,
  portal = 'Admin',
  pageTitle,
  mobileSubtitle,
  searchPlaceholder,
  showSearch = true,
  showNotifications = true,
  showProfileName = false,
  hideMobileThemeToggle = false,
  desktopHeaderAction,
  mobileHeaderAction,
  mobileHeaderBadge,
  pendingTakedownsCount,
  pendingSubmissionsCount = 0,
  pendingDuplicatesCount = 0,
  pendingScriptsCount = 0,
  activeStudentExamsCount = 0,
  isDark,
  onToggleTheme,
  onLogout,
  userEmail,
  schools,
  users,
  auditLogs,
  hodSubmissions = [],
  duplicatePairs = [],
  topicGaps = [],
  teacherPapers = [],
  bankQuestions = [],
  teacherExams = [],
  notifications,
  studentLabel = '',
  onMarkAllRead,
}) => {
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const isHod = portal === 'HOD';
  const isTeacher = portal === 'Teacher';
  const isStudent = portal === 'Student';
  const navItems = isStudent
    ? STUDENT_NAV_ITEMS
    : isTeacher
      ? TEACHER_NAV_ITEMS
      : isHod
        ? HOD_NAV_ITEMS
        : ADMIN_NAV_ITEMS;
  const homeRoute = isStudent
    ? '/student'
    : isTeacher
      ? '/teacher'
      : isHod
        ? '/hod'
        : '/admin';
  const profileSchool = getUserProfile().schoolName;
  const schoolSubtitle =
    isHod || isTeacher
      ? `${profileSchool || "St. Xavier's High School"} · CBSE`
      : isStudent
        ? studentLabel
        : '';
  const mobileSchoolLabel = isStudent
    ? (studentLabel || 'Academia')
    : isHod || isTeacher
      ? (profileSchool || "St. Xavier's High School")
      : 'Academia';
  const resolvedMobileSubtitle =
    mobileSubtitle ??
    (isStudent
      ? (studentLabel ? `Academia · ${studentLabel}` : 'Academia')
      : isTeacher || isHod
        ? `Academia · ${profileSchool || "St. Xavier's"}`
        : 'Academia · Admin');
  const resolvedSearchPlaceholder =
    searchPlaceholder ??
    (isTeacher
      ? 'Search papers, question bank, exams...'
      : isHod
        ? 'Search papers, teachers, topics...'
        : 'Search schools, users, audit IDs...');
  const roleLabel = isStudent
    ? 'Student'
    : isTeacher
      ? 'Teacher'
      : isHod
        ? 'Head of Department'
        : 'Platform Admin';
  const profileName = getUserName() || userEmail || roleLabel;
  const strippedProfileName = profileName.replace(/^(?:Dr|Prof|Mr|Mrs|Ms|Miss)\.?\s+/i, '');
  const avatarInitials =
    strippedProfileName
      .split(/[\s@.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || roleLabel[0];
  const profileRoleTitle = roleLabel;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const activeNotifications = notifications;
  const unreadCount = activeNotifications.filter((n) => n.unread).length;
  const q = searchQuery.trim().toLowerCase();
  const isAdminPortal = !isHod && !isTeacher && !isStudent;
  const searchActive = showSearch && (searchOpen || q.length > 0);

  const { data: liveAdminSchools } = useApi<School[]>(
    '/admin/schools',
    undefined,
    { enabled: searchActive && isAdminPortal }
  );
  const { data: liveAdminUsers } = useApi<
    { id: string; name: string; email: string; role: User['role']; school_id: string; school_name?: string | null; status: User['status'] }[]
  >('/admin/users', undefined, { enabled: searchActive && isAdminPortal });
  const { data: liveAdminLogs } = useApi<
    {
      id: string;
      timestamp?: string;
      actor: string;
      actor_role?: AuditLogEntry['actorRole'];
      actorRole?: AuditLogEntry['actorRole'];
      school: string;
      action: AuditLogEntry['action'];
      target_resource?: string;
      targetResource?: string;
      ip_address?: string;
      ipAddress?: string;
      http_status?: string;
      httpStatus?: string;
    }[]
  >('/admin/audit-logs', undefined, { enabled: searchActive && isAdminPortal });
  const { data: liveHodSubmissions } = useApi<ApiPaper[]>(
    '/hod/submissions',
    undefined,
    { enabled: searchActive && isHod }
  );
  const { data: liveHodDuplicates } = useApi<ApiDuplicate[]>(
    '/hod/duplicates',
    undefined,
    { enabled: searchActive && isHod }
  );
  const { data: liveHodReport } = useApi<{
    subject_summary: { subject: string; approved_questions: number }[];
    total_approved: number;
  }>('/hod/reports', undefined, { enabled: searchActive && isHod });
  const { data: liveTeacherPapers } = useApi<TeacherPaperRecord[]>(
    '/teacher/papers',
    undefined,
    { enabled: searchActive && isTeacher }
  );
  const { data: liveBankQuestions } = useApi<BankQuestionItem[]>(
    '/question-bank',
    undefined,
    { enabled: searchActive && isTeacher }
  );
  const { data: liveTeacherExams } = useApi<TeacherExamRecord[]>(
    '/teacher/exams',
    undefined,
    { enabled: searchActive && isTeacher }
  );

  const effectiveSchools = liveAdminSchools ?? schools;
  const effectiveUsers = liveAdminUsers
    ? liveAdminUsers.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        schoolId: u.school_id,
        schoolName: u.school_name ?? '',
        role: u.role,
        status: u.status,
        lastLogin: '',
      }))
    : users;
  const effectiveLogs = liveAdminLogs
    ? liveAdminLogs.map((l) => ({
        id: String(l.id),
        timestamp: l.timestamp ?? '',
        actor: l.actor,
        actorRole: l.actorRole ?? l.actor_role ?? ('System' as const),
        school: l.school,
        action: l.action,
        targetResource: l.targetResource ?? l.target_resource ?? '',
        ipAddress: l.ipAddress ?? l.ip_address ?? '',
        httpStatus: l.httpStatus ?? l.http_status ?? '200',
      }))
    : auditLogs;
  const effectiveHodSubmissions: Array<Pick<HodSubmission, 'id' | 'title' | 'uploadedBy' | 'subject'> & { chapter?: string; topic?: string }> =
    hodSubmissions.length > 0
      ? hodSubmissions
      : (liveHodSubmissions ?? []).map((p) => ({
          id: p.id,
          title: p.title,
          uploadedBy: p.year ? `${p.resource_type} (${p.year})` : p.resource_type,
          subject: p.subject,
          chapter: p.chapter,
          topic: p.topic ?? undefined,
        }));
  const effectiveDuplicates =
    duplicatePairs.length > 0
      ? duplicatePairs
      : (liveHodDuplicates ?? [])
          .map(toDuplicatePair)
          .filter((d): d is DuplicatePair => d !== null);
  const effectiveTeacherPapers = teacherPapers.length > 0 ? teacherPapers : (liveTeacherPapers ?? []);
  const effectiveBankQuestions = bankQuestions.length > 0 ? bankQuestions : (liveBankQuestions ?? []);
  const effectiveTeacherExams = teacherExams.length > 0 ? teacherExams : (liveTeacherExams ?? []);

  // Admin search matches
  const matchedSchools =
    isAdminPortal && q
      ? effectiveSchools.filter(
          (s) => (s.name ?? '').toLowerCase().includes(q) || (s.code ?? '').toLowerCase().includes(q)
        )
      : [];
  const matchedUsers =
    isAdminPortal && q
      ? effectiveUsers.filter(
          (u) =>
            (u.name ?? '').toLowerCase().includes(q) ||
            (u.email ?? '').toLowerCase().includes(q) ||
            (u.schoolName ?? '').toLowerCase().includes(q) ||
            (u.role ?? '').toLowerCase().includes(q)
        )
      : [];
  const matchedLogs =
    isAdminPortal && q
      ? effectiveLogs.filter(
          (l) =>
            (l.id ?? '').toLowerCase().includes(q) ||
            (l.actor ?? '').toLowerCase().includes(q) ||
            (l.school ?? '').toLowerCase().includes(q) ||
            (l.targetResource ?? '').toLowerCase().includes(q) ||
            (l.ipAddress ?? '').toLowerCase().includes(q) ||
            (l.action ?? '').toLowerCase().includes(q)
        )
      : [];

  // HOD search matches
  const matchedSubmissions =
    isHod && q
      ? effectiveHodSubmissions.filter(
          (s) =>
            (s.title ?? '').toLowerCase().includes(q) ||
            (s.uploadedBy ?? '').toLowerCase().includes(q) ||
            (s.subject ?? '').toLowerCase().includes(q) ||
            (s.chapter ?? '').toLowerCase().includes(q) ||
            (s.topic ?? '').toLowerCase().includes(q)
        )
      : [];
  const matchedDuplicates =
    isHod && q
      ? effectiveDuplicates.filter(
          (d) =>
            (d.classSubjectLabel ?? '').toLowerCase().includes(q) ||
            (d.existingId ?? '').toLowerCase().includes(q) ||
            (d.submittedId ?? '').toLowerCase().includes(q) ||
            (d.existingStem ?? '').toLowerCase().includes(q) ||
            (d.submittedStem ?? '').toLowerCase().includes(q)
        )
      : [];
  const matchedTopics =
    isHod && q
      ? topicGaps.filter(
          (t) =>
            t.topic.toLowerCase().includes(q) ||
            t.chapter.toLowerCase().includes(q) ||
            t.subject.toLowerCase().includes(q)
        )
      : [];
  const matchedReportSubjects =
    isHod && q
      ? (liveHodReport?.subject_summary ?? []).filter((r) =>
          r.subject.toLowerCase().includes(q)
        )
      : [];

  // Teacher search matches
  const matchedTeacherPapers =
    isTeacher && q
      ? effectiveTeacherPapers.filter(
          (p) =>
            (p.title ?? '').toLowerCase().includes(q) ||
            (p.subject ?? '').toLowerCase().includes(q) ||
            (p.chapter ?? '').toLowerCase().includes(q)
        )
      : [];
  const matchedBankQuestions =
    isTeacher && q
      ? effectiveBankQuestions.filter(
          (b) =>
            (b.stem ?? '').toLowerCase().includes(q) ||
            (b.chapter ?? '').toLowerCase().includes(q) ||
            (b.topic ?? '').toLowerCase().includes(q)
        )
      : [];
  const matchedTeacherExams =
    isTeacher && q
      ? effectiveTeacherExams.filter(
          (ex) =>
            (ex.title ?? '').toLowerCase().includes(q) ||
            (ex.subject ?? '').toLowerCase().includes(q)
        )
      : [];

  const noSearchMatches = isTeacher
    ? matchedTeacherPapers.length === 0 &&
      matchedBankQuestions.length === 0 &&
      matchedTeacherExams.length === 0
    : isHod
      ? matchedSubmissions.length === 0 &&
        matchedDuplicates.length === 0 &&
        matchedTopics.length === 0 &&
        matchedReportSubjects.length === 0
      : matchedSchools.length === 0 &&
        matchedUsers.length === 0 &&
        matchedLogs.length === 0;

  const renderNavLinks = (isMobile: boolean) => (
    <nav
      aria-label={
        isMobile
          ? `Mobile ${portal} Navigation`
          : `${portal} Navigation`
      }
      className="flex flex-col gap-gutter-xs"
    >
      {navItems.map(({ path, label, Icon }) => {
        const isActive =
          location.pathname === path ||
          (path.includes('/evaluate') && location.pathname.includes('/evaluate'));
        const showAdminTakedownBadge =
          portal === 'Admin' && path === '/admin/content' && pendingTakedownsCount > 0;
        const showHodSubmissionsBadge =
          isHod && path === '/hod/submissions' && pendingSubmissionsCount > 0;
        const showHodDuplicatesBadge =
          isHod && path === '/hod/duplicates' && pendingDuplicatesCount > 0;
        const showTeacherScriptsBadge =
          isTeacher && path.includes('/evaluate') && pendingScriptsCount > 0;
        const showStudentExamsBadge =
          isStudent && path === '/student/exams' && activeStudentExamsCount > 0;

        return (
          <button
            key={path}
            type="button"
            onMouseEnter={() => prefetchRoute(path)}
            onFocus={() => prefetchRoute(path)}
            onClick={() => {
              navigate(path);
              if (isMobile) setMobileDrawerOpen(false);
            }}
            className={`w-full flex items-center justify-between gap-gutter-sm px-gutter-sm py-gutter-sm rounded text-left transition-colors duration-state-change cursor-pointer ${
              isActive
                ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover hover:text-light-on-surface dark:hover:text-dark-on-surface'
            }`}
          >
            <span className="flex items-center gap-gutter-sm min-w-0">
              <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              <span className="font-label text-label-lg whitespace-nowrap truncate">
                {label}
              </span>
            </span>

            {showAdminTakedownBadge && (
              <span
                role="status"
                className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-light-error-tint dark:bg-dark-error-tint text-light-on-error-tint dark:text-dark-on-error-tint font-mono text-mono-sm tabular-nums shrink-0"
              >
                {pendingTakedownsCount}
              </span>
            )}
            {showHodSubmissionsBadge && (
              <span
                role="status"
                className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-light-warning-tint dark:bg-dark-warning-tint text-light-on-warning-tint dark:text-dark-on-warning-tint font-mono text-mono-sm tabular-nums shrink-0"
              >
                {pendingSubmissionsCount}
              </span>
            )}
            {showHodDuplicatesBadge && (
              <span
                role="status"
                className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint font-mono text-mono-sm tabular-nums shrink-0"
              >
                {pendingDuplicatesCount}
              </span>
            )}
            {showTeacherScriptsBadge && (
              <span
                role="status"
                className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-light-warning-tint dark:bg-dark-warning-tint text-light-on-warning-tint dark:text-dark-on-warning-tint font-mono text-mono-sm tabular-nums shrink-0"
              >
                {pendingScriptsCount}
              </span>
            )}
            {showStudentExamsBadge && (
              <span
                role="status"
                className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint font-mono text-mono-sm tabular-nums shrink-0"
              >
                {activeStudentExamsCount}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="h-dvh w-full overflow-hidden flex flex-row bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface">
      {/* Desktop Fixed Sidebar (256px) */}
      <aside className="hidden lg:flex w-[256px] shrink-0 h-full overflow-y-auto bg-light-surface-container dark:bg-dark-surface-container border-r border-light-outline dark:border-dark-outline flex-col justify-between p-gutter-md">
        <div className="flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-gutter-sm pb-gutter-md border-b border-light-outline dark:border-dark-outline">
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <div className="w-8 h-8 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shrink-0">
                  <GraduationCap className="w-[18px] h-[18px]" aria-hidden="true" />
                </div>
                <span className="font-headline text-headline-sm whitespace-nowrap">
                  Academia
                </span>
              </div>
              <StatusBadge label={portal} bordered />
            </div>
            {isStudent ? (
              schoolSubtitle ? (
                <span className="self-start px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-mono text-mono-sm">
                  {schoolSubtitle}
                </span>
              ) : null
            ) : (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {schoolSubtitle}
              </p>
            )}
          </div>

          {renderNavLinks(false)}
        </div>

        <div className="pt-gutter-md border-t border-light-outline dark:border-dark-outline">
          <button
            type="button"
            onClick={onLogout}
            className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors duration-state-change cursor-pointer"
          >
            <LogOut className="w-[18px] h-[18px]" aria-hidden="true" />
            <span className="font-label text-label-lg whitespace-nowrap">Logout</span>
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer (< lg) */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            onClick={() => setMobileDrawerOpen(false)}
            className="fixed inset-0 bg-light-primary/40 dark:bg-black/60"
            aria-hidden="true"
          />
          <aside className="relative w-[260px] max-w-[80vw] h-full overflow-y-auto bg-light-surface-container dark:bg-dark-surface-container border-r border-light-outline dark:border-dark-outline p-gutter-md flex flex-col justify-between z-10">
            <div className="flex flex-col gap-gutter-lg">
              <div className="flex items-center justify-between pb-gutter-md border-b border-light-outline dark:border-dark-outline">
                <div className="flex items-center gap-gutter-sm">
                  <div className="w-8 h-8 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center">
                    <GraduationCap className="w-[18px] h-[18px]" aria-hidden="true" />
                  </div>
                  <span className="font-headline text-headline-sm">Academia</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="w-8 h-8 rounded flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                  {mobileSchoolLabel}
                </span>
                <StatusBadge label={portal} bordered />
              </div>

              {renderNavLinks(true)}
            </div>

            <div className="flex flex-col gap-gutter-xs pt-gutter-md border-t border-light-outline dark:border-dark-outline">
              <button
                type="button"
                onClick={onToggleTheme}
                className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-1.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer"
              >
                {isDark ? (
                  <>
                    <Sun className="w-4 h-4" aria-hidden="true" />
                    <span>Light Mode</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4" aria-hidden="true" />
                    <span>Dark Mode</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  onLogout();
                }}
                className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface border border-light-outline dark:border-dark-outline font-label text-label-lg cursor-pointer"
              >
                <LogOut className="w-[18px] h-[18px]" aria-hidden="true" />
                <span>Logout</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Desktop Pinned Top Bar (64px) */}
        <header className="hidden lg:flex shrink-0 h-16 px-gutter-lg border-b border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface items-center justify-between gap-gutter-md z-20">
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => navigate(homeRoute)}
              className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer"
            >
              Academia
            </button>
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
              /
            </span>
            <h1 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-gutter-md">
            {showSearch && (
              <div ref={searchRef} className="relative flex items-center w-72">
                <Search
                  className="w-[18px] h-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder={resolvedSearchPlaceholder}
                  aria-label="Quick search"
                  className="w-full rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline pl-9 pr-gutter-md py-1.5 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent dark:focus:border-dark-accent"
                />

                {searchOpen && q.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-2 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-sm z-30 max-h-80 overflow-y-auto flex flex-col gap-gutter-xs">
                    {noSearchMatches ? (
                      <p className="p-gutter-sm font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        No matching records found for &ldquo;{searchQuery}&rdquo;.
                      </p>
                    ) : isTeacher ? (
                      <>
                        {matchedTeacherPapers.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              navigate(`/teacher/papers/${p.id}/extract`);
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full text-left px-gutter-sm py-1.5 rounded hover:bg-light-surface-container dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-body text-body-sm truncate">{p.title}</span>
                            <span className="font-mono text-mono-sm text-light-accent dark:text-dark-accent shrink-0">
                              {p.status}
                            </span>
                          </button>
                        ))}
                        {matchedBankQuestions.slice(0, 3).map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => {
                              navigate('/teacher/bank');
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full text-left px-gutter-sm py-1.5 rounded hover:bg-light-surface-container dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-body text-body-sm truncate">{b.chapter} · {b.topic}</span>
                            <span className="font-mono text-mono-sm text-light-success shrink-0">
                              {b.marks}M
                            </span>
                          </button>
                        ))}
                        {matchedTeacherExams.map((ex) => (
                          <button
                            key={ex.id}
                            type="button"
                            onClick={() => {
                              navigate(`/teacher/exams/${ex.id}/evaluate`);
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full text-left px-gutter-sm py-1.5 rounded hover:bg-light-surface-container dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-body text-body-sm truncate">{ex.title}</span>
                            <span className="font-mono text-mono-sm text-light-on-surface-variant shrink-0">
                              {ex.evaluatedCount}/{ex.totalScripts}
                            </span>
                          </button>
                        ))}
                      </>
                    ) : isHod ? (
                      <>
                        {matchedSubmissions.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              navigate(`/hod/papers/${s.id}/review`);
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full text-left px-gutter-sm py-1.5 rounded hover:bg-light-surface-container dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-body text-body-sm truncate">{s.title}</span>
                            <span className="font-mono text-mono-sm text-light-accent dark:text-dark-accent shrink-0">
                              {s.uploadedBy}
                            </span>
                          </button>
                        ))}
                        {matchedDuplicates.slice(0, 4).map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => {
                              navigate('/hod/duplicates');
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full text-left px-gutter-sm py-1.5 rounded hover:bg-light-surface-container dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-body text-body-sm truncate">
                              {d.classSubjectLabel}
                            </span>
                            <span className="font-mono text-mono-sm text-light-warning dark:text-dark-warning shrink-0">
                              {d.similarityPercent}%
                            </span>
                          </button>
                        ))}
                        {matchedTopics.slice(0, 4).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              navigate('/hod/reports');
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full text-left px-gutter-sm py-1.5 rounded hover:bg-light-surface-container dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-body text-body-sm truncate">
                              {t.subject} · {t.topic}
                            </span>
                            <span className="font-mono text-mono-sm text-light-on-surface-variant shrink-0">
                              {t.avgAccuracy}%
                            </span>
                          </button>
                        ))}
                        {matchedReportSubjects.slice(0, 4).map((r) => (
                          <button
                            key={`report-${r.subject}`}
                            type="button"
                            onClick={() => {
                              navigate('/hod/reports');
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full text-left px-gutter-sm py-1.5 rounded hover:bg-light-surface-container dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-body text-body-sm truncate">
                              {r.subject} · Academic Report
                            </span>
                            <span className="font-mono text-mono-sm text-light-on-surface-variant shrink-0">
                              {r.approved_questions} Qs
                            </span>
                          </button>
                        ))}
                      </>
                    ) : (
                      <>
                        {matchedSchools.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              navigate('/admin/schools');
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full text-left px-gutter-sm py-1.5 rounded hover:bg-light-surface-container dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-body text-body-sm truncate">{s.name}</span>
                            <span className="font-mono text-mono-sm text-light-accent dark:text-dark-accent shrink-0">
                              {s.code}
                            </span>
                          </button>
                        ))}
                        {matchedUsers.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => {
                              navigate('/admin/users');
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full text-left px-gutter-sm py-1.5 rounded hover:bg-light-surface-container dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-body text-body-sm truncate">{u.name}</span>
                            <span className="font-label text-label-md text-light-on-surface-variant shrink-0">
                              {u.role}
                            </span>
                          </button>
                        ))}
                        {matchedLogs.slice(0, 4).map((l) => (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => {
                              navigate('/admin/monitoring');
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full text-left px-gutter-sm py-1.5 rounded hover:bg-light-surface-container dark:hover:bg-dark-surface-container flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-mono text-mono-sm truncate">
                              {l.id} · {l.action}
                            </span>
                            <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                              {l.actor}
                            </span>
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {showNotifications && (
              <div ref={notifRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((prev) => !prev);
                    setProfileOpen(false);
                  }}
                  aria-label="Notifications"
                  className="relative inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors duration-state-change cursor-pointer"
                >
                  <Bell className="w-[18px] h-[18px]" aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
                        isHod || isTeacher
                          ? 'bg-light-warning dark:bg-dark-warning'
                          : 'bg-light-error dark:bg-dark-error'
                      }`}
                    />
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 top-full mt-2 w-80 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md z-30 flex flex-col gap-gutter-sm">
                    <div className="flex items-center justify-between border-b border-light-outline dark:border-dark-outline pb-gutter-xs">
                      <span className="font-headline text-headline-sm">
                        {isStudent
                          ? 'Student Alerts'
                          : isTeacher
                            ? 'Faculty Alerts'
                            : isHod
                              ? 'Department Alerts'
                              : 'Governance Alerts'}
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={onMarkAllRead}
                          className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    {activeNotifications.length === 0 ? (
                      <p className="py-gutter-sm font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant text-center">
                        No new alerts right now.
                      </p>
                    ) : (
                    <ul className="flex flex-col divide-y divide-light-outline dark:divide-dark-outline">
                      {activeNotifications.map((n) => (
                        <li key={n.id} className="py-gutter-xs">
                          <button
                            type="button"
                            onClick={() => {
                              navigate(n.path);
                              setNotifOpen(false);
                            }}
                            className="w-full text-left flex flex-col gap-0.5 hover:opacity-85 cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                                {n.title}
                              </span>
                              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                                {n.timeAgo}
                              </span>
                            </div>
                            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              {n.detail}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            {desktopHeaderAction && (
              <button
                type="button"
                onClick={desktopHeaderAction.onClick}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-lg whitespace-nowrap cursor-pointer"
              >
                {desktopHeaderAction.label}
              </button>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors duration-state-change cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-[18px] h-[18px]" aria-hidden="true" />
              ) : (
                <Moon className="w-[18px] h-[18px]" aria-hidden="true" />
              )}
            </button>

            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((prev) => !prev);
                  setNotifOpen(false);
                }}
                aria-label="Account menu"
                className="inline-flex items-center gap-gutter-sm cursor-pointer"
              >
                <span className="w-9 h-9 rounded-full bg-light-accent dark:bg-dark-accent text-light-on-accent dark:text-dark-on-accent flex items-center justify-center font-label text-label-md">
                  {avatarInitials}
                </span>
                {showProfileName && (
                  <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                    {profileName}
                  </span>
                )}
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-full mt-2 w-64 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-md p-gutter-md z-30 flex flex-col gap-gutter-sm">
                  <div className="flex flex-col border-b border-light-outline dark:border-dark-outline pb-gutter-sm">
                    <span className="font-title text-title-md">{profileName}</span>
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                      {userEmail}
                    </span>
                    <span className="font-label text-label-md text-light-accent dark:text-dark-accent mt-1">
                      {profileRoleTitle}
                    </span>
                    {isStudent && studentLabel && (
                      <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                        {studentLabel}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onLogout();
                    }}
                    className="w-full text-left px-gutter-sm py-1.5 rounded bg-light-surface-container dark:bg-dark-surface-container hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md cursor-pointer"
                  >
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Pinned Top Bar (56px) */}
        <header className="lg:hidden shrink-0 h-14 px-gutter-md border-b border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface-container flex items-center justify-between gap-gutter-sm z-20">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="flex flex-col min-w-0">
              <span className="font-headline text-headline-sm leading-tight truncate">
                {pageTitle}
              </span>
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                {resolvedMobileSubtitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-gutter-sm shrink-0">
            {mobileHeaderBadge && (
              <StatusBadge label={mobileHeaderBadge} tone="accent" />
            )}
            {mobileHeaderAction ? (
              <button
                type="button"
                onClick={mobileHeaderAction.onClick}
                className={`px-gutter-sm py-1 rounded font-label text-label-md whitespace-nowrap cursor-pointer ${
                  mobileHeaderAction.variant === 'primary'
                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                    : 'bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface'
                }`}
              >
                {mobileHeaderAction.label}
              </button>
            ) : (
              <>
                {location.pathname === '/admin' && (
                  <button
                    type="button"
                    onClick={() => navigate('/admin/content')}
                    aria-label="Notifications"
                    className="relative inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface cursor-pointer"
                  >
                    <Bell className="w-[18px] h-[18px]" aria-hidden="true" />
                    {unreadCount > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-light-error dark:bg-dark-error"
                      />
                    )}
                  </button>
                )}
                {!hideMobileThemeToggle && (
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                    className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface cursor-pointer"
                  >
                    {isDark ? (
                      <Sun className="w-[18px] h-[18px]" aria-hidden="true" />
                    ) : (
                      <Moon className="w-[18px] h-[18px]" aria-hidden="true" />
                    )}
                  </button>
                )}
              </>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 min-h-0 overflow-y-auto p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md lg:gap-gutter-lg">
          {children}
        </main>
      </div>
    </div>
  );
};
