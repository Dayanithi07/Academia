import React from 'react';
import { useNavigate } from 'react-router-dom';
import { SkeletonList } from '../../components/common/Loader';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useApi } from '../../lib/useApi';
import { useSessionState } from '../../lib/useSessionState';
import type { Paper, Question } from '../../services/papers';
import { card, Page } from './ui';

export const HodQueuePage: React.FC = () => {
  const navigate = useNavigate();
  const [tab, setTab] = useSessionState<'pending' | 'approved' | 'reapproval'>('hod_queue.tab', 'pending');
  const papersQuery = useApi<Paper[]>('/teacher/papers');
  const editsQuery = useApi<Question[]>('/hod/question-edits');
  const papers = papersQuery.data ?? null;
  const pendingEdits = editsQuery.data ?? [];
  const error = (papersQuery.error ?? editsQuery.error)?.message ?? '';

  const pendingPapers = (papers ?? []).filter((p) => p.status === 'Submitted');
  const approvedPapers = (papers ?? []).filter((p) => p.status === 'Approved');
  const shown = tab === 'pending' ? pendingPapers : approvedPapers;
  const editsByPaper = pendingEdits.reduce<Record<string, Question[]>>((acc, q) => {
    (acc[q.paper_id] ??= []).push(q);
    return acc;
  }, {});
  const paperMap = Object.fromEntries((papers ?? []).map((p) => [p.id, p]));

  const reapprovalEntries = Object.entries(editsByPaper);
  const tabButtonClass = (active: boolean) =>
    `px-gutter-md py-1.5 rounded-lg font-label text-label-md transition-colors duration-state-change cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-accent dark:focus-visible:ring-dark-accent ${
      active
        ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
        : 'bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover hover:text-light-on-surface dark:hover:text-dark-on-surface'
    }`;

  return (
    <Page title="Department Submissions">
      <div className="flex flex-wrap gap-gutter-xs" role="tablist" aria-label="Submission status">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'pending'}
          onClick={() => setTab('pending')}
          className={tabButtonClass(tab === 'pending')}
        >
          Pending Review ({pendingPapers.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'approved'}
          onClick={() => setTab('approved')}
          className={tabButtonClass(tab === 'approved')}
        >
          Approved ({approvedPapers.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'reapproval'}
          onClick={() => setTab('reapproval')}
          className={tabButtonClass(tab === 'reapproval')}
        >
          Re-approval Needed ({reapprovalEntries.length})
        </button>
      </div>

      {error && <p role="alert">⚠ {error}</p>}
      {!error && papers === null && <SkeletonList items={4} variant="row" />}

      {tab === 'reapproval' && (
        <>
          {reapprovalEntries.length > 0 ? (
            <div className="flex flex-col gap-gutter-sm">
              {reapprovalEntries.map(([pid, qs]) => {
                const p = paperMap[pid];
                return (
                  <button
                    key={`edit-${pid}`}
                    type="button"
                    onClick={() => navigate(`/hod/papers/${pid}/review`)}
                    className={`${card} text-left cursor-pointer border-amber-400/70 dark:border-amber-600/70 hover:border-light-accent dark:hover:border-dark-accent`}
                  >
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-headline text-headline-sm">{p ? p.title : 'Approved Paper'}</span>
                      <StatusBadge label="Re-approval Needed" tone="warning" />
                    </div>
                    <span className="text-body-md text-amber-800 dark:text-amber-200">
                      {qs.length} edited question(s) awaiting HOD edit approval
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            papers && (
              <div className={`${card} text-center py-gutter-xl`}>
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No edited questions awaiting re-approval right now.
                </p>
              </div>
            )
          )}
        </>
      )}

      {tab !== 'reapproval' && papers && shown.length === 0 && (
        <div className={`${card} text-center py-gutter-xl`}>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {tab === 'pending'
              ? 'No papers awaiting HOD review right now.'
              : 'No approved papers yet. Review pending teacher submissions to publish them to the bank.'}
          </p>
        </div>
      )}

      {tab !== 'reapproval' && shown.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => navigate(`/hod/papers/${p.id}/review`)}
          className={`${card} text-left cursor-pointer hover:border-light-accent dark:hover:border-dark-accent`}
        >
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-headline text-headline-sm">{p.title}</span>
            <StatusBadge label={p.status} tone={p.status === 'Approved' ? 'success' : 'accent'} />
          </div>
          <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Class {p.class_level} · {p.subject} · {p.board}
          </span>
        </button>
      ))}
    </Page>
  );
};
