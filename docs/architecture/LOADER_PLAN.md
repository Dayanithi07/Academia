# Frontend Loader Architecture & Rollout Plan

> **Owner:** `@loaders-architect`
> **Implementation:** [`frontend/src/components/common/Loader.tsx`](../../frontend/src/components/common/Loader.tsx)
> **Rule of Thumb:** Use **Skeletons** for initial data fetches and layout-preserving structural loading (stat cards, tables, lists, question cards). Use **Spinners** for user-triggered mutations, button submissions, modal actions, and blocking route/exam transitions.

---

## 1. Component API (`frontend/src/components/common/Loader.tsx`)

### Skeleton Components (Data & Structural Loading)
| Export | Props | Purpose |
| :--- | :--- | :--- |
| `Skeleton` | `className?: string`, `rounded?: 'sm' \| 'md' \| 'lg' \| 'full'` | Base animated block using `bg-light-outline/70 dark:bg-dark-outline/80` and `motion-safe:animate-pulse`. |
| `SkeletonText` | `lines?: number`, `lastLineWidth?: string`, `className?: string` | Multi-line text placeholder for paragraphs, stems, and descriptions. |
| `SkeletonCard` | `hasBadge?: boolean`, `hasProgress?: boolean`, `lines?: number`, `className?: string` | Matches `StatCard` and dashboard summary cards. |
| `SkeletonTable` | `rows?: number`, `columns?: number`, `compact?: boolean`, `showHeader?: boolean`, `className?: string` | Matches `DataTable` surface, header, and row dividers. |
| `SkeletonList` | `items?: number`, `variant?: 'row' \| 'question'`, `className?: string` | `'row'` for compact feeds/audit rows; `'question'` for `QuestionCard` / review items. |

### Spinner Components (Actions, Buttons & Overlays)
| Export | Props | Purpose |
| :--- | :--- | :--- |
| `Spinner` | `size?: 'xs' \| 'sm' \| 'md' \| 'lg'`, `tone?: 'current' \| 'accent' \| 'primary' \| 'muted'`, `label?: string`, `className?: string` | Inline spinner for buttons and compact indicators. `tone="current"` inherits button text color. |
| `SectionSpinner` | `label?: string`, `size?: 'sm' \| 'md' \| 'lg'`, `minHeightClass?: string`, `className?: string` | Centered spinner for modal bodies, drawers, or async panels without a fixed skeleton shape. |
| `OverlaySpinner` | `active?: boolean`, `fullScreen?: boolean`, `label?: string`, `className?: string` | Blocking overlay for full-screen bootstraps, live exam initialization, or form locks. |

---

## 2. Page-by-Page Audit & Wiring Matrix

### A. Admin Portal (`@admin-ui`)
| Page | Skeleton Loader Locations (Initial Fetch) | Spinner Loader Locations (Mutations / Actions) |
| :--- | :--- | :--- |
| `admin/AdminDashboardPage.tsx` | 4x `SkeletonCard` for KPI `StatCard` grid (`liveSchools`, `liveUsers`, `liveTakedowns`); `SkeletonTable` (`rows={5}`, `columns={4}`) for Recent Audit Logs when `isLoading` is true. | N/A (read-only overview). |
| `admin/AdminSchoolsPage.tsx` | `SkeletonTable` (`rows={5}`, `columns={6}`) while `liveSchools` query `isLoading` is true. | `Spinner size="xs"` inside **Save School** submit button when `saving` is true (`disabled={saving}`). |
| `admin/AdminUsersPage.tsx` | `SkeletonTable` (`rows={6}`, `columns={5}`) for Users `DataTable` while `liveUsers` `isLoading` is true; `SkeletonList` (`items={3}`, `variant="row"`) inside Pending Approvals modal while `pendingRequests` loads. | `Spinner size="xs"` in **Save User** modal submit (`saving`), **Approve / Reject** buttons (`decideMutation.isPending`), and **Bulk Import CSV** submit. |
| `admin/AdminContentPage.tsx` | `SkeletonTable` (`rows={5}`, `columns={5}`) for Takedown Requests, Cross-School Grants, and All School Content tabs when `liveTakedowns` / `liveGrants` / `liveSchools` `isLoading` is true. | `Spinner size="xs"` in Takedown Drawer **Approve / Dismiss** action buttons and **Grant Access** modal submit button. |
| `admin/AdminMonitoringPage.tsx` | `SkeletonCard` grid for telemetry KPIs and `SkeletonTable` / `SkeletonList` for audit log entries during initial `useQuery` `isLoading`. | `Refresh` button already spins `RefreshCw` on `isFetching`; `SectionSpinner` inside Telemetry Snapshot modal if fetching detail. |

