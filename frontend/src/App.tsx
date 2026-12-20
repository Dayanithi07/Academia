import { useEffect, useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from 'react-router-dom';
import { AppShell, type PortalType } from './components/layout/AppShell';
import { AdminContentPage } from './pages/admin/AdminContentPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminMonitoringPage } from './pages/admin/AdminMonitoringPage';
import { AdminSchoolsPage } from './pages/admin/AdminSchoolsPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { HodDashboardPage } from './pages/hod/HodDashboardPage';
import { HodDuplicatesPage } from './pages/hod/HodDuplicatesPage';
import { HodPaperReviewPage } from './pages/hod/HodPaperReviewPage';
import { HodReportsPage } from './pages/hod/HodReportsPage';
import { HodSubmissionsPage } from './pages/hod/HodSubmissionsPage';
import { LoginPage } from './pages/auth/LoginPage';
import { StudentDashboardPage } from './pages/student/StudentDashboardPage';
import { StudentExamsPage } from './pages/student/StudentExamsPage';
import { LiveExamRoute } from './pages/student/LiveExamRoute';
import { StudentPerformancePage } from './pages/student/StudentPerformancePage';
import { StudentQuestionBankPage } from './pages/student/StudentQuestionBankPage';
import { StudentResultsPage } from './pages/student/StudentResultsPage';
import { TeacherDashboardPage } from './pages/teacher/TeacherDashboardPage';
import { TeacherEvaluationPage } from './pages/teacher/TeacherEvaluationPage';
import { TeacherExamBuilderPage } from './pages/teacher/TeacherExamBuilderPage';
import { TeacherExtractionPage } from './pages/teacher/TeacherExtractionPage';
import { TeacherQuestionBankPage } from './pages/teacher/TeacherQuestionBankPage';
import { TeacherUploadPage } from './pages/teacher/TeacherUploadPage';
import { mockApi, type PersistedState } from './services/mockApi';
import { backendApi, getAccessToken, renewSession, SESSION_EXPIRED_EVENT } from './services/apiClient';
import { loadStudentData, publishExam } from './services/liveExam';
import type {
  BoardType,
  TopicGapRecord,
  UserRole,
  WorkflowStatus,
} from './types/academia';

const AUTH_STORAGE_KEY = 'academia_auth_session_v1';
const ROLE_STORAGE_KEY = 'academia_auth_role_v1';
const THEME_STORAGE_KEY = 'academia_theme_dark_v1';

function AcademiaRoutes() {
  const navigate = useNavigate();

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return localStorage.getItem(AUTH_STORAGE_KEY) !== null && getAccessToken() !== null;
  });
  const [userEmail, setUserEmail] = useState<string>(() => {
    return localStorage.getItem(AUTH_STORAGE_KEY) ?? 'admin@dpa-cbse.edu.in';
  });
  const [authRole, setAuthRole] = useState<UserRole>(() => {
    const stored = localStorage.getItem(ROLE_STORAGE_KEY);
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
  const [totalUsersCount, setTotalUsersCount] = useState(842);
  const [pendingTakedownsCount, setPendingTakedownsCount] = useState(3);
  const [pendingSubmissionsCount, setPendingSubmissionsCount] = useState(7);
  const [pendingDuplicatesCount, setPendingDuplicatesCount] = useState(12);
  const [uploadedPapersCount, setUploadedPapersCount] = useState(14);
  const [rejectedPapersCount, setRejectedPapersCount] = useState(2);
  const [publishedExamsCount, setPublishedExamsCount] = useState(5);
  const [pendingScriptsCount, setPendingScriptsCount] = useState(18);
  const [activeStudentExamsCount, setActiveStudentExamsCount] = useState(2);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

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
    const res = await mockApi.getSnapshot();
    let state = res.state;
    if (getAccessToken() && localStorage.getItem(ROLE_STORAGE_KEY) === 'Student') {
      // Never show mock exams to a signed-in student, even if the server call fails.
      state = { ...state, studentExams: [], studentAttempts: [] };
      try {
        state = { ...state, ...(await loadStudentData()) };
      } catch (err) {
        showToast(`Could not load exams: ${(err as Error).message}`);
      }
    }
    setAppState(state);
    setTotalUsersCount(res.totalUsersCount);
    setPendingTakedownsCount(res.pendingTakedownsCount);
    setPendingSubmissionsCount(res.pendingSubmissionsCount);
    setPendingDuplicatesCount(res.pendingDuplicatesCount);
    setUploadedPapersCount(res.uploadedPapersCount);
    setRejectedPapersCount(res.rejectedPapersCount);
    setPublishedExamsCount(res.publishedExamsCount);
    setPendingScriptsCount(res.pendingScriptsCount);
    setActiveStudentExamsCount(res.activeStudentExamsCount);
  };

  useEffect(() => {
    void refreshSnapshot();
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const handleLoginSuccess = async (email: string, role: UserRole) => {
    localStorage.setItem(AUTH_STORAGE_KEY, email);
    localStorage.setItem(ROLE_STORAGE_KEY, role);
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
    localStorage.removeItem(AUTH_STORAGE_KEY);
    localStorage.removeItem(ROLE_STORAGE_KEY);
    setIsAuthenticated(false);
    navigate('/login', { replace: true });
  };

  const handleLogout = () => {
    // Revokes the session on the server; the screen does not wait for it.
    backendApi.logout().catch(() => undefined);
    endSession();
  };

  useEffect(() => {
    window.addEventListener(SESSION_EXPIRED_EVENT, endSession);
    // A stored login may be stale or edited: confirm it, and take the role from the server.
    if (isAuthenticated) {
      renewSession()
        .then((role) => {
          if (role) {
            localStorage.setItem(ROLE_STORAGE_KEY, role);
            setAuthRole(role);
          }
        })
        .catch(() => undefined); // server unreachable: keep the screen as it is
    }
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, endSession);
  }, []);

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
        teacherPapers={appState.teacherPapers}
        bankQuestions={appState.bankQuestions}
        teacherExams={appState.teacherExams}
        notifications={appState.notifications}
        onMarkAllRead={async () => {
          const next = await mockApi.markAllNotificationsRead();
          setAppState(next);
        }}
      >
        {element}
      </AppShell>
    );
  };

  const handleExportAcademicReport = (
    classLabel: string,
    subjectLabel: string,
    rows: TopicGapRecord[]
  ) => {
    mockApi.exportAcademicReportCsv(classLabel, subjectLabel, rows);
    showToast(`Exported academic report (${classLabel})`);
  };

  return (
    <>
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
              onSaveSchool={async (input: {
                id?: string;
                name: string;
                code: string;
                board: BoardType;
                classes: (10 | 12)[];
              }) => {
                const res = await mockApi.saveSchool(input);
                if (res.ok) {
                  await refreshSnapshot();
                  showToast(
                    input.id
                      ? `Updated ${input.name}`
                      : `Registered ${input.name}`
                  );
                }
                return { ok: res.ok, error: res.error };
              }}
              onToggleSchoolStatus={async (schoolId: string) => {
                await mockApi.toggleSchoolStatus(schoolId);
                await refreshSnapshot();
                showToast('School status updated');
              }}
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
              onSaveUser={async (input: {
                id?: string;
                name: string;
                email: string;
                schoolId: string;
                role: UserRole;
                tempPassword?: string;
              }) => {
                const res = await mockApi.saveUser(input);
                if (res.ok) {
                  await refreshSnapshot();
                  showToast(
                    input.id
                      ? `Updated ${input.name}`
                      : `Provisioned ${input.name}`
                  );
                }
                return { ok: res.ok, error: res.error };
              }}
              onToggleUserStatus={async (userId: string) => {
                await mockApi.toggleUserStatus(userId);
                await refreshSnapshot();
                showToast('User account status updated');
              }}
              onBulkImportCsv={async (csvText: string) => {
                const res = await mockApi.bulkImportUsers(csvText);
                if (res.ok) {
                  await refreshSnapshot();
                  showToast(`Imported ${res.importedCount} user accounts`);
                }
                return {
                  ok: res.ok,
                  importedCount: res.importedCount,
                  error: res.error,
                };
              }}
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
              onResolveTakedown={async (id, decision) => {
                await mockApi.resolveTakedown(id, decision);
                await refreshSnapshot();
                showToast(`Takedown ${decision.toLowerCase()}`);
              }}
              onCreateGrant={async (input) => {
                const res = await mockApi.createGrant(input);
                if (res.ok) {
                  await refreshSnapshot();
                  showToast('Cross-school RLS grant activated');
                }
                return { ok: res.ok, error: res.error };
              }}
              onRevokeGrant={async (id) => {
                await mockApi.revokeGrant(id);
                await refreshSnapshot();
                showToast('Cross-school grant revoked');
              }}
              onUpdateContentStatus={async (
                id: string,
                nextStatus: WorkflowStatus
              ) => {
                await mockApi.updateContentStatus(id, nextStatus);
                await refreshSnapshot();
                showToast(`Content status updated to ${nextStatus}`);
              }}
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
              pageTitle: 'Pending Paper Submissions',
              mobileSubtitle: 'Academia · HOD',
              showSearch: false,
              showNotifications: false,
              mobileHeaderAction: {
                label: 'Dashboard',
                onClick: () => navigate('/hod'),
                variant: 'secondary',
              },
            },
            <HodSubmissionsPage submissions={appState.hodSubmissions} />
          ))}
        />

        <Route
          path="/hod/papers/:paperId/review"
          element={
            RequireRole({ allowedRoles: ['HOD'] }, (
              !isAuthenticated ? (
                <Navigate to="/login" replace />
              ) : (
                <HodPaperReviewPage
                  submissions={appState.hodSubmissions}
                  isDark={isDark}
                  onToggleTheme={() => setIsDark((prev) => !prev)}
                  onApprovePaper={async (submissionId) => {
                    await mockApi.approveHodSubmission(submissionId);
                    await refreshSnapshot();
                    showToast('Paper approved and published to question bank');
                  }}
                  onRejectPaper={async (submissionId, feedback) => {
                    const res = await mockApi.rejectHodSubmission(
                      submissionId,
                      feedback
                    );
                    if (res.ok) {
                      await refreshSnapshot();
                      showToast('Paper returned to teacher with feedback');
                    }
                    return { ok: res.ok, error: res.error };
                  }}
                  onFlagQuestion={async (submissionId, questionId, reason) => {
                    const res = await mockApi.flagHodQuestion(
                      submissionId,
                      questionId,
                      reason
                    );
                    if (res.ok) {
                      await refreshSnapshot();
                      showToast('Question flagged for teacher correction');
                    }
                    return { ok: res.ok, error: res.error };
                  }}
                />
              )
            ))
          }
        />

        <Route
          path="/hod/duplicates"
          element={RequireRole({ allowedRoles: ['HOD'] }, withShell(
            {
              portal: 'HOD',
              pageTitle: 'Semantic Duplicate Review',
              mobileSubtitle: `${pendingDuplicatesCount} Flagged Pairs · Academia`,
              showSearch: false,
              showNotifications: false,
              mobileHeaderAction: {
                label: 'Dashboard',
                onClick: () => navigate('/hod'),
                variant: 'secondary',
              },
            },
            <HodDuplicatesPage
              pairs={appState.duplicatePairs}
              onResolvePair={async (pairId, decision) => {
                await mockApi.resolveDuplicatePair(pairId, decision);
                await refreshSnapshot();
                showToast(
                  decision === 'Retained'
                    ? 'Both questions retained in bank'
                    : 'Pair flagged for teacher resolution'
                );
              }}
            />
          ))}
        />

        <Route
          path="/hod/reports"
          element={RequireRole({ allowedRoles: ['HOD'] }, withShell(
            {
              portal: 'HOD',
              pageTitle: 'Academic Reports',
              mobileSubtitle: 'Academia · HOD',
              showSearch: false,
              showNotifications: false,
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
            <TeacherDashboardPage
              papers={appState.teacherPapers}
              exams={appState.teacherExams}
              uploadedPapersCount={uploadedPapersCount}
              rejectedPapersCount={rejectedPapersCount}
              publishedExamsCount={publishedExamsCount}
              pendingScriptsCount={pendingScriptsCount}
            />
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
              desktopHeaderAction: {
                label: 'Return to Dashboard',
                onClick: () => navigate('/teacher'),
              },
              mobileHeaderAction: {
                label: 'Dashboard',
                onClick: () => navigate('/teacher'),
                variant: 'secondary',
              },
            },
            <TeacherUploadPage
              onCreateUpload={async (input) => {
                const res = await mockApi.createTeacherPaperUpload(input);
                if (res.ok) {
                  await refreshSnapshot();
                  showToast('Paper queued & extracted for review');
                }
                return {
                  ok: res.ok,
                  paperId: res.paperId,
                  error: res.error,
                };
              }}
            />
          ))}
        />

        <Route
          path="/teacher/papers/:paperId/extract"
          element={
            RequireRole({ allowedRoles: ['Teacher'] }, (
              !isAuthenticated ? (
                <Navigate to="/login" replace />
              ) : (
                <TeacherExtractionPage
                  papers={appState.teacherPapers}
                  isDark={isDark}
                  onToggleTheme={() => setIsDark((prev) => !prev)}
                  onSaveQuestion={async (paperId, updated) => {
                    await mockApi.saveExtractedQuestion(paperId, updated);
                    await refreshSnapshot();
                    showToast(`Saved ${updated.label} correction`);
                  }}
                  onAddMissingQuestion={async (paperId, input) => {
                    const res = await mockApi.addMissingExtractedQuestion(
                      paperId,
                      input
                    );
                    if (res.ok) {
                      await refreshSnapshot();
                      showToast(`Added ${input.label} to extraction queue`);
                    }
                    return { ok: res.ok, error: res.error };
                  }}
                  onSubmitToHod={async (paperId) => {
                    await mockApi.submitTeacherPaperToHod(paperId);
                    await refreshSnapshot();
                    showToast('Paper submitted to HOD for review');
                  }}
                />
              )
            ))
          }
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
              desktopHeaderAction: {
                label: 'Return to Dashboard',
                onClick: () => navigate('/teacher'),
              },
              mobileHeaderAction: {
                label: 'Dashboard',
                onClick: () => navigate('/teacher'),
                variant: 'secondary',
              },
            },
            <TeacherQuestionBankPage
              questions={appState.bankQuestions}
              onRequestTakedown={async (questionId, reason) => {
                const res = await mockApi.requestBankQuestionTakedown(
                  questionId,
                  reason
                );
                if (res.ok) {
                  await refreshSnapshot();
                  showToast('Takedown request submitted to School Admin');
                }
                return { ok: res.ok, error: res.error };
              }}
            />
          ))}
        />

        <Route
          path="/teacher/exams/new"
          element={
            RequireRole({ allowedRoles: ['Teacher'] }, (
              !isAuthenticated ? (
                <Navigate to="/login" replace />
              ) : (
                <TeacherExamBuilderPage
                  bankQuestions={appState.bankQuestions}
                  isDark={isDark}
                  onToggleTheme={() => setIsDark((prev) => !prev)}
                  onSaveOrPublishExam={async (input) => {
                    if (input.publish) {
                      try {
                        await publishExam(input);
                      } catch (err) {
                        return { ok: false, examId: '', error: (err as Error).message };
                      }
                    }
                    const res = await mockApi.saveOrPublishTeacherExam(input);
                    if (res.ok) {
                      await refreshSnapshot();
                      showToast(
                        input.publish
                          ? 'Examination published to students'
                          : 'Examination saved as draft'
                      );
                    }
                    return {
                      ok: res.ok,
                      examId: res.examId,
                      error: res.error,
                    };
                  }}
                />
              )
            ))
          }
        />

        <Route
          path="/teacher/exams/:examId/evaluate"
          element={
            RequireRole({ allowedRoles: ['Teacher'] }, (
              !isAuthenticated ? (
                <Navigate to="/login" replace />
              ) : (
                <TeacherEvaluationPage
                  exams={appState.teacherExams}
                  scripts={appState.subjectiveScripts}
                  isDark={isDark}
                  onToggleTheme={() => setIsDark((prev) => !prev)}
                  onSaveGrade={async (input) => {
                    const res = await mockApi.saveSubjectiveGrade(input);
                    if (res.ok) {
                      await refreshSnapshot();
                      showToast('Script grade saved');
                    }
                    return { ok: res.ok, error: res.error };
                  }}
                  onFinalizeResults={async (examId) => {
                    await mockApi.finalizeExamResults(examId);
                    await refreshSnapshot();
                    showToast('Results finalized and published');
                  }}
                />
              )
            ))
          }
        />

        {/* Student Portal Routes */}
        <Route
          path="/student"
          element={RequireRole({ allowedRoles: ['Student'] }, withShell(
            {
              portal: 'Student',
              pageTitle: 'Student Dashboard',
              mobileSubtitle: 'Academia · Class 12 CBSE',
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
            />
          ))}
        />

        <Route
          path="/student/exams"
          element={RequireRole({ allowedRoles: ['Student'] }, withShell(
            {
              portal: 'Student',
              pageTitle: 'Assigned Examinations',
              mobileSubtitle: 'Academia · Class 12 CBSE',
              showSearch: false,
              showNotifications: false,
              hideMobileThemeToggle: true,
              mobileHeaderBadge: 'Student',
            },
            <StudentExamsPage exams={appState.studentExams} />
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
              mobileSubtitle: 'Academia · Class 12 CBSE',
              showSearch: false,
              showNotifications: false,
              hideMobileThemeToggle: true,
              mobileHeaderBadge: 'Student',
            },
            <StudentResultsPage attempts={appState.studentAttempts} />
          ))}
        />

        <Route
          path="/student/bank"
          element={RequireRole({ allowedRoles: ['Student'] }, withShell(
            {
              portal: 'Student',
              pageTitle: 'Question Bank',
              mobileSubtitle: 'Academia · Class 12 CBSE',
              showSearch: false,
              showNotifications: false,
              hideMobileThemeToggle: true,
              mobileHeaderBadge: 'Student',
            },
            <StudentQuestionBankPage
              questions={appState.studentPracticeQuestions}
              onRecordPractice={async (input) => {
                await mockApi.recordStudentPracticeCheck(input);
                await refreshSnapshot();
              }}
            />
          ))}
        />

        <Route
          path="/student/performance"
          element={RequireRole({ allowedRoles: ['Student'] }, withShell(
            {
              portal: 'Student',
              pageTitle: 'Performance & AI',
              mobileSubtitle: 'Academia · Class 12 CBSE',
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
