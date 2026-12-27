import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Eye,
  Plus,
  Search,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { SYLLABUS_HIERARCHY } from '../../constants/academia';
import { useApi, apiKey } from '../../lib/useApi';
import { useSessionState } from '../../lib/useSessionState';
import { apiRequest } from '../../services/apiClient';
import type {
  BoardType,
  ContentGrant,
  School,
  SchoolContentItem,
  TakedownRequest,
  WorkflowStatus,
} from '../../types/academia';
import { CustomSelect } from '../../components/common/CustomSelect';
import { DataTable, type DataTableColumn } from '../../components/common/DataTable';
import { FilterBar } from '../../components/common/FilterBar';
import { SkeletonList, SkeletonTable, Spinner } from '../../components/common/Loader';
import { Modal } from '../../components/common/Modal';
import { StatusBadge } from '../../components/common/StatusBadge';

interface AdminContentPageProps {
  schools: School[];
  takedowns: TakedownRequest[];
  grants: ContentGrant[];
  contentItems: SchoolContentItem[];
}

type ContentTab = 'takedowns' | 'grants' | 'status';

interface SchoolContentItemOut {
  id: string;
  title: string;
  school_id: string;
  school: string;
  board: BoardType;
  class_level: 10 | 12;
  subject: string;
  chapter: string;
  topic: string;
  question_count: number;
  status: WorkflowStatus;
  flag_state: 'None' | 'Flagged' | 'Taken Down';
  updated_at: string;
}

interface EmptyStateCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  onResetFilters?: () => void;
}

const EmptyStateCard: React.FC<EmptyStateCardProps> = ({
  icon,
  title,
  description,
  onResetFilters,
}) => (
  <div className="flex flex-col items-center justify-center text-center py-gutter-xl px-gutter-md gap-gutter-sm">
    <div className="w-11 h-11 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant">
      {icon}
    </div>
    <div className="flex flex-col gap-1 max-w-md">
      <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
        {title}
      </h3>
      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
        {description}
      </p>
    </div>
    {onResetFilters && (
      <button
        type="button"
        onClick={onResetFilters}
        className="mt-gutter-xs px-gutter-md py-1.5 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md cursor-pointer"
      >
        Clear Filters
      </button>
    )}
  </div>
);