### B. Auth & Registration (`@admin-ui` / `@dropdown-admin-common`)
| Page | Skeleton Loader Locations | Spinner Loader Locations |
| :--- | :--- | :--- |
| `auth/LoginPage.tsx` | N/A (static login form). | `Spinner size="xs"` inside **Login** button when `submitting` is true, and inside **Forgot Password** modal submit button. |
| `CreateAccountPage.tsx` & `create-student-account/CreateStudentAccount.tsx` | N/A (form). | Already uses `Loader2` (`animate-spin`) on OTP Send, OTP Verify, and Submit Request CTAs; optionally swap to `<Spinner size="xs" />` for consistency. |

### C. HOD Portal (`@dropdown-hod-teacher`)
| Page | Skeleton Loader Locations (Initial Fetch) | Spinner Loader Locations (Mutations / Actions) |
| :--- | :--- | :--- |
| `hod/HodDashboardPage.tsx` | `SkeletonCard` grid for KPI summary cards; `SkeletonList` (`items={4}`, `variant="row"`) for pending submissions & duplicate queue when `liveSubmissions` / `liveDuplicates` `isLoading` is true. | N/A (navigation hub). |
| `hod/HodSubmissionsPage.tsx` | `SkeletonTable` (`rows={5}`, `columns={5}`) on desktop (`md:block`) and `SkeletonList` (`items={4}`) on mobile (`md:hidden`) when parent/query loading state is active. | N/A (navigation to review). |
| `hod/HodPaperReviewPage.tsx` | `SkeletonList` (`items={4}`, `variant="question"`) for extracted question list when paper is loading. | `Spinner size="xs"` on **Approve Paper**, **Confirm Reject**, and **Flag Question** modal submit buttons when `submitting` is true. |
| `hod/HodDuplicatesPage.tsx` | `SkeletonList` (`items={2}`, `variant="question"`) for side-by-side duplicate pair comparison while loading. | `Spinner size="xs"` on **Retain Both** and **Flag Duplicate** action buttons when `submitting` is true. |
| `hod/HodReportsPage.tsx` | `SkeletonCard` for subject summary cards and `SkeletonTable` (`rows={5}`, `columns={4}`) for topic gap table while `liveReport` `isLoading` is true. | `Spinner size="xs"` on any async export/refresh trigger if added. |

### D. Teacher Portal (`@dropdown-hod-teacher`)
| Page | Skeleton Loader Locations (Initial Fetch) | Spinner Loader Locations (Mutations / Actions) |
| :--- | :--- | :--- |
| `teacher/TeacherDashboardPage.tsx` | 4x `SkeletonCard` for KPI row; `SkeletonList` (`items={3}`, `variant="row"`) for recent papers and pending evaluations while loading. | N/A (navigation hub). |
| `teacher/TeacherUploadPage.tsx` | N/A (upload form). | `Spinner size="xs"` inside **Upload & Process** submit button when `submitting` is true; optional `OverlaySpinner` on the dropzone during AI extraction. |
| `teacher/TeacherExtractionPage.tsx` | `SkeletonList` (`items={4}`, `variant="question"`) while extracted items load. | `Spinner size="xs"` on **Save Question**, **Submit to HOD**, and **Add Question** modal submit buttons when `submitting` is true. |
| `teacher/TeacherQuestionBankPage.tsx` | `SkeletonList` (`items={5}`, `variant="question"`) for question bank cards while loading. | `Spinner size="xs"` on **Submit Takedown Request** modal button. |
| `teacher/TeacherExamBuilderPage.tsx` | `SkeletonList` (`items={4}`, `variant="question"`) for picked questions & Question Picker modal list while loading. | `Spinner size="xs"` on **Save Draft** and **Publish Exam** buttons when `submitting` is true. |
| `teacher/TeacherEvaluationPage.tsx` | `SkeletonList` (`items={3}`, `variant="row"`) for student scripts list and `SkeletonText` for answer preview while loading. | `Spinner size="xs"` on **Save Marks** and **Finalize Evaluation** buttons when `submitting` is true. |

