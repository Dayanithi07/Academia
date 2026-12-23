// Warms the browser cache for the pages a user is likely to open next: the data of the other
// sidebar pages (after the dashboard has painted) and the chunk + data of a link being hovered.
// Only cacheable GET paths are fetched; apiRequest itself skips anything that is still fresh.
import { readRule } from './cachePolicy';
import { apiRequest, getAccessToken } from '../services/apiClient';

type Portal = 'Admin' | 'HOD' | 'Teacher' | 'Student';

interface RoutePlan {
  data: string[];
  chunk?: () => Promise<unknown>;
}

const PLANS: Record<string, RoutePlan> = {
  '/admin': { data: ['/admin/schools', '/admin/users', '/admin/takedowns', '/admin/audit-logs', '/admin/telemetry'], chunk: () => import('../pages/admin/AdminDashboardPage') },
  '/admin/schools': { data: ['/admin/schools'], chunk: () => import('../pages/admin/AdminSchoolsPage') },
  '/admin/users': { data: ['/admin/users'], chunk: () => import('../pages/admin/AdminUsersPage') },
  '/admin/content': { data: ['/admin/schools', '/admin/takedowns', '/admin/grants', '/admin/content'], chunk: () => import('../pages/admin/AdminContentPage') },
  '/admin/monitoring': { data: ['/admin/audit-logs', '/admin/telemetry'], chunk: () => import('../pages/admin/AdminMonitoringPage') },
  '/hod': { data: ['/hod/submissions', '/hod/duplicates', '/teacher/papers', '/hod/question-edits'], chunk: () => import('../pages/hod/HodDashboardPage') },
  '/hod/submissions': { data: ['/teacher/papers', '/hod/question-edits'], chunk: () => import('../pages/workflow/HodQueuePage') },
  '/hod/duplicates': { data: ['/hod/duplicates'], chunk: () => import('../pages/workflow/DataRoutes') },
  '/hod/reports': { data: ['/hod/reports'], chunk: () => import('../pages/hod/HodReportsPage') },
  '/teacher': { data: ['/teacher/papers', '/teacher/exams'], chunk: () => import('../pages/workflow/DataRoutes') },
  '/teacher/upload': { data: ['/teacher/papers'], chunk: () => import('../pages/workflow/UploadPaperPage') },
  '/teacher/bank': { data: ['/question-bank'], chunk: () => import('../pages/workflow/DataRoutes') },
  '/teacher/exams/new': { data: ['/teacher/exams'], chunk: () => import('../pages/workflow/BuildExamPage') },
  '/teacher/evaluate': { data: ['/teacher/exams'], chunk: () => import('../pages/teacher/TeacherScriptsPage') },
  '/student': { data: ['/student/exams', '/student/results', '/student/performance', '/student/recommendations'], chunk: () => import('../pages/student/StudentDashboardPage') },
  '/student/exams': { data: ['/student/exams', '/student/results'], chunk: () => import('../pages/student/StudentExamsPage') },
  '/student/results': { data: ['/student/results'], chunk: () => import('../pages/student/StudentResultsPage') },
  '/student/bank': { data: [], chunk: () => import('../pages/workflow/StudentBankPage') },
  '/student/performance': { data: ['/student/performance', '/student/recommendations'], chunk: () => import('../pages/student/StudentPerformancePage') },
};

const SIDEBAR: Record<Portal, string[]> = {
  Admin: ['/admin', '/admin/schools', '/admin/users', '/admin/content', '/admin/monitoring'],
  HOD: ['/hod', '/hod/submissions', '/hod/duplicates', '/hod/reports'],
  Teacher: ['/teacher', '/teacher/upload', '/teacher/bank', '/teacher/exams/new', '/teacher/evaluate'],
  Student: ['/student', '/student/exams', '/student/results', '/student/bank', '/student/performance'],
};

const MAX_PARALLEL = 2;
const queue: string[] = [];
let running = 0;

function pump(): void {
  while (running < MAX_PARALLEL && queue.length > 0) {
    const path = queue.shift() as string;
    running += 1;
    apiRequest(path)
      .catch(() => undefined) // a failed warm-up is invisible; the page will ask again itself
      .finally(() => {
        running -= 1;
        pump();
      });
  }
}

/** Queues a cacheable GET path for a background read (two at a time). */
export function prefetch(path: string): void {
  if (!readRule(path) || queue.includes(path) || !getAccessToken()) return;
  queue.push(path);
  pump();
}

/** Loads the route's code and data ahead of the click. */
export function prefetchRoute(path: string): void {
  const plan = PLANS[path];
  if (!plan) return;
  void plan.chunk?.().catch(() => undefined);
  plan.data.forEach(prefetch);
}

/** Warms every sidebar page of the role when the browser is idle; returns a cancel function. */
export function prefetchPortal(portal: Portal): () => void {
  const warm = () => SIDEBAR[portal].forEach((path) => PLANS[path]?.data.forEach(prefetch));
  if (typeof window.requestIdleCallback === 'function') {
    const handle = window.requestIdleCallback(warm, { timeout: 4000 });
    return () => window.cancelIdleCallback(handle);
  }
  const handle = window.setTimeout(warm, 1500);
  return () => window.clearTimeout(handle);
}
