import { lazy, Suspense, useEffect, useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import type { PortalType } from './components/layout/AppShell';
import { LoginPage } from './pages/auth/LoginPage';
import { queryClient } from './lib/queryClient';
import { clearApiCache } from './services/apiCache';
import { backendApi, downloadFile, getAccessToken, getUserProfile, resumeSession, SESSION_EXPIRED_EVENT } from './services/apiClient';
import { loadStudentData } from './services/liveExam';
import { useBackgroundSync } from './lib/useBackgroundSync';
import { useNotifications } from './lib/useNotifications';
import type {
  BoardType,
  TopicGapRecord,
  UserRole,
  WorkflowStatus,
} from './types/academia';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PersistedState = Record<string, any>;

const EMPTY_STATE: PersistedState = {
  schools: [],
  users: [],
  grants: [],
  takedowns: [],
  auditLogs: [],
  submissions: [],
  hodSubmissions: [],
  duplicatePairs: [],
  questionBank: [],
  bankQuestions: [],
  teacherPapers: [],
  teacherExams: [],
  exams: [],
  subjectiveSubmissions: [],
  subjectiveScripts: [],
  studentExams: [],
  studentAttempts: [],
  studentAiRecommendations: [],
  studentWeakTopics: [],
  studentOverallAccuracy: 0,
  studentTotalAttempts: 0,
  studentMastery: [],
  notifications: [],
  topicGaps: [],
  contentItems: [],
  activities: [],
  subjectPerformance: [],
  syllabusReadinessPercent: 0,
  systemHealth: {
    activeExamsCount: 0,
    activeConcurrentTakers: 0,
    concurrentCapacity: 100,
    workersOnline: 0,
    workersTotal: 1,
    rlsStatus: 'Enforced',
    apiLatencyMs: 0,
    dbPoolUsage: '2 / 14',
    workerQueueDepth: 0,
    redisStatus: 'Connected',
    activeConcurrentExams: 0,
    activeExamTakers: 0,
    concurrentTakersCap: 100,
    celeryWorkersOnline: 0,
    celeryWorkersTotal: 1,
    postgresRlsStatus: 'Active',
    celeryQueueJobs: 0,
    dbConnectionsActive: 2,
    dbConnectionsPool: 14,
    apiAvgResponseMs: 0,
    uptimePercent: 100,
    errorRatePercent: 0,
  },
};

const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })));
const CreateAccountPage = lazy(() => import('./pages/CreateAccountPage').then((m) => ({ default: m.CreateAccountPage })));
const importAppShell = () => import('./components/layout/AppShell');
const AppShell = lazy(() => importAppShell().then((m) => ({ default: m.AppShell })));
// Start downloading the shell now, in parallel with everything else, if the user is signed in.
if (getAccessToken()) void importAppShell();
const AdminContentPage = lazy(() => import('./pages/admin/AdminContentPage').then((m) => ({ default: m.AdminContentPage })));
const AdminDashboardPage = lazy(() => import('./pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })));
const AdminMonitoringPage = lazy(() => import('./pages/admin/AdminMonitoringPage').then((m) => ({ default: m.AdminMonitoringPage })));
const AdminSchoolsPage = lazy(() => import('./pages/admin/AdminSchoolsPage').then((m) => ({ default: m.AdminSchoolsPage })));
const AdminUsersPage = lazy(() => import('./pages/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })));
const HodDashboardPage = lazy(() => import('./pages/hod/HodDashboardPage').then((m) => ({ default: m.HodDashboardPage })));
const HodReportsPage = lazy(() => import('./pages/hod/HodReportsPage').then((m) => ({ default: m.HodReportsPage })));
const HodSyllabusPage = lazy(() => import('./pages/hod/HodSyllabusPage').then((m) => ({ default: m.HodSyllabusPage })));
const StudentDashboardPage = lazy(() => import('./pages/student/StudentDashboardPage').then((m) => ({ default: m.StudentDashboardPage })));
const StudentExamsPage = lazy(() => import('./pages/student/StudentExamsPage').then((m) => ({ default: m.StudentExamsPage })));
const ExamInstructionsPage = lazy(() => import('./pages/student/ExamInstructionsPage').then((m) => ({ default: m.ExamInstructionsPage })));
const LiveExamRoute = lazy(() => import('./pages/student/LiveExamRoute').then((m) => ({ default: m.LiveExamRoute })));
const StudentPerformancePage = lazy(() => import('./pages/student/StudentPerformancePage').then((m) => ({ default: m.StudentPerformancePage })));
const StudentBankPage = lazy(() => import('./pages/workflow/StudentBankPage').then((m) => ({ default: m.StudentBankPage })));
const StudentResultsPage = lazy(() => import('./pages/student/StudentResultsPage').then((m) => ({ default: m.StudentResultsPage })));
const TeacherScriptsPage = lazy(() => import('./pages/teacher/TeacherScriptsPage').then((m) => ({ default: m.TeacherScriptsPage })));
const TeacherScriptCorrectPage = lazy(() => import('./pages/teacher/TeacherScriptCorrectPage').then((m) => ({ default: m.TeacherScriptCorrectPage })));
const TeacherWorkspacePage = lazy(() => import('./pages/teacher/TeacherWorkspacePage').then((m) => ({ default: m.TeacherWorkspacePage })));
const TeacherDashboardRoute = lazy(() => import('./pages/workflow/DataRoutes').then((m) => ({ default: m.TeacherDashboardRoute })));
const TeacherBankRoute = lazy(() => import('./pages/workflow/DataRoutes').then((m) => ({ default: m.TeacherBankRoute })));
const HodDuplicatesRoute = lazy(() => import('./pages/workflow/DataRoutes').then((m) => ({ default: m.HodDuplicatesRoute })));
const BuildExamPage = lazy(() => import('./pages/workflow/BuildExamPage').then((m) => ({ default: m.BuildExamPage })));
const HodQueuePage = lazy(() => import('./pages/workflow/HodQueuePage').then((m) => ({ default: m.HodQueuePage })));
const PaperReviewPage = lazy(() => import('./pages/workflow/PaperReviewPage').then((m) => ({ default: m.PaperReviewPage })));
const UploadPaperPage = lazy(() => import('./pages/workflow/UploadPaperPage').then((m) => ({ default: m.UploadPaperPage })));

const AUTH_STORAGE_KEY = 'academia_auth_session_v1';
const ROLE_STORAGE_KEY = 'academia_auth_role_v1';
const THEME_STORAGE_KEY = 'academia_theme_dark_v1';

function AcademiaRoutes() {
  const navigate = useNavigate();

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return sessionStorage.getItem(AUTH_STORAGE_KEY) !== null && getAccessToken() !== null;
  });
  const [sessionChecking, setSessionChecking] = useState<boolean>(() => {
    return sessionStorage.getItem(AUTH_STORAGE_KEY) !== null && getAccessToken() === null;
  });
  const [userEmail, setUserEmail] = useState<string>(() => {
    return sessionStorage.getItem(AUTH_STORAGE_KEY) ?? 'admin@dpa-cbse.edu.in';
  });
  const [authRole, setAuthRole] = useState<UserRole>(() => {
    const stored = sessionStorage.getItem(ROLE_STORAGE_KEY);
    return stored === 'Student'
      ? 'Student'
      : stored === 'Teacher'
      ? 'Teacher'
      : stored === 'HOD'
      ? 'HOD'
      : 'Admin';
  });

  const [isDark, setIsDark] = useState<boolean>(() => {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'true';
  });

  const [appState, setAppState] = useState<PersistedState | null>(null);
  const [totalUsersCount, setTotalUsersCount] = useState(0);
  const [pendingTakedownsCount, setPendingTakedownsCount] = useState(0);
  const [pendingSubmissionsCount, setPendingSubmissionsCount] = useState(0);
  const [pendingDuplicatesCount, setPendingDuplicatesCount] = useState(0);
  const [uploadedPapersCount, setUploadedPapersCount] = useState(0);
  const [rejectedPapersCount, setRejectedPapersCount] = useState(0);
  const [publishedExamsCount, setPublishedExamsCount] = useState(0);
  const [pendingScriptsCount, setPendingScriptsCount] = useState(0);
  const [activeStudentExamsCount, setActiveStudentExamsCount] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const notifications = useNotifications(isAuthenticated);
  useBackgroundSync(authRole, isAuthenticated && appState !== null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem(THEME_STORAGE_KEY, String(isDark));
  }, [isDark]);

  const refreshSnapshot = async () => {
    let state: PersistedState = { ...EMPTY_STATE };
    // Show the app at once; the student's data fills in when it arrives.
    setAppState((prev) => prev ?? state);
    if (getAccessToken() && localStorage.getItem(ROLE_STORAGE_KEY) === 'Student') {
      setSnapshotLoading(true);
      try {
        state = { ...state, ...(await loadStudentData()) };
      } catch (err) {
        showToast(`Could not load exams: ${(err as Error).message}`);
      }
      setSnapshotLoading(false);
    }
    setAppState(state);
    setTotalUsersCount(state.users.length);
    setPendingTakedownsCount(state.takedowns.filter((t: { status: string }) => t.status === 'Pending').length);
    setPendingSubmissionsCount(state.submissions.filter((s: { status: string }) => s.status === 'Pending').length);
    setPendingDuplicatesCount(state.duplicatePairs.length);
    setUploadedPapersCount(state.submissions.length);
    setRejectedPapersCount(state.submissions.filter((s: { status: string }) => s.status === 'Rejected').length);
    setPublishedExamsCount(state.exams.length);
    setPendingScriptsCount(state.subjectiveSubmissions.length);
    setActiveStudentExamsCount(
      state.studentExams.filter((e: { status: string }) => e.status === 'Live Now' || e.status === 'Upcoming').length
    );
  };

  useEffect(() => {
    if (isAuthenticated) {
      void refreshSnapshot();
    }
  }, [isAuthenticated]);

  const location = useLocation();
  useEffect(() => {
    const path = location.pathname;
    if (path === '/login') {
      document.title = 'Sign In · Academia';
    } else if (path === '/forgot-password') {
      document.title = 'Forgot Password · Academia';
    } else if (path === '/register') {
      document.title = 'Create Account · Academia';
    } else if (path === '/reset-password') {
      document.title = 'Reset Password · Academia';
    } else if (path.startsWith('/admin')) {
      document.title = 'Academia — Admin Console';
    } else if (path.startsWith('/hod')) {
      document.title = 'Academia — HOD Portal';
    } else if (path.startsWith('/teacher')) {
      document.title = 'Academia — Teacher Portal';
    } else if (path.startsWith('/student')) {
      document.title = 'Academia — Student Portal';
    } else {
      document.title = 'Academia';
    }
  }, [location.pathname]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const handleLoginSuccess = async (email: string, role: UserRole) => {
    queryClient.clear(); // never start from the previous user's cached screens
    sessionStorage.setItem(AUTH_STORAGE_KEY, email);
    sessionStorage.setItem(ROLE_STORAGE_KEY, role);
    setUserEmail(email);
    setAuthRole(role);
    setIsAuthenticated(true);
    await refreshSnapshot();
    navigate(
      role === 'Student'
        ? '/student'
        : role === 'Teacher'
        ? '/teacher'
        : role === 'HOD'
        ? '/hod'
        : '/admin',
      { replace: true }
    );
  };

  const endSession = () => {
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
    sessionStorage.removeItem(ROLE_STORAGE_KEY);
    localStorage.removeItem(AUTH_STORAGE_KEY);
    localStorage.removeItem(ROLE_STORAGE_KEY);
    queryClient.clear();
    clearApiCache();
    setIsAuthenticated(false);
    navigate('/login', { replace: true });
  };

  const handleLogout = () => {
    // Revokes the session on the server; the screen does not wait for it.
    backendApi.logout().catch(() => undefined);
    endSession();
  };

  useEffect(() => {
    // While the user types their password, fetch the app shell so it is ready after sign-in.
    if (!isAuthenticated) {
      const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 500));
      idle(() => void importAppShell());
    }
  }, [isAuthenticated]);

  useEffect(() => {
    window.addEventListener(SESSION_EXPIRED_EVENT, endSession);
    // Take the role from the signed token, or restore from the HttpOnly refresh cookie on reload.
    if (isAuthenticated || sessionChecking) {
      resumeSession()
        .then((role) => {
          if (role) {
            localStorage.setItem(ROLE_STORAGE_KEY, role);
            setAuthRole(role);
            setIsAuthenticated(true);
          } else {
            endSession();
          }
        })
        .catch(() => {
          if (!getAccessToken()) {
            endSession();
          }
        })
        .finally(() => {
          setSessionChecking(false);
        });
    }
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, endSession);
  }, []);

  if (sessionChecking) {
    return (
      <div className="min-h-screen bg-light-surface dark:bg-dark-surface flex items-center justify-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
        Loading Academia Console...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading...</div>}>
        <Routes>
          <Route path="/login" element={<LoginPage onLoginSuccess={handleLoginSuccess} onCreateAccount={() => navigate('/register')} />} />
          <Route path="/forgot-password" element={<LoginPage initialShowForgotPassword onLoginSuccess={handleLoginSuccess} onCreateAccount={() => navigate('/register')} />} />
          <Route path="/reset-password" element={<ResetPasswordPage onBackToLogin={() => navigate('/login')} />} />
          <Route path="/register" element={<CreateAccountPage isDark={isDark} onToggleTheme={() => setIsDark((prev) => !prev)} />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    );
  }

  if (!appState) {
    return (
      <div className="min-h-screen bg-light-surface dark:bg-dark-surface flex items-center justify-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
        Loading Academia Console...
      </div>
    );
  }

  const defaultHomeRoute =
    authRole === 'Student'
      ? '/student'
      : authRole === 'Teacher'
      ? '/teacher'
      : authRole === 'HOD'
      ? '/hod'
      : '/admin';

  const RequireRole = (
    { allowedRoles }: { allowedRoles: UserRole[] },
    children: React.ReactNode
  ) => {
    if (!authRole || !allowedRoles.includes(authRole)) {
      return <Navigate to={defaultHomeRoute} replace />;
    }
    return <>{children}</>;
  };

  // Build student context label (School · Board · Class) from user/exam context, falling back cleanly.
  const userProfile = getUserProfile();
  const studentUser = appState.users.find(
    (u: { email?: string }) => u.email?.toLowerCase() === userEmail.toLowerCase()
  );
  const studentSchool: string | undefined =
    userProfile.schoolName || studentUser?.schoolName || appState.schools[0]?.name || undefined;
  const studentBoard: string | undefined =
    appState.studentExams[0]?.board || appState.schools[0]?.board || undefined;
  const studentClass = userProfile.classLevel || appState.studentExams[0]?.classLevel;
  const studentLabel = [
    studentSchool,
    studentBoard,
    studentClass ? `Class ${studentClass}` : undefined,
  ]
    .filter(Boolean)
    .join(' · ');
  const studentMobileSubtitle = studentLabel ? `Academia · ${studentLabel}` : 'Academia';

  const withShell = (
    options: {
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
    },
    element: React.ReactNode
  ) => {
    if (!isAuthenticated) {
      return <Navigate to="/login" replace />;
    }
    return (
      <AppShell
        portal={options.portal ?? 'Admin'}
        pageTitle={options.pageTitle}
        mobileSubtitle={options.mobileSubtitle}
        searchPlaceholder={options.searchPlaceholder}
        showSearch={options.showSearch}
        showNotifications={options.showNotifications}
        showProfileName={options.showProfileName}
        hideMobileThemeToggle={options.hideMobileThemeToggle}
        desktopHeaderAction={options.desktopHeaderAction}
        mobileHeaderAction={options.mobileHeaderAction}
        mobileHeaderBadge={options.mobileHeaderBadge}
        pendingTakedownsCount={pendingTakedownsCount}
        pendingSubmissionsCount={pendingSubmissionsCount}
        pendingDuplicatesCount={pendingDuplicatesCount}
        pendingScriptsCount={pendingScriptsCount}
        activeStudentExamsCount={activeStudentExamsCount}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onLogout={handleLogout}
        userEmail={userEmail}
        schools={appState.schools}
        users={appState.users}
        auditLogs={appState.auditLogs}
        hodSubmissions={appState.hodSubmissions}
        duplicatePairs={appState.duplicatePairs}
        topicGaps={appState.topicGaps}
        studentLabel={studentLabel}
        teacherPapers={appState.teacherPapers}
        bankQuestions={appState.bankQuestions}
        teacherExams={appState.teacherExams}
        notifications={notifications.items}
        onMarkAllRead={async () => {
          try {
            await notifications.markAllRead();
          } catch (err) {
            showToast((err as Error).message);
          }
        }}
      >
        {element}
      </AppShell>
    );
  };

  const handleExportAcademicReport = async (..._filters: unknown[]) => {
    try {
      await downloadFile('/hod/reports?export_csv=true', 'hod_academic_report.csv');
      showToast('Academic report downloaded');
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  return (
    <>
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading...</div>}>
      <Routes>
        <Route
          path="/login"
          element={
            isAuthenticated ? (
              <Navigate to={defaultHomeRoute} replace />
            ) : (
              <LoginPage onLoginSuccess={handleLoginSuccess} />
            )
          }
        />

        {/* Admin Portal Routes */}
        <Route
          path="/admin"
          element={RequireRole({ allowedRoles: ['Admin'] }, withShell(
            {
              portal: 'Admin',
              pageTitle: 'Admin Dashboard',
              mobileSubtitle: 'Academia · Admin',
              searchPlaceholder: 'Search schools, users, audit IDs...',
            },
            <AdminDashboardPage
              schools={appState.schools}
              totalUsersCount={totalUsersCount}
              pendingTakedownsCount={pendingTakedownsCount}
              systemHealth={appState.systemHealth}
              activities={appState.activities}
              auditLogs={appState.auditLogs}
            />
          ))}
        />

        <Route
          path="/admin/schools"
          element={RequireRole({ allowedRoles: ['Admin'] }, withShell(
            {
              portal: 'Admin',
              pageTitle: 'School Management',
              mobileSubtitle: 'Academia · Admin',
              searchPlaceholder: 'Search schools, users, audit IDs...',
            },
            <AdminSchoolsPage
              schools={appState.schools}
            />
          ))}
        />

        <Route
          path="/admin/users"
          element={RequireRole({ allowedRoles: ['Admin'] }, withShell(
            {
              portal: 'Admin',
              pageTitle: 'User Management',
              mobileSubtitle: `Academia · ${totalUsersCount.toLocaleString()} / 1,000`,
              searchPlaceholder: 'Search schools, users, audit IDs...',
            },
            <AdminUsersPage
              users={appState.users}
              schools={appState.schools}
              totalUsersCount={totalUsersCount}
            />
          ))}
        />

        <Route
          path="/admin/content"
          element={RequireRole({ allowedRoles: ['Admin'] }, withShell(
            {
              portal: 'Admin',
              pageTitle: 'Content & Grants',
              mobileSubtitle: 'Academia · Admin',
              searchPlaceholder: 'Search papers, schools, grants...',
            },
            <AdminContentPage
              schools={appState.schools}
              takedowns={appState.takedowns}
              grants={appState.grants}
              contentItems={appState.contentItems}
            />
          ))}
        />

        <Route
          path="/admin/monitoring"
          element={RequireRole({ allowedRoles: ['Admin'] }, withShell(
            {
              portal: 'Admin',
              pageTitle: 'Platform Monitoring',
              mobileSubtitle: 'Academia · Audit Logs',
              searchPlaceholder: 'Search log ID, actor, IP...',
            },
            <AdminMonitoringPage
              schools={appState.schools}
              auditLogs={appState.auditLogs}
              systemHealth={appState.systemHealth}
            />
          ))}
        />

        {/* HOD Portal Routes */}
        <Route
          path="/hod"
          element={RequireRole({ allowedRoles: ['HOD'] }, withShell(
            {
              portal: 'HOD',
              pageTitle: 'HOD Dashboard',
              mobileSubtitle: "Academia · St. Xavier's",
              searchPlaceholder: 'Search papers, teachers, topics...',
              showSearch: true,
              showNotifications: true,
            },
            <HodDashboardPage
              submissions={appState.hodSubmissions}
              pendingSubmissionsCount={pendingSubmissionsCount}
              pendingDuplicatesCount={pendingDuplicatesCount}
              syllabusReadinessPercent={appState.syllabusReadinessPercent}
            />
          ))}
        />

        <Route
          path="/hod/submissions"
          element={RequireRole({ allowedRoles: ['HOD'] }, withShell(
            {
              portal: 'HOD',
              pageTitle: 'Approved Submissions',
              mobileSubtitle: 'Academia · HOD',
              searchPlaceholder: 'Search papers, teachers, topics...',
              showSearch: true,
              showNotifications: true,
            },
            <HodQueuePage />
          ))}
        />

        <Route
          path="/hod/papers/:paperId/review"
          element={RequireRole({ allowedRoles: ['HOD'] }, withShell(
            {
              portal: 'HOD',
              pageTitle: 'Paper Review',
              mobileSubtitle: 'Academia · HOD',
              searchPlaceholder: 'Search papers, teachers, topics...',
              showSearch: true,
              showNotifications: true,
            },
            <PaperReviewPage mode="hod" />
          ))}
        />

        <Route
          path="/hod/duplicates"
          element={RequireRole({ allowedRoles: ['HOD'] }, withShell(
            {
              portal: 'HOD',
              pageTitle: 'Semantic Duplicate Review',
              mobileSubtitle: `${pendingDuplicatesCount} Flagged Pairs · Academia`,
              searchPlaceholder: 'Search papers, teachers, topics...',
              showSearch: true,
              showNotifications: true,
            },
            <HodDuplicatesRoute onToast={showToast} />
          ))}
        />

        <Route
          path="/hod/reports"
          element={RequireRole({ allowedRoles: ['HOD'] }, withShell(
            {
              portal: 'HOD',
              pageTitle: 'Academic Reports',
              mobileSubtitle: 'Academia · HOD',
              searchPlaceholder: 'Search papers, teachers, topics...',
              showSearch: true,
              showNotifications: true,
              mobileHeaderAction: {
                label: 'Export PDF',
                onClick: () =>
                  handleExportAcademicReport(
                    'All Classes',
                    'All Subjects',
                    appState.topicGaps
                  ),
                variant: 'primary',
              },
            },
            <HodReportsPage
              subjectPerformance={appState.subjectPerformance}
              topicGaps={appState.topicGaps}
              onExportReport={handleExportAcademicReport}
            />
          ))}
        />

        <Route
          path="/hod/syllabus"
          element={RequireRole({ allowedRoles: ['HOD'] }, withShell(
            {
              portal: 'HOD',
              pageTitle: 'Syllabus Manager',
              mobileSubtitle: 'Academia · HOD',
              searchPlaceholder: 'Search papers, teachers, topics...',
              showSearch: true,
              showNotifications: true,
            },
            <HodSyllabusPage onToast={showToast} />
          ))}
        />

        {/* Teacher Portal Routes */}
        <Route
          path="/teacher"
          element={RequireRole({ allowedRoles: ['Teacher'] }, withShell(
            {
              portal: 'Teacher',
              pageTitle: 'Teacher Dashboard',
              mobileSubtitle: "Academia · St. Xavier's",
              showSearch: false,
              showNotifications: false,
              mobileHeaderBadge: 'Teacher',
            },
            <TeacherDashboardRoute />
          ))}
        />

        <Route
          path="/teacher/upload"
          element={RequireRole({ allowedRoles: ['Teacher'] }, withShell(
            {
              portal: 'Teacher',
              pageTitle: 'Upload Paper',
              mobileSubtitle: 'Academia · Teacher',
              showSearch: false,
              showNotifications: false,
            },
            <UploadPaperPage />
          ))}
        />

        <Route
          path="/teacher/papers/:paperId/extract"
          element={RequireRole({ allowedRoles: ['Teacher'] }, withShell(
            {
              portal: 'Teacher',
              pageTitle: 'Paper Extraction Review',
              mobileSubtitle: 'Academia · Teacher',
              showSearch: false,
              showNotifications: false,
            },
            <PaperReviewPage mode="teacher" />
          ))}
        />

        <Route
          path="/teacher/bank"
          element={RequireRole({ allowedRoles: ['Teacher'] }, withShell(
            {
              portal: 'Teacher',
              pageTitle: 'Approved Question Bank',
              mobileSubtitle: 'Academia · Teacher',
              showSearch: false,
              showNotifications: false,
            },
            <TeacherBankRoute onToast={showToast} />
          ))}
        />

        <Route
          path="/teacher/exams/new"
          element={RequireRole({ allowedRoles: ['Teacher'] }, withShell(
            {
              portal: 'Teacher',
              pageTitle: 'Create Examination',
              mobileSubtitle: 'Academia · Teacher',
              showSearch: false,
              showNotifications: false,
            },
            <BuildExamPage />
          ))}
        />

        <Route
          path="/teacher/workspace"
          element={RequireRole({ allowedRoles: ['Teacher', 'HOD'] }, withShell(
            {
              portal: 'Teacher',
              pageTitle: 'Shared Workspace',
              mobileSubtitle: 'Academia · Teacher',
              showSearch: false,
              showNotifications: false,
            },
            <TeacherWorkspacePage />
          ))}
        />

        <Route
          path="/teacher/workspace/:workspaceId"
          element={RequireRole({ allowedRoles: ['Teacher', 'HOD'] }, withShell(
            {
              portal: 'Teacher',
              pageTitle: 'Shared Workspace',
              mobileSubtitle: 'Academia · Teacher',
              showSearch: false,
              showNotifications: false,
            },
            <TeacherWorkspacePage />
          ))}
        />

        <Route
          path="/teacher/evaluate"
          element={RequireRole({ allowedRoles: ['Teacher'] }, withShell(
            {
              portal: 'Teacher',
              pageTitle: 'Evaluate Scripts',
              mobileSubtitle: 'Academia · Teacher',
              showSearch: false,
              showNotifications: false,
            },
            <TeacherScriptsPage />
          ))}
        />

        <Route
          path="/teacher/exams/:examId/evaluate/:attemptId"
          element={RequireRole({ allowedRoles: ['Teacher'] }, withShell(
            {
              portal: 'Teacher',
              pageTitle: 'Correct Script',
              mobileSubtitle: 'Academia · Teacher',
              showSearch: false,
              showNotifications: false,
            },
            <TeacherScriptCorrectPage />
          ))}
        />

        <Route
          path="/teacher/exams/:examId/evaluate"
          element={RequireRole({ allowedRoles: ['Teacher'] }, withShell(
            {
              portal: 'Teacher',
              pageTitle: 'Evaluate Scripts',
              mobileSubtitle: 'Academia · Teacher',
              showSearch: false,
              showNotifications: false,
            },
            <TeacherScriptsPage />
          ))}
        />

        <Route
          path="/teacher/exams/:examId/evaluate/:attemptId"
          element={RequireRole({ allowedRoles: ['Teacher'] }, withShell(
            {
              portal: 'Teacher',
              pageTitle: 'Correct Script',
              mobileSubtitle: 'Academia · Teacher',
              showSearch: false,
              showNotifications: false,
            },
            <TeacherScriptCorrectPage />
          ))}
        />

        {/* Student Portal Routes */}
        <Route
          path="/student"
          element={RequireRole({ allowedRoles: ['Student'] }, withShell(
            {
              portal: 'Student',
              pageTitle: 'Student Dashboard',
              mobileSubtitle: studentMobileSubtitle,
              showSearch: false,
              showNotifications: false,
              showProfileName: true,
              hideMobileThemeToggle: true,
              mobileHeaderBadge: 'Student',
            },
            <StudentDashboardPage
              exams={appState.studentExams}
              attempts={appState.studentAttempts}
              recommendations={appState.studentAiRecommendations}
              weakTopics={appState.studentWeakTopics}
              overallAccuracy={appState.studentOverallAccuracy}
              totalAttempts={appState.studentTotalAttempts}
              loading={snapshotLoading}
            />
          ))}
        />

        <Route
          path="/student/exams"
          element={RequireRole({ allowedRoles: ['Student'] }, withShell(
            {
              portal: 'Student',
              pageTitle: 'Assigned Examinations',
              mobileSubtitle: studentMobileSubtitle,
              showSearch: false,
              showNotifications: false,
              hideMobileThemeToggle: true,
              mobileHeaderBadge: 'Student',
            },
            <StudentExamsPage exams={appState.studentExams} />
          ))}
        />

        <Route
          path="/student/exams/:examId/instructions"
          element={RequireRole({ allowedRoles: ['Student'] }, withShell(
            {
              portal: 'Student',
              pageTitle: 'Examination Instructions',
              mobileSubtitle: studentMobileSubtitle,
              showSearch: false,
              showNotifications: false,
              hideMobileThemeToggle: true,
              mobileHeaderBadge: 'Student',
            },
            <ExamInstructionsPage exams={appState.studentExams} />
          ))}
        />

        <Route
          path="/student/exams/:examId/live"
          element={
            RequireRole({ allowedRoles: ['Student'] }, (
              !isAuthenticated ? (
                <Navigate to="/login" replace />
              ) : (
                <LiveExamRoute
                  exams={appState.studentExams}
                  isDark={isDark}
                  onToggleTheme={() => setIsDark((prev) => !prev)}
                  onSubmitted={async () => {
                    clearApiCache();
                    await refreshSnapshot();
                    showToast('Examination submitted and evaluated');
                  }}
                  onError={showToast}
                />
              )
            ))
          }
        />

        <Route
          path="/student/results"
          element={RequireRole({ allowedRoles: ['Student'] }, withShell(
            {
              portal: 'Student',
              pageTitle: 'Results & History',
              mobileSubtitle: studentMobileSubtitle,
              showSearch: false,
              showNotifications: false,
              hideMobileThemeToggle: true,
              mobileHeaderBadge: 'Student',
            },
            <StudentResultsPage
              attempts={appState.studentAttempts}
              onRefreshResults={async () => {
                clearApiCache();
                await refreshSnapshot();
              }}
            />
          ))}
        />

        <Route
          path="/student/bank"
          element={RequireRole({ allowedRoles: ['Student'] }, withShell(
            {
              portal: 'Student',
              pageTitle: 'Question Bank',
              mobileSubtitle: studentMobileSubtitle,
              showSearch: false,
              showNotifications: false,
              hideMobileThemeToggle: true,
              mobileHeaderBadge: 'Student',
            },
            <StudentBankPage />
          ))}
        />

        <Route
          path="/student/performance"
          element={RequireRole({ allowedRoles: ['Student'] }, withShell(
            {
              portal: 'Student',
              pageTitle: 'Performance & AI',
              mobileSubtitle: studentMobileSubtitle,
              showSearch: false,
              showNotifications: false,
              hideMobileThemeToggle: true,
              mobileHeaderBadge: 'Student',
            },
            <StudentPerformancePage
              mastery={appState.studentMastery}
              weakTopics={appState.studentWeakTopics}
              recommendations={appState.studentAiRecommendations}
            />
          ))}
        />

        <Route
          path="*"
          element={
            <Navigate to={isAuthenticated ? defaultHomeRoute : '/login'} replace />
          }
        />
      </Routes>
      </Suspense>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border border-light-outline dark:border-dark-outline font-label text-label-md"
        >
          {toastMessage}
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AcademiaRoutes />
    </BrowserRouter>
  );
}