### E. Student & Workflow Portals (`@dropdown-student-workflow`)
| Page | Skeleton Loader Locations (Initial Fetch) | Spinner Loader Locations (Mutations / Actions) |
| :--- | :--- | :--- |
| `student/StudentDashboardPage.tsx` | `SkeletonCard` for hero banner + 3x `SkeletonCard` for KPI cards + `SkeletonList` (`items={3}`) for upcoming exams & recent results while loading. | N/A. |
| `student/StudentExamsPage.tsx` | `SkeletonList` (`items={3}`, `variant="row"`) for available/upcoming exams while loading. | `Spinner size="xs"` on **Start Exam** if async pre-check is used. |
| `student/LiveExamRoute.tsx` & `student/StudentLiveExamPage.tsx` | `OverlaySpinner fullScreen label="Loading your paper..."` in `LiveExamRoute` (replacing plain text div at line 37). | `Spinner size="xs"` on **Confirm Final Submit** button when `submitting` is true; `Spinner size="xs"` for autosave indicator if shown. |
| `student/StudentResultsPage.tsx` | 4x `SkeletonCard` for score summary + `SkeletonTable` (`rows={5}`, `columns={4}`) for question-wise breakdown while loading. | N/A. |
| `student/StudentPerformancePage.tsx` | 2x `SkeletonCard` for mastery/weakness panels + `SkeletonList` (`items={4}`) for subject breakdown while loading. | N/A. |
| `student/StudentQuestionBankPage.tsx` | `SkeletonList` (`items={5}`, `variant="question"`) for practice feed while loading. | `Spinner size="xs"` on **Check Answer** button during async check (`handleCheckAnswer`). |
| `workflow/HodQueuePage.tsx` | `SkeletonList` (`items={4}`, `variant="row"`) while queue items load (`items === null`). | N/A. |
| `workflow/PaperReviewPage.tsx` | `SkeletonList` (`items={4}`, `variant="question"`) when `!paper` (replacing `"Loading paper..."` title). | `Spinner size="xs"` on **Save changes**, **Submit to HOD**, **Approve into question bank**, and **Return to teacher** buttons when `busy` is true. |
| `workflow/BuildExamPage.tsx` | `SkeletonList` (`items={4}`, `variant="question"`) while approved questions load. | `Spinner size="xs"` on **Publish** button when `busy` is true. |
| `workflow/StudentBankPage.tsx` | `SkeletonList` (`items={4}`, `variant="question"`) when `!error && questions === null` (replacing `<p>Loading questions...</p>`). | N/A. |
| `workflow/UploadPaperPage.tsx` | N/A (upload form). | `Spinner size="xs"` on **Upload and extract** submit button when `busy` is true. |
| `App.tsx` (root shell) | N/A. | `OverlaySpinner fullScreen label="Loading Academia Console..."` for Suspense fallback and initial `!appState` bootstrap. |

---

## 3. Usage Examples

```tsx
import {
  SkeletonCard,
  SkeletonTable,
  SkeletonList,
  Spinner,
  SectionSpinner,
  OverlaySpinner,
} from '../../components/common/Loader';

// 1. Initial table fetch
{isLoading ? (
  <SkeletonTable rows={5} columns={5} />
) : (
  <DataTable columns={columns} rows={rows} getRowKey={(r) => r.id} />
)}

// 2. KPI grid fetch
{isLoading ? (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
    {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
  </div>
) : (
  /* StatCards */
)}

// 3. Question list fetch
{isLoading ? <SkeletonList items={4} variant="question" /> : /* QuestionCards */}

// 4. Button submission spinner
<button type="submit" disabled={saving} className="...">
  {saving && <Spinner size="xs" />}
  <span>{saving ? 'Saving...' : 'Save School'}</span>
</button>
```
