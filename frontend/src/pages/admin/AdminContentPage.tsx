import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Plus, SlidersHorizontal } from 'lucide-react';
import { MOCK_QUESTIONS, SYLLABUS_HIERARCHY } from '../../data/mockData';
import type {
  BoardType,
  ContentGrant,
  School,
  SchoolContentItem,
  TakedownRequest,
  WorkflowStatus,
} from '../../types/academia';
import { DataTable, type DataTableColumn } from '../../components/common/DataTable';
import { FilterBar } from '../../components/common/FilterBar';
import { Modal } from '../../components/common/Modal';
import { QuestionCard } from '../../components/question-bank/QuestionCard';
import { StatusBadge } from '../../components/common/StatusBadge';

interface AdminContentPageProps {
  schools: School[];
  takedowns: TakedownRequest[];
  grants: ContentGrant[];
  contentItems: SchoolContentItem[];
  onResolveTakedown: (
    id: string,
    decision: 'Approved' | 'Dismissed'
  ) => Promise<void>;
  onCreateGrant: (input: {
    sourceSchool: string;
    targetSchool: string;
    resourceTitle: string;
    expiresAt: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onRevokeGrant: (id: string) => Promise<void>;
  onUpdateContentStatus: (
    id: string,
    nextStatus: WorkflowStatus
  ) => Promise<void>;
}

type ContentTab = 'takedowns' | 'grants' | 'status';

export const AdminContentPage: React.FC<AdminContentPageProps> = ({
  schools,
  takedowns,
  grants,
  contentItems,
  onResolveTakedown,
  onCreateGrant,
  onRevokeGrant,
  onUpdateContentStatus,
}) => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<ContentTab>('takedowns');
  const [onlyPendingTakedowns, setOnlyPendingTakedowns] = useState(false);

  // Grant Modal State
  const [grantModalOpen, setGrantModalOpen] = useState(false);
  const [sourceSchool, setSourceSchool] = useState(
    schools[0]?.name ?? 'Delhi Public Academy'
  );
  const [targetSchool, setTargetSchool] = useState(
    schools[1]?.name ?? "St. Xavier's High School"
  );
  const [resourceTitle, setResourceTitle] = useState('');
  const [expiresAt, setExpiresAt] = useState('Jun 2027');
  const [grantError, setGrantError] = useState<string | null>(null);
  const [creatingGrant, setCreatingGrant] = useState(false);

  // Cascading Syllabus Filters for Tab 3 (Board -> Class -> Subject -> Chapter -> Topic)
  const [boardFilter, setBoardFilter] = useState<'ALL' | BoardType>('ALL');
  const [classFilter, setClassFilter] = useState<'ALL' | '10' | '12'>('ALL');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [chapterFilter, setChapterFilter] = useState('ALL');
  const [topicFilter, setTopicFilter] = useState('ALL');
  const [inspectingQuestion, setInspectingQuestion] = useState(false);

  const pendingCount = takedowns.filter((t) => t.status === 'Pending').length;
  const visibleTakedowns = onlyPendingTakedowns
    ? takedowns.filter((t) => t.status === 'Pending')
    : takedowns;

  // Cascading options calculation
  const availableSubjects = (() => {
    const boards: BoardType[] =
      boardFilter === 'ALL' ? ['CBSE', 'ICSE'] : [boardFilter];
    const classes: (10 | 12)[] =
      classFilter === 'ALL' ? [10, 12] : [Number(classFilter) as 10 | 12];
    const set = new Set<string>();
    boards.forEach((b) =>
      classes.forEach((c) => {
        const subjects = SYLLABUS_HIERARCHY[b]?.[c] ?? {};
        Object.keys(subjects).forEach((sub) => set.add(sub));
      })
    );
    return Array.from(set);
  })();

  const availableChapters = (() => {
    if (subjectFilter === 'ALL') return [];
    const boards: BoardType[] =
      boardFilter === 'ALL' ? ['CBSE', 'ICSE'] : [boardFilter];
    const classes: (10 | 12)[] =
      classFilter === 'ALL' ? [10, 12] : [Number(classFilter) as 10 | 12];
    const set = new Set<string>();
    boards.forEach((b) =>
      classes.forEach((c) => {
        const chapters = SYLLABUS_HIERARCHY[b]?.[c]?.[subjectFilter] ?? {};
        Object.keys(chapters).forEach((ch) => set.add(ch));
      })
    );
    return Array.from(set);
  })();

  const availableTopics = (() => {
    if (subjectFilter === 'ALL' || chapterFilter === 'ALL') return [];
    const boards: BoardType[] =
      boardFilter === 'ALL' ? ['CBSE', 'ICSE'] : [boardFilter];
    const classes: (10 | 12)[] =
      classFilter === 'ALL' ? [10, 12] : [Number(classFilter) as 10 | 12];
    const set = new Set<string>();
    boards.forEach((b) =>
      classes.forEach((c) => {
        const topics =
          SYLLABUS_HIERARCHY[b]?.[c]?.[subjectFilter]?.[chapterFilter] ?? [];
        topics.forEach((tp) => set.add(tp));
      })
    );
    return Array.from(set);
  })();

  const filteredContentItems = contentItems.filter((item) => {
    if (boardFilter !== 'ALL' && item.board !== boardFilter) return false;
    if (classFilter !== 'ALL' && item.classLevel !== Number(classFilter))
      return false;
    if (subjectFilter !== 'ALL' && item.subject !== subjectFilter) return false;
    if (chapterFilter !== 'ALL' && item.chapter !== chapterFilter) return false;
    if (topicFilter !== 'ALL' && item.topic !== topicFilter) return false;
    return true;
  });

  const handleGrantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingGrant(true);
    const res = await onCreateGrant({
      sourceSchool,
      targetSchool,
      resourceTitle,
      expiresAt,
    });
    setCreatingGrant(false);

    if (!res.ok) {
      setGrantError(res.error ?? 'Could not create cross-school grant.');
      return;
    }

    setResourceTitle('');
    setGrantError(null);
    setGrantModalOpen(false);
  };