export const AdminContentPage: React.FC<AdminContentPageProps> = ({
  schools: propSchools,
  takedowns: propTakedowns,
  grants: propGrants,
  contentItems: propContentItems,
}) => {
  const queryClient = useQueryClient();
  const { data: liveSchools, isLoading: schoolsLoading } = useApi<School[]>('/admin/schools');
  const { data: liveTakedowns, isLoading: takedownsLoading } = useApi<TakedownRequest[]>('/admin/takedowns');
  const { data: liveGrants, isLoading: grantsLoading } = useApi<ContentGrant[]>('/admin/grants');
  const { data: liveContent, isLoading: contentLoading } = useApi<SchoolContentItemOut[]>('/admin/content');

  const schools =
    liveSchools && liveSchools.length > 0 ? liveSchools : propSchools;
  const takedowns = liveTakedowns ?? propTakedowns;
  const grants = liveGrants ?? propGrants;
  const contentItems: SchoolContentItem[] = liveContent
    ? liveContent.map((item) => ({
        id: item.id,
        title: item.title,
        school: item.school,
        board: item.board,
        classLevel: item.class_level,
        subject: item.subject,
        chapter: item.chapter,
        topic: item.topic,
        questionCount: item.question_count,
        status: item.status,
        flagState: item.flag_state,
        updatedAt: item.updated_at,
      }))
    : propContentItems;

  const updateContentMutation = useMutation({
    mutationFn: ({
      itemId,
      status,
      hodFeedback,
    }: {
      itemId: string;
      status: WorkflowStatus;
      hodFeedback?: string;
    }) =>
      apiRequest<SchoolContentItemOut>(`/admin/content/${itemId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          ...(hodFeedback ? { hod_feedback: hodFeedback } : {}),
        }),
      }),
    onMutate: () => {
      setActionError(null);
      setStatusMessage(null);
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: apiKey('/admin/content') });
      setStatusMessage(`Content status updated to ${variables.status}.`);
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : 'Could not update content status.'
      );
    },
  });

  const [activeTab, setActiveTab] = useSessionState<ContentTab>('admin_content.activeTab', 'takedowns');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Compact search & school filter state per tab
  const [takedownSearch, setTakedownSearch] = useSessionState('admin_content.takedownSearch', '');
  const [takedownSchoolFilter, setTakedownSchoolFilter] = useSessionState('admin_content.takedownSchoolFilter', 'ALL');
  const [grantSearch, setGrantSearch] = useSessionState('admin_content.grantSearch', '');
  const [grantSchoolFilter, setGrantSchoolFilter] = useSessionState('admin_content.grantSchoolFilter', 'ALL');
  const [contentSearch, setContentSearch] = useSessionState('admin_content.contentSearch', '');
  const [contentSchoolFilter, setContentSchoolFilter] = useSessionState('admin_content.contentSchoolFilter', 'ALL');

  // Slide-over inspect drawer state
  const [inspectedTakedown, setInspectedTakedown] =
    useState<TakedownRequest | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // Grant Modal State
  const [grantModalOpen, setGrantModalOpen] = useSessionState('admin_content.grantModalOpen', false);
  const [sourceSchool, setSourceSchool] = useSessionState(
    'admin_content.sourceSchool',
    schools[0]?.name ?? 'Delhi Public Academy'
  );
  const [targetSchool, setTargetSchool] = useSessionState(
    'admin_content.targetSchool',
    schools[1]?.name ?? "St. Xavier's High School"
  );
  const [grantScopeMode, setGrantScopeMode] = useSessionState<'syllabus' | 'content'>('admin_content.grantScopeMode', 'syllabus');
  const [grantClass, setGrantClass] = useSessionState<'10' | '12'>('admin_content.grantClass', '12');
  const [grantSubject, setGrantSubject] = useSessionState('admin_content.grantSubject', 'Physics');
  const [grantContentId, setGrantContentId] = useSessionState('admin_content.grantContentId', '');
  const [expiresAt, setExpiresAt] = useSessionState('admin_content.expiresAt', '2027-06-30');
  const [grantError, setGrantError] = useState<string | null>(null);
  const [creatingGrant, setCreatingGrant] = useState(false);

  // Cascading Syllabus Filters for Tab 3 (Board -> Class -> Subject -> Chapter -> Topic)
  const [boardFilter, setBoardFilter] = useSessionState<'ALL' | BoardType>('admin_content.boardFilter', 'ALL');
  const [classFilter, setClassFilter] = useSessionState<'ALL' | '10' | '12'>('admin_content.classFilter', 'ALL');
  const [subjectFilter, setSubjectFilter] = useSessionState('admin_content.subjectFilter', 'ALL');
  const [chapterFilter, setChapterFilter] = useSessionState('admin_content.chapterFilter', 'ALL');
  const [topicFilter, setTopicFilter] = useSessionState('admin_content.topicFilter', 'ALL');

  // Sync default source/target schools when async schools arrive
  useEffect(() => {
    if (schools.length > 0 && !schools.some((s) => s.name === sourceSchool)) {
      setSourceSchool(schools[0].name);
    }
    if (schools.length > 1 && !schools.some((s) => s.name === targetSchool)) {
      setTargetSchool(schools[1].name);
    }
  }, [schools, sourceSchool, targetSchool]);

  // Close inspect drawer on Escape
  useEffect(() => {
    if (!inspectedTakedown) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectedTakedown(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [inspectedTakedown]);

  const pendingCount = takedowns.filter((t) => t.status === 'Pending').length;

  const schoolOptions = Array.from(
    new Set([
      ...schools.map((s) => s.name),
      ...takedowns.map((t) => t.sourceSchool),
      ...grants.flatMap((g) => [g.sourceSchool, g.targetSchool]),
      ...contentItems.map((c) => c.school),
    ])
  ).filter(Boolean);

  const visibleTakedowns = takedowns.filter((t) => {
    if (
      takedownSchoolFilter !== 'ALL' &&
      t.sourceSchool !== takedownSchoolFilter
    ) {
      return false;
    }
    const q = takedownSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      t.title.toLowerCase().includes(q) ||
      t.shortTitle.toLowerCase().includes(q) ||
      t.sourceSchool.toLowerCase().includes(q) ||
      t.uploader.toLowerCase().includes(q) ||
      t.reason.toLowerCase().includes(q)
    );
  });

  const visibleGrants = grants.filter((g) => {
    if (
      grantSchoolFilter !== 'ALL' &&
      g.sourceSchool !== grantSchoolFilter &&
      g.targetSchool !== grantSchoolFilter
    ) {
      return false;
    }
    const q = grantSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      g.sourceSchool.toLowerCase().includes(q) ||
      g.targetSchool.toLowerCase().includes(q) ||
      g.resourceTitle.toLowerCase().includes(q) ||
      g.grantedBy.toLowerCase().includes(q)
    );
  });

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
    if (contentSchoolFilter !== 'ALL' && item.school !== contentSchoolFilter) {
      return false;
    }
    if (boardFilter !== 'ALL' && item.board !== boardFilter) return false;
    if (classFilter !== 'ALL' && item.classLevel !== Number(classFilter)) {
      return false;
    }
    if (subjectFilter !== 'ALL' && item.subject !== subjectFilter) return false;
    if (chapterFilter !== 'ALL' && item.chapter !== chapterFilter) return false;
    if (topicFilter !== 'ALL' && item.topic !== topicFilter) return false;
    const q = contentSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.school.toLowerCase().includes(q) ||
      item.subject.toLowerCase().includes(q) ||
      item.chapter.toLowerCase().includes(q)
    );
  });

  const handleResolveTakedown = async (
    id: string,
    decision: 'Approved' | 'Dismissed'
  ) => {
    setResolvingId(id);
    setActionError(null);
    setStatusMessage(null);
    try {
      await apiRequest(`/admin/takedowns/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      await queryClient.invalidateQueries({ queryKey: apiKey('/admin/takedowns') });
      setInspectedTakedown((prev) =>
        prev && prev.id === id ? { ...prev, status: decision } : prev
      );
      setStatusMessage(`Takedown request ${decision.toLowerCase()}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not resolve takedown.');
    } finally {
      setResolvingId(null);
    }
  };

  const handleRevokeGrant = async (id: string) => {
    setRevokingId(id);
    setActionError(null);
    setStatusMessage(null);
    try {
      await apiRequest(`/admin/grants/${id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: apiKey('/admin/grants') });
      setStatusMessage('Cross-school grant revoked.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not revoke grant.');
    } finally {
      setRevokingId(null);
    }
  };

  const grantSubjectOptions = Array.from(
    new Set(
      Object.values(SYLLABUS_HIERARCHY).flatMap((byClass) =>
        Object.keys(byClass[Number(grantClass)] ?? {})
      )
    )
  );

  const approvedContentItems = contentItems.filter(
    (item) => item.status === 'Approved'
  );

  const selectedGrantContent = approvedContentItems.find(
    (item) => item.id === grantContentId
  );

  const resolvedResourceTitle =
    grantScopeMode === 'syllabus'
      ? grantSubject
        ? `Class ${grantClass} · ${grantSubject} (All Chapters)`
        : ''
      : selectedGrantContent
        ? `${selectedGrantContent.title} (Class ${selectedGrantContent.classLevel} · ${selectedGrantContent.subject})`
        : '';

  const handleGrantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceSchool || !targetSchool) {
      setGrantError('Select both source and target schools.');
      return;
    }
    if (sourceSchool === targetSchool) {
      setGrantError('Source and target schools must be different.');
      return;
    }
    if (!resolvedResourceTitle.trim()) {
      setGrantError(
        grantScopeMode === 'syllabus'
          ? 'Select a class and subject scope for this grant.'
          : 'Select an approved content item for this grant.'
      );
      return;
    }

    setCreatingGrant(true);
    setGrantError(null);
    setStatusMessage(null);
    try {
      const parsedDate = expiresAt ? new Date(`${expiresAt}T23:59:59Z`) : new Date('2027-06-30T23:59:59Z');
      const expiresIso = Number.isNaN(parsedDate.getTime())
        ? '2027-06-30T23:59:59Z'
        : parsedDate.toISOString();
      await apiRequest('/admin/grants', {
        method: 'POST',
        body: JSON.stringify({
          source_school: sourceSchool,
          target_school: targetSchool,
          resource_title: resolvedResourceTitle.trim(),
          expires_at: expiresIso,
        }),
      });
      await queryClient.invalidateQueries({ queryKey: apiKey('/admin/grants') });
      setGrantContentId('');
      setGrantModalOpen(false);
      setStatusMessage(`Created cross-school grant from ${sourceSchool} to ${targetSchool}.`);
    } catch (err) {
      setGrantError(err instanceof Error ? err.message : 'Could not create cross-school grant.');
    } finally {
      setCreatingGrant(false);
    }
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
      align: 'right',
      render: (t) => (
        <div className="inline-flex items-center justify-end gap-gutter-xs">
          <button
            type="button"
            onClick={() => setInspectedTakedown(t)}
            className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md whitespace-nowrap cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Inspect</span>
          </button>
          {t.status === 'Pending' && (
            <>
              <button
                type="button"
                disabled={resolvingId === t.id}
                onClick={() => void handleResolveTakedown(t.id, 'Approved')}
                className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error font-label text-label-md whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {resolvingId === t.id && <Spinner size="xs" />}
                <span>Approve</span>
              </button>
              <button
                type="button"
                disabled={resolvingId === t.id}
                onClick={() => void handleResolveTakedown(t.id, 'Dismissed')}
                className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {resolvingId === t.id && <Spinner size="xs" />}
                <span>Dismiss</span>
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const grantColumns: DataTableColumn<ContentGrant>[] = [
    {
      key: 'schools',
      header: 'Source → Target School',
      render: (g) => (
        <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
          {g.sourceSchool} → {g.targetSchool}
        </span>
      ),
    },
    {
      key: 'scope',
      header: 'Scope',
      render: (g) => (
        <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
          {g.resourceTitle}
        </span>
      ),
    },
    {
      key: 'grantedBy',
      header: 'Granted By',
      render: (g) => (
        <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {g.grantedBy}
        </span>
      ),
    },
    {
      key: 'expiresAt',
      header: 'Expires',
      render: (g) => (
        <span className="font-mono text-mono-sm tabular-nums">{g.expiresAt}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (g) => <StatusBadge label={g.active ? 'Active' : 'Revoked'} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (g) => (
        <button
          type="button"
          disabled={revokingId === g.id}
          onClick={() => void handleRevokeGrant(g.id)}
          className="inline-flex items-center gap-1 px-gutter-sm py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-error dark:text-dark-error font-label text-label-md hover:bg-light-error-tint dark:hover:bg-dark-error-tint whitespace-nowrap cursor-pointer disabled:opacity-60"
        >
          {revokingId === g.id && <Spinner size="xs" />}
          <span>Revoke</span>
        </button>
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
      render: (c) => {
        const isMutating =
          updateContentMutation.isPending &&
          updateContentMutation.variables?.itemId === c.id;
        return (
          <div className="flex items-center gap-gutter-xs">
            {isMutating && <Spinner size="xs" label="Updating status" />}
            {c.status === 'Draft' && (
              <button
                type="button"
                disabled={isMutating}
                onClick={() =>
                  updateContentMutation.mutate({ itemId: c.id, status: 'Submitted' })
                }
                className="px-gutter-sm py-1 rounded bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint font-label text-label-md cursor-pointer disabled:opacity-50"
              >
                Submit
              </button>
            )}
            {(c.status === 'Submitted' || (c.status as string) === 'Pending') && (
              <>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() =>
                    updateContentMutation.mutate({ itemId: c.id, status: 'Approved' })
                  }
                  className="px-gutter-sm py-1 rounded bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint font-label text-label-md cursor-pointer disabled:opacity-50"
                >
                  Approve
                </button>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() =>
                    updateContentMutation.mutate({ itemId: c.id, status: 'Rejected' })
                  }
                  className="px-gutter-sm py-1 rounded bg-light-error-tint dark:bg-dark-error-tint text-light-on-error-tint dark:text-dark-on-error-tint font-label text-label-md cursor-pointer disabled:opacity-50"
                >
                  Reject
                </button>
              </>
            )}
            {(c.status === 'Approved' || c.status === 'Rejected') && (
              <button
                type="button"
                disabled={isMutating}
                onClick={() =>
                  updateContentMutation.mutate({ itemId: c.id, status: 'Draft' })
                }
                className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer disabled:opacity-50"
              >
                Revert to Draft
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const resetTakedownFilters = () => {
    setTakedownSearch('');
    setTakedownSchoolFilter('ALL');
  };

  const resetGrantFilters = () => {
    setGrantSearch('');
    setGrantSchoolFilter('ALL');
  };

  const resetContentFilters = () => {
    setContentSearch('');
    setContentSchoolFilter('ALL');
    setBoardFilter('ALL');
    setClassFilter('ALL');
    setSubjectFilter('ALL');
    setChapterFilter('ALL');
    setTopicFilter('ALL');
  };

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

      {statusMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-success-tint dark:bg-dark-success-tint border border-light-success/40 text-light-on-success-tint dark:text-dark-on-success-tint"
        >
          <div className="flex items-center gap-gutter-sm">
            <CheckCircle2 className="w-4 h-4 text-light-success dark:text-dark-success shrink-0" />
            <span className="font-body text-body-sm">{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="font-label text-label-md hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-error-tint dark:bg-dark-error-tint border border-light-error/40 text-light-on-error-tint dark:text-dark-on-error-tint"
        >
          <div className="flex items-center gap-gutter-sm">
            <AlertCircle className="w-4 h-4 text-light-error dark:text-dark-error shrink-0" />
            <span className="font-body text-body-sm">{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="font-label text-label-md hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Unified Segmented Tabs (no horizontal overflow) */}
      <div className="flex items-center border-b border-light-outline dark:border-dark-outline pb-gutter-sm min-w-0">
        <div
          role="tablist"
          aria-label="Content governance views"
          className="flex flex-wrap w-full sm:w-auto items-center gap-1 p-1 rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'takedowns'}
            onClick={() => setActiveTab('takedowns')}
            className={`px-gutter-sm sm:px-gutter-md py-1.5 rounded font-label text-label-md sm:text-label-lg whitespace-nowrap cursor-pointer transition-colors duration-state-change ${
              activeTab === 'takedowns'
                ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover'
            }`}
          >
            Takedown Requests ({pendingCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'grants'}
            onClick={() => setActiveTab('grants')}
            className={`px-gutter-sm sm:px-gutter-md py-1.5 rounded font-label text-label-md sm:text-label-lg whitespace-nowrap cursor-pointer transition-colors duration-state-change ${
              activeTab === 'grants'
                ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover'
            }`}
          >
            Cross-School Content Grants ({grants.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'status'}
            onClick={() => setActiveTab('status')}
            className={`px-gutter-sm sm:px-gutter-md py-1.5 rounded font-label text-label-md sm:text-label-lg whitespace-nowrap cursor-pointer transition-colors duration-state-change ${
              activeTab === 'status'
                ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover'
            }`}
          >
            All School Content Status ({contentItems.length})
          </button>
        </div>
      </div>

      {/* Tab 1: Takedown Requests */}
      {activeTab === 'takedowns' && (
        <section className="lg:bg-light-surface-container lg:dark:bg-dark-surface-container lg:border lg:border-light-outline lg:dark:border-dark-outline lg:rounded-md lg:p-gutter-md flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                Review Takedown Requests
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Inspect flagged questions or papers and approve or dismiss takedown requests.
              </p>
            </div>
            <StatusBadge label={`${pendingCount} Pending`} tone={pendingCount > 0 ? 'warning' : 'success'} />
          </div>

          {/* Compact Search & School Filter Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-sm">
            <label className="relative flex-1">
              <Search
                className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={takedownSearch}
                onChange={(e) => setTakedownSearch(e.target.value)}
                placeholder="Search flagged paper, uploader, or reason..."
                aria-label="Search takedown requests"
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline pl-9 pr-gutter-md py-gutter-sm font-body text-body-sm"
              />
            </label>
            <div className="sm:w-60">
              <CustomSelect
                value={takedownSchoolFilter}
                onChange={setTakedownSchoolFilter}
                ariaLabel="Filter takedowns by school"
                options={[
                  { value: 'ALL', label: 'All Schools' },
                  ...schoolOptions.map((schoolName) => ({ value: schoolName, label: schoolName })),
                ]}
              />
            </div>
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block">
            {takedownsLoading ? (
              <SkeletonTable rows={5} columns={5} />
            ) : (
              <DataTable
                columns={takedownColumns}
                rows={visibleTakedowns}
                getRowKey={(t) => t.id}
                emptyState={
                  <EmptyStateCard
                    icon={<ShieldCheck className="w-5 h-5" aria-hidden="true" />}
                    title="No takedown requests"
                    description={
                      takedowns.length === 0
                        ? 'All flagged content has been reviewed and resolved.'
                        : 'No takedown requests match the current search or school filter.'
                    }
                    onResetFilters={
                      takedownSearch || takedownSchoolFilter !== 'ALL'
                        ? resetTakedownFilters
                        : undefined
                    }
                  />
                }
              />
            )}
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden flex flex-col gap-gutter-sm">
            {takedownsLoading ? (
              <SkeletonList items={3} variant="row" />
            ) : visibleTakedowns.length === 0 ? (
              <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded">
                <EmptyStateCard
                  icon={<ShieldCheck className="w-5 h-5" aria-hidden="true" />}
                  title="No takedown requests"
                  description={
                    takedowns.length === 0
                      ? 'All flagged content has been reviewed and resolved.'
                      : 'No takedown requests match the current search or school filter.'
                  }
                  onResetFilters={
                    takedownSearch || takedownSchoolFilter !== 'ALL'
                      ? resetTakedownFilters
                      : undefined
                  }
                />
              </div>
            ) : (
              visibleTakedowns.map((t) => (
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
                  <div className="flex flex-wrap items-center gap-gutter-xs pt-gutter-xs">
                    <button
                      type="button"
                      onClick={() => setInspectedTakedown(t)}
                      className="inline-flex items-center gap-1 px-gutter-sm py-1.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Inspect</span>
                    </button>
                    {t.status === 'Pending' && (
                      <>
                        <button
                          type="button"
                          disabled={resolvingId === t.id}
                          onClick={() => void handleResolveTakedown(t.id, 'Approved')}
                          className="inline-flex items-center gap-1 px-gutter-sm py-1.5 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error font-label text-label-md cursor-pointer disabled:opacity-60"
                        >
                          {resolvingId === t.id && <Spinner size="xs" />}
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={resolvingId === t.id}
                          onClick={() => void handleResolveTakedown(t.id, 'Dismissed')}
                          className="inline-flex items-center gap-1 px-gutter-sm py-1.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer disabled:opacity-60"
                        >
                          {resolvingId === t.id && <Spinner size="xs" />}
                          <span>Dismiss</span>
                        </button>
                      </>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      )}

      {/* Tab 2: Cross-School Grants */}
      {activeTab === 'grants' && (
        <section className="lg:bg-light-surface-container lg:dark:bg-dark-surface-container lg:border lg:border-light-outline lg:dark:border-dark-outline lg:rounded-md lg:p-gutter-md flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                Active Cross-School Grants
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Read-only PostgreSQL RLS sharing grants across registered schools.
              </p>
            </div>
            <StatusBadge label={`${grants.length} Total`} tone="accent" />
          </div>

          {/* Compact Search & School Filter Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-sm">
            <label className="relative flex-1">
              <Search
                className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={grantSearch}
                onChange={(e) => setGrantSearch(e.target.value)}
                placeholder="Search school, scope, or granter..."
                aria-label="Search cross-school grants"
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline pl-9 pr-gutter-md py-gutter-sm font-body text-body-sm"
              />
            </label>
            <div className="sm:w-60">
              <CustomSelect
                value={grantSchoolFilter}
                onChange={setGrantSchoolFilter}
                ariaLabel="Filter grants by school"
                options={[
                  { value: 'ALL', label: 'All Schools' },
                  ...schoolOptions.map((schoolName) => ({ value: schoolName, label: schoolName })),
                ]}
              />
            </div>
          </div>

          {/* Desktop Grants Table */}
          <div className="hidden md:block">
            {grantsLoading ? (
              <SkeletonTable rows={5} columns={5} />
            ) : (
              <DataTable
                columns={grantColumns}
                rows={visibleGrants}
                getRowKey={(g) => g.id}
                emptyState={
                  <EmptyStateCard
                    icon={<Share2 className="w-5 h-5" aria-hidden="true" />}
                    title="No cross-school grants"
                    description={
                      grants.length === 0
                        ? 'Use "+ Grant Cross-School Access" to provision read-only sharing between schools.'
                        : 'No grants match the current search or school filter.'
                    }
                    onResetFilters={
                      grantSearch || grantSchoolFilter !== 'ALL'
                        ? resetGrantFilters
                        : undefined
                    }
                  />
                }
              />
            )}
          </div>

          {/* Mobile Grants Cards */}
          <div className="md:hidden flex flex-col gap-gutter-sm">
            {grantsLoading ? (
              <SkeletonList items={3} variant="row" />
            ) : visibleGrants.length === 0 ? (
              <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded">
                <EmptyStateCard
                  icon={<Share2 className="w-5 h-5" aria-hidden="true" />}
                  title="No cross-school grants"
                  description={
                    grants.length === 0
                      ? 'Use "+ Grant Cross-School Access" to provision read-only sharing between schools.'
                      : 'No grants match the current search or school filter.'
                  }
                  onResetFilters={
                    grantSearch || grantSchoolFilter !== 'ALL'
                      ? resetGrantFilters
                      : undefined
                  }
                />
              </div>
            ) : (
              visibleGrants.map((g) => (
                <article
                  key={g.id}
                  className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-xs"
                >
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-title text-title-md">
                      {g.sourceSchool} → {g.targetSchool}
                    </span>
                    <StatusBadge label={g.active ? 'Active' : 'Revoked'} />
                  </div>
                  <span className="font-body text-body-sm">
                    Scope: {g.resourceTitle}
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Granted by {g.grantedBy} · Expires {g.expiresAt}
                  </span>
                  <div className="pt-gutter-xs">
                    <button
                      type="button"
                      disabled={revokingId === g.id}
                      onClick={() => void handleRevokeGrant(g.id)}
                      className="inline-flex items-center gap-1 px-gutter-md py-1.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-error dark:text-dark-error font-label text-label-md hover:bg-light-error-tint dark:hover:bg-dark-error-tint cursor-pointer disabled:opacity-60"
                    >
                      {revokingId === g.id && <Spinner size="xs" />}
                      <span>Revoke</span>
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      )}

      {/* Tab 3: All School Content with Cascading FilterBar */}
      {activeTab === 'status' && (
        <div className="flex flex-col gap-gutter-md">
          <FilterBar>
            <div className="md:col-span-2 flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Board
              </span>
              <CustomSelect
                value={boardFilter}
                ariaLabel="Filter by board"
                onChange={(v) => {
                  setBoardFilter(v as 'ALL' | BoardType);
                  setSubjectFilter('ALL');
                  setChapterFilter('ALL');
                  setTopicFilter('ALL');
                }}
                options={[
                  { value: 'ALL', label: 'All Boards' },
                  { value: 'CBSE', label: 'CBSE' },
                  { value: 'ICSE', label: 'ICSE' },
                ]}
              />
            </div>

            <div className="md:col-span-2 flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Class
              </span>
              <CustomSelect
                value={classFilter}
                ariaLabel="Filter by class"
                onChange={(v) => {
                  setClassFilter(v as 'ALL' | '10' | '12');
                  setSubjectFilter('ALL');
                  setChapterFilter('ALL');
                  setTopicFilter('ALL');
                }}
                options={[
                  { value: 'ALL', label: 'Classes 10 & 12' },
                  { value: '10', label: 'Class 10' },
                  { value: '12', label: 'Class 12' },
                ]}
              />
            </div>

            <div className="md:col-span-3 flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Subject
              </span>
              <CustomSelect
                value={subjectFilter}
                ariaLabel="Filter by subject"
                onChange={(v) => {
                  setSubjectFilter(v);
                  setChapterFilter('ALL');
                  setTopicFilter('ALL');
                }}
                options={[
                  { value: 'ALL', label: 'All Subjects' },
                  ...availableSubjects.map((sub) => ({ value: sub, label: sub })),
                ]}
              />
            </div>

            <div className="md:col-span-3 flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Chapter
              </span>
              <CustomSelect
                value={chapterFilter}
                disabled={subjectFilter === 'ALL'}
                ariaLabel="Filter by chapter"
                onChange={(v) => {
                  setChapterFilter(v);
                  setTopicFilter('ALL');
                }}
                options={[
                  { value: 'ALL', label: 'All Chapters' },
                  ...availableChapters.map((ch) => ({ value: ch, label: ch })),
                ]}
              />
            </div>

            <div className="md:col-span-2 flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Topic
              </span>
              <CustomSelect
                value={topicFilter}
                disabled={chapterFilter === 'ALL'}
                ariaLabel="Filter by topic"
                onChange={setTopicFilter}
                options={[
                  { value: 'ALL', label: 'All Topics' },
                  ...availableTopics.map((tp) => ({ value: tp, label: tp })),
                ]}
              />
            </div>
          </FilterBar>

          <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                  All School Content Status
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Monitor approval workflow across all school question banks and resources.
                </p>
              </div>
              <StatusBadge
                label={`${filteredContentItems.length} ${filteredContentItems.length === 1 ? 'Item' : 'Items'}`}
                tone="neutral"
              />
            </div>

            {/* Compact Search & School Filter Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-sm">
              <label className="relative flex-1">
                <Search
                  className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={contentSearch}
                  onChange={(e) => setContentSearch(e.target.value)}
                  placeholder="Search resource title, subject, or chapter..."
                  aria-label="Search school content"
                  className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline pl-9 pr-gutter-md py-gutter-sm font-body text-body-sm"
                />
              </label>
              <div className="sm:w-60">
                <CustomSelect
                  value={contentSchoolFilter}
                  onChange={setContentSchoolFilter}
                  ariaLabel="Filter content by school"
                  options={[
                    { value: 'ALL', label: 'All Schools' },
                    ...schoolOptions.map((schoolName) => ({ value: schoolName, label: schoolName })),
                  ]}
                />
              </div>
            </div>

            {contentLoading && !liveContent ? (
              <SkeletonTable rows={5} columns={5} />
            ) : (
              <DataTable
                columns={contentColumns}
                rows={filteredContentItems}
                getRowKey={(c) => c.id}
                emptyState={
                  <EmptyStateCard
                    icon={<BookOpen className="w-5 h-5" aria-hidden="true" />}
                    title="No school content found"
                    description={
                      contentItems.length === 0
                        ? 'No question banks have been uploaded yet.'
                        : 'No question banks match the selected filters or search query.'
                    }
                    onResetFilters={
                      contentItems.length > 0 ? resetContentFilters : undefined
                    }
                  />
                }
              />
            )}
          </section>
        </div>
      )}

      {/* Slide-Over Inspect Drawer */}
      {inspectedTakedown && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div
            className="fixed inset-0"
            onClick={() => setInspectedTakedown(null)}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="inspect-drawer-heading"
            className="relative z-10 w-full max-w-md h-full bg-light-surface-container dark:bg-dark-surface-container border-l border-light-outline dark:border-dark-outline flex flex-col justify-between shadow-xl overflow-y-auto"
          >
            <div className="flex flex-col gap-gutter-md p-gutter-lg">
              <header className="flex items-start justify-between gap-gutter-md border-b border-light-outline dark:border-dark-outline pb-gutter-sm">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-gutter-sm">
                    <h2
                      id="inspect-drawer-heading"
                      className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface"
                    >
                      Inspect Flagged Question
                    </h2>
                    <StatusBadge label={inspectedTakedown.status} />
                  </div>
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Reported {inspectedTakedown.reportedAt}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedTakedown(null)}
                  aria-label="Close preview drawer"
                  className="w-8 h-8 rounded flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </header>

              <div className="flex flex-col gap-gutter-md">
                <div className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Question / Resource Stem
                  </span>
                  <div className="p-gutter-md rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                    {inspectedTakedown.title}
                  </div>
                </div>

                <dl className="grid grid-cols-1 gap-gutter-sm bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-md">
                  <div className="flex flex-col gap-0.5">
                    <dt className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Source School
                    </dt>
                    <dd className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                      {inspectedTakedown.sourceSchool}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Uploader
                    </dt>
                    <dd className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                      {inspectedTakedown.uploader}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Flag Reason
                    </dt>
                    <dd className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                      {inspectedTakedown.reason}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            <footer className="p-gutter-lg border-t border-light-outline dark:border-dark-outline flex items-center justify-end gap-gutter-sm bg-light-surface-container dark:bg-dark-surface-container">
              {inspectedTakedown.status === 'Pending' ? (
                <>
                  <button
                    type="button"
                    disabled={resolvingId === inspectedTakedown.id}
                    onClick={() =>
                      void handleResolveTakedown(inspectedTakedown.id, 'Dismissed')
                    }
                    className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover cursor-pointer disabled:opacity-60"
                  >
                    {resolvingId === inspectedTakedown.id && <Spinner size="xs" />}
                    <span>Dismiss</span>
                  </button>
                  <button
                    type="button"
                    disabled={resolvingId === inspectedTakedown.id}
                    onClick={() =>
                      void handleResolveTakedown(inspectedTakedown.id, 'Approved')
                    }
                    className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error font-label text-label-md cursor-pointer disabled:opacity-60"
                  >
                    {resolvingId === inspectedTakedown.id && <Spinner size="xs" />}
                    <span>Approve Takedown</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setInspectedTakedown(null)}
                  className="px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer"
                >
                  Close
                </button>
              )}
            </footer>
          </aside>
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

          <div className="flex flex-col gap-1">
            <span className="font-label text-label-md">Source School (Owner)</span>
            <CustomSelect
              value={sourceSchool}
              ariaLabel="Source School"
              onChange={(v) => {
                setSourceSchool(v);
                if (grantError) setGrantError(null);
              }}
              options={schools.map((s) => ({ value: s.name, label: s.name }))}
            />
          </div>

          <div className="flex flex-col gap-1">
            <span className="font-label text-label-md">Target School (Recipient)</span>
            <CustomSelect
              value={targetSchool}
              ariaLabel="Target School"
              onChange={(v) => {
                setTargetSchool(v);
                if (grantError) setGrantError(null);
              }}
              options={schools.map((s) => ({ value: s.name, label: s.name }))}
            />
          </div>

          <div className="flex flex-col gap-gutter-sm">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-md">
                Scope (Question Bank / Resource)
              </span>
              <CustomSelect
                value={grantScopeMode}
                ariaLabel="Scope Type"
                onChange={(v) => {
                  setGrantScopeMode(v as 'syllabus' | 'content');
                  if (grantError) setGrantError(null);
                }}
                options={[
                  { value: 'syllabus', label: 'Syllabus Subject (All Chapters)' },
                  { value: 'content', label: 'Approved Content Item' },
                ]}
              />
            </div>

            {grantScopeMode === 'syllabus' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <div className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Class
                  </span>
                  <CustomSelect
                    value={grantClass}
                    ariaLabel="Grant Class"
                    onChange={(v) => {
                      const nextClass = v as '10' | '12';
                      setGrantClass(nextClass);
                      const nextSubjects = Array.from(
                        new Set(
                          Object.values(SYLLABUS_HIERARCHY).flatMap((byClass) =>
                            Object.keys(byClass[Number(nextClass)] ?? {})
                          )
                        )
                      );
                      if (!nextSubjects.includes(grantSubject)) {
                        setGrantSubject(nextSubjects[0] ?? '');
                      }
                      if (grantError) setGrantError(null);
                    }}
                    options={[
                      { value: '10', label: 'Class 10' },
                      { value: '12', label: 'Class 12' },
                    ]}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Subject
                  </span>
                  <CustomSelect
                    value={grantSubject}
                    ariaLabel="Grant Subject"
                    onChange={(v) => {
                      setGrantSubject(v);
                      if (grantError) setGrantError(null);
                    }}
                    options={grantSubjectOptions.map((sub) => ({
                      value: sub,
                      label: sub,
                    }))}
                    emptyMessage="No subjects available"
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Approved Content Item
                </span>
                <CustomSelect
                  value={grantContentId}
                  ariaLabel="Approved Content Item"
                  placeholder="Select an approved content item"
                  onChange={(v) => {
                    setGrantContentId(v);
                    if (grantError) setGrantError(null);
                  }}
                  options={approvedContentItems.map((item) => ({
                    value: item.id,
                    label: `${item.title} (${item.school} · Class ${item.classLevel} ${item.subject})`,
                  }))}
                  emptyMessage="No approved content items available"
                />
              </div>
            )}

            {resolvedResourceTitle && (
              <p className="font-body text-body-xs text-light-on-surface-variant dark:text-dark-on-surface-variant bg-light-surface-variant/40 dark:bg-dark-surface-variant/40 rounded px-gutter-sm py-1.5">
                Scope: <span className="font-medium text-light-on-surface dark:text-dark-on-surface">{resolvedResourceTitle}</span>
              </p>
            )}
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Expiration Date</span>
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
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
              className="inline-flex items-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer disabled:opacity-60"
            >
              {creatingGrant && <Spinner size="xs" />}
              <span>{creatingGrant ? 'Creating...' : 'Grant Access'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
};
