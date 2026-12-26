import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SkeletonList } from '../../components/common/Loader';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useApi } from '../../lib/useApi';
import type { Paper, Question } from '../../services/papers';
import { card, Page } from './ui';

export const HodQueuePage: React.FC = () => {
  const navigate = useNavigate();
  const [tab, setTab] = useState<'pending' | 'approved'>('pending');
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

  return (
    <Page title="Department Submissions">
      <div className="flex flex-wrap gap-gutter-xs" role="tablist" aria-label="Submission status">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'pending'}
          onClick={() => setTab('pending')}
          className={`px-gutter-md py-1.5 rounded-lg font-label text-label-md cursor-pointer ${
            tab === 'pending'
              ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
              : 'bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant'
          }`}
        >
          Pending Review ({pendingPapers.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'approved'}
          onClick={() => setTab('approved')}
          className={`px-gutter-md py-1.5 rounded-lg font-label text-label-md cursor-pointer ${
            tab === 'approved'
              ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
              : 'bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant'
          }`}
        >
          Approved ({approvedPapers.length})
        </button>
      </div>

      {error && <p role="alert">⚠ {error}</p>}
      {!error && papers === null && <SkeletonList items={4} variant="row" />}

      {Object.keys(editsByPaper).length > 0 && (
        <div className="flex flex-col gap-gutter-sm">
          <h2 className="font-headline text-headline-sm">Pending Question Edits ({pendingEdits.length})</h2>
          {Object.entries(editsByPaper).map(([pid, qs]) => {
            const p = paperMap[pid];
            return (
              <button
                key={`edit-${pid}`}
                type="button"
                onClick={() => navigate(`/hod/papers/${pid}/review`)}
                className={`${card} text-left cursor-pointer border-amber-400/70 dark:border-amber-600/70`}
              >
                <span className="font-headline text-headline-sm">{p ? p.title : 'Approved Paper'}</span>
                <span className="text-body-md text-amber-800 dark:text-amber-200">
                  {qs.length} edited question(s) awaiting HOD edit approval
                </span>
              </button>
            );
          })}
        </div>
      )}

      {papers && shown.length === 0 && Object.keys(editsByPaper).length === 0 && (
        <div className={`${card} text-center py-gutter-xl`}>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {tab === 'pending'
              ? 'No papers awaiting HOD review right now.'
              : 'No approved papers yet. Review pending teacher submissions to publish them to the bank.'}
          </p>
        </div>
      )}

      {shown.map((p) => (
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