  const takedownColumns: DataTableColumn<TakedownRequest>[] = [
    {
      key: 'title',
      header: 'Reported Paper / Question',
      render: (t) => (
        <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
          {t.title}
        </span>
      ),
    },
    {
      key: 'sourceSchool',
      header: 'Source School',
      render: (t) => <span className="font-body text-body-sm">{t.sourceSchool}</span>,
    },
    {
      key: 'uploader',
      header: 'Uploader',
      render: (t) => <span className="font-body text-body-sm">{t.uploader}</span>,
    },
    {
      key: 'reason',
      header: 'Reason',
      render: (t) => (
        <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {t.reason}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (t) => <StatusBadge label={t.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (t) =>
        t.status === 'Pending' ? (
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => onResolveTakedown(t.id, 'Approved')}
              className="px-gutter-sm py-1 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error font-label text-label-md whitespace-nowrap cursor-pointer"
            >
              Approve Takedown
            </button>
            <button
              type="button"
              onClick={() => onResolveTakedown(t.id, 'Dismissed')}
              className="px-gutter-sm py-1 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md whitespace-nowrap cursor-pointer"
            >
              Dismiss Takedown
            </button>
          </div>
        ) : (
          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Resolved ({t.status})
          </span>
        ),
    },
  ];

  const contentColumns: DataTableColumn<SchoolContentItem>[] = [
    {
      key: 'title',
      header: 'Resource Title',
      render: (c) => (
        <div className="flex flex-col">
          <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
            {c.title}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {c.board} · Class {c.classLevel} · {c.subject} · {c.chapter}
          </span>
        </div>
      ),
    },
    {
      key: 'school',
      header: 'School',
      render: (c) => <span className="font-body text-body-sm">{c.school}</span>,
    },
    {
      key: 'questions',
      header: 'Items',
      render: (c) => (
        <span className="font-mono text-mono-sm tabular-nums">{c.questionCount}</span>
      ),
    },
    {
      key: 'status',
      header: 'Workflow Status',
      render: (c) => <StatusBadge label={c.status} />,
    },
    {
      key: 'transition',
      header: 'Governance Action',
      render: (c) => (
        <div className="flex items-center gap-gutter-xs">
          {c.status === 'Draft' && (
            <button
              type="button"
              onClick={() => onUpdateContentStatus(c.id, 'Submitted')}
              className="px-gutter-sm py-1 rounded bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint font-label text-label-md cursor-pointer"
            >
              Submit
            </button>
          )}
          {c.status === 'Submitted' && (
            <>
              <button
                type="button"
                onClick={() => onUpdateContentStatus(c.id, 'Approved')}
                className="px-gutter-sm py-1 rounded bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint font-label text-label-md cursor-pointer"
              >
                Approve
              </button>
              <button
                type="button"
                onClick={() => onUpdateContentStatus(c.id, 'Rejected')}
                className="px-gutter-sm py-1 rounded bg-light-error-tint dark:bg-dark-error-tint text-light-on-error-tint dark:text-dark-on-error-tint font-label text-label-md cursor-pointer"
              >
                Reject
              </button>
            </>
          )}
          {(c.status === 'Approved' || c.status === 'Rejected') && (
            <button
              type="button"
              onClick={() => onUpdateContentStatus(c.id, 'Draft')}
              className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
            >
              Revert to Draft
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm lg:gap-gutter-md">
        <div className="hidden sm:flex flex-col gap-1">
          <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Content Governance &amp; Cross-School Sharing
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Resolve flagged takedown requests and manage cross-school question bank grants.
          </p>
        </div>

        <div className="flex items-center gap-gutter-sm shrink-0">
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
            onClick={() => {
              setGrantError(null);
              setGrantModalOpen(true);
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Grant Cross-School Access</span>
          </button>
        </div>
      </div>

      {/* Tabs & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm border-b border-light-outline dark:border-dark-outline pb-gutter-sm">
        <div className="flex items-center gap-gutter-xs sm:gap-gutter-sm overflow-x-auto pb-1 sm:pb-0" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'takedowns'}
            onClick={() => setActiveTab('takedowns')}
            className={`shrink-0 px-gutter-sm sm:px-gutter-md py-1.5 sm:py-gutter-sm rounded font-label text-label-md sm:text-label-lg whitespace-nowrap cursor-pointer transition-colors duration-state-change ${
              activeTab === 'takedowns'
                ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                : 'bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-hover'
            }`}
          >
            Takedown Requests ({pendingCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'grants'}
            onClick={() => setActiveTab('grants')}
            className={`shrink-0 px-gutter-sm sm:px-gutter-md py-1.5 sm:py-gutter-sm rounded font-label text-label-md sm:text-label-lg whitespace-nowrap cursor-pointer transition-colors duration-state-change ${
              activeTab === 'grants'
                ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                : 'bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-hover'
            }`}
          >
            Cross-School Content Grants ({grants.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'status'}
            onClick={() => setActiveTab('status')}
            className={`shrink-0 px-gutter-sm sm:px-gutter-md py-1.5 sm:py-gutter-sm rounded font-label text-label-md sm:text-label-lg whitespace-nowrap cursor-pointer transition-colors duration-state-change ${
              activeTab === 'status'
                ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                : 'bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-hover'
            }`}
          >
            All School Content Status
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveTab('takedowns');
            setOnlyPendingTakedowns((prev) => !prev);
          }}
          className={`hidden sm:inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded border font-label text-label-md whitespace-nowrap cursor-pointer transition-colors duration-state-change ${
            onlyPendingTakedowns
              ? 'bg-light-accent-tint dark:bg-dark-accent-tint border-light-accent text-light-on-accent-tint dark:text-dark-on-accent-tint'
              : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline dark:border-dark-outline'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
          <span>
            {onlyPendingTakedowns ? 'Showing Pending Only' : 'Review Takedown Requests'}
          </span>
        </button>
      </div>

      {/* Tab 1: Takedown Requests */}
      {activeTab === 'takedowns' && (
        <>
          <section className="lg:bg-light-surface-container lg:dark:bg-dark-surface-container lg:border lg:border-light-outline lg:dark:border-dark-outline lg:rounded-md lg:p-gutter-md flex flex-col gap-gutter-md">
            {/* Desktop Table */}
            <div className="hidden md:block">
              <DataTable
                columns={takedownColumns}
                rows={visibleTakedowns}
                getRowKey={(t) => t.id}
              />
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden flex flex-col gap-gutter-sm">
              {visibleTakedowns.map((t) => (
                <article
                  key={t.id}
                  className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-xs"
                >
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-title text-title-md">{t.shortTitle}</span>
                    <StatusBadge label={t.status} />
                  </div>
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {t.sourceSchool} · {t.uploader}
                  </span>
                  <span className="font-body text-body-sm">Reason: {t.reason}</span>
                  {t.status === 'Pending' && (
                    <div className="grid grid-cols-2 gap-gutter-xs pt-gutter-xs">
                      <button
                        type="button"
                        onClick={() => onResolveTakedown(t.id, 'Approved')}
                        className="px-gutter-sm py-1.5 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error font-label text-label-md cursor-pointer"
                      >
                        Approve Takedown
                      </button>
                      <button
                        type="button"
                        onClick={() => onResolveTakedown(t.id, 'Dismissed')}
                        className="px-gutter-sm py-1.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>

            {/* Inspect Flagged Question Preview toggle */}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setInspectingQuestion((prev) => !prev)}
                className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
              >
                {inspectingQuestion
                  ? 'Hide Flagged Question Preview'
                  : 'Inspect Flagged Question (Q14 · Gauss’s Law)'}
              </button>
            </div>
            {inspectingQuestion && MOCK_QUESTIONS[0] && (
              <QuestionCard question={MOCK_QUESTIONS[0]} />
            )}
          </section>

          {/* Bottom Card: Active Cross-School Grants */}
          <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between border-b border-light-outline dark:border-dark-outline pb-gutter-sm">
              <h2 className="font-headline text-headline-sm">
                Active Cross-School Grants ({grants.length})
              </h2>
              <span className="hidden sm:inline font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Read-only RLS scoped sharing
              </span>
            </header>

            {grants.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No active cross-school grants configured.
              </p>
            ) : (
              <ul className="flex flex-col divide-y divide-light-outline dark:divide-dark-outline">
                {grants.map((g) => (
                  <li
                    key={g.id}
                    className="py-gutter-sm flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm sm:gap-gutter-md"
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="font-title text-title-md">
                        {g.sourceSchool} → {g.targetSchool}
                      </span>
                      <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {g.resourceTitle} · Granted by {g.grantedBy} · Expires {g.expiresAt}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRevokeGrant(g.id)}
                      className="self-start sm:self-center px-gutter-md py-1.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-error dark:text-dark-error font-label text-label-md hover:bg-light-error-tint dark:hover:bg-dark-error-tint whitespace-nowrap cursor-pointer"
                    >
                      Revoke Grant
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {/* Tab 2: Cross-School Content Grants */}
      {activeTab === 'grants' && (
        <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md">
          <header className="flex items-center justify-between border-b border-light-outline dark:border-dark-outline pb-gutter-sm">
            <h2 className="font-headline text-headline-sm">
              Cross-School Content Grants ({grants.length})
            </h2>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Row-level security enforced
            </span>
          </header>

          {grants.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              All grants have been revoked. Use &ldquo;Grant Cross-School Access&rdquo; to create a new grant.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-light-outline dark:divide-dark-outline">
              {grants.map((g) => (
                <li
                  key={g.id}
                  className="py-gutter-sm flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="font-title text-title-md">
                      {g.sourceSchool} → {g.targetSchool}
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {g.resourceTitle} · Granted by {g.grantedBy} · Expires {g.expiresAt}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRevokeGrant(g.id)}
                    className="self-start sm:self-center px-gutter-md py-1.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-error dark:text-dark-error font-label text-label-md hover:bg-light-error-tint dark:hover:bg-dark-error-tint whitespace-nowrap cursor-pointer"
                  >
                    Revoke Grant
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Tab 3: All School Content Status with Cascading FilterBar */}
      {activeTab === 'status' && (
        <div className="flex flex-col gap-gutter-md">
          <FilterBar>
            <label className="md:col-span-2 flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Board
              </span>
              <select
                value={boardFilter}
                onChange={(e) => {
                  setBoardFilter(e.target.value as 'ALL' | BoardType);
                  setSubjectFilter('ALL');
                  setChapterFilter('ALL');
                  setTopicFilter('ALL');
                }}
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm"
              >
                <option value="ALL">All Boards</option>
                <option value="CBSE">CBSE</option>
                <option value="ICSE">ICSE</option>
              </select>
            </label>

            <label className="md:col-span-2 flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Class
              </span>
              <select
                value={classFilter}
                onChange={(e) => {
                  setClassFilter(e.target.value as 'ALL' | '10' | '12');
                  setSubjectFilter('ALL');
                  setChapterFilter('ALL');
                  setTopicFilter('ALL');
                }}
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm"
              >
                <option value="ALL">Classes 10 &amp; 12</option>
                <option value="10">Class 10</option>
                <option value="12">Class 12</option>
              </select>
            </label>

            <label className="md:col-span-3 flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Subject
              </span>
              <select
                value={subjectFilter}
                onChange={(e) => {
                  setSubjectFilter(e.target.value);
                  setChapterFilter('ALL');
                  setTopicFilter('ALL');
                }}
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm"
              >
                <option value="ALL">All Subjects</option>
                {availableSubjects.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
            </label>

            <label className="md:col-span-3 flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Chapter
              </span>
              <select
                value={chapterFilter}
                disabled={subjectFilter === 'ALL'}
                onChange={(e) => {
                  setChapterFilter(e.target.value);
                  setTopicFilter('ALL');
                }}
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm disabled:opacity-50"
              >
                <option value="ALL">All Chapters</option>
                {availableChapters.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </label>

            <label className="md:col-span-2 flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Topic
              </span>
              <select
                value={topicFilter}
                disabled={chapterFilter === 'ALL'}
                onChange={(e) => setTopicFilter(e.target.value)}
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm disabled:opacity-50"
              >
                <option value="ALL">All Topics</option>
                {availableTopics.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </select>
            </label>
          </FilterBar>

          <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md">
            <DataTable
              columns={contentColumns}
              rows={filteredContentItems}
              getRowKey={(c) => c.id}
              emptyState={
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant text-center">
                  No question banks match the selected syllabus hierarchy.
                </p>
              }
            />
          </section>
        </div>
      )}

      {/* Grant Cross-School Access Modal */}
      <Modal
        isOpen={grantModalOpen}
        title="Grant Cross-School Access"
        subtitle="Provision read-only PostgreSQL RLS sharing between institutions"
        onClose={() => setGrantModalOpen(false)}
      >
        <form onSubmit={handleGrantSubmit} className="flex flex-col gap-gutter-md">
          {grantError && (
            <div
              role="alert"
              className="flex items-start gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-error-tint dark:bg-dark-error-tint border border-light-error/40 text-light-on-error-tint dark:text-dark-on-error-tint"
            >
              <AlertCircle className="w-4 h-4 text-light-error dark:text-dark-error mt-0.5 shrink-0" />
              <span className="font-body text-body-sm">{grantError}</span>
            </div>
          )}

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Source School (Owner)</span>
            <select
              value={sourceSchool}
              onChange={(e) => {
                setSourceSchool(e.target.value);
                if (grantError) setGrantError(null);
              }}
              className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm"
            >
              {schools.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Target School (Recipient)</span>
            <select
              value={targetSchool}
              onChange={(e) => {
                setTargetSchool(e.target.value);
                if (grantError) setGrantError(null);
              }}
              className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm"
            >
              {schools.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Question Bank / Resource</span>
            <input
              type="text"
              value={resourceTitle}
              onChange={(e) => {
                setResourceTitle(e.target.value);
                if (grantError) setGrantError(null);
              }}
              placeholder="e.g., Class 12 Physics PYQ Bank"
              className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-md py-gutter-sm font-body text-body-sm"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Expiration</span>
            <input
              type="text"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              placeholder="Jun 2027"
              className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-md py-gutter-sm font-body text-body-sm"
            />
          </label>

          <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">
            <button
              type="button"
              onClick={() => setGrantModalOpen(false)}
              className="px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingGrant}
              className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer disabled:opacity-60"
            >
              {creatingGrant ? 'Creating...' : 'Grant Access'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
};
