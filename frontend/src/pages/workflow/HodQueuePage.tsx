import React from 'react';
import { useNavigate } from 'react-router-dom';
import { SkeletonList } from '../../components/common/Loader';
import { useApi } from '../../lib/useApi';
import type { Paper, Question } from '../../services/papers';
import { card, Page } from './ui';

export const HodQueuePage: React.FC = () => {
  const navigate = useNavigate();
  const papersQuery = useApi<Paper[]>('/teacher/papers');
  const editsQuery = useApi<Question[]>('/hod/question-edits');
  const papers = papersQuery.data ?? null;
  const pendingEdits = editsQuery.data ?? [];
  const error = (papersQuery.error ?? editsQuery.error)?.message ?? '';

  const shown = (papers ?? []).filter((p) => p.status === 'Approved');
  const editsByPaper = pendingEdits.reduce<Record<string, Question[]>>((acc, q) => {
    (acc[q.paper_id] ??= []).push(q);
    return acc;
  }, {});
  const paperMap = Object.fromEntries((papers ?? []).map((p) => [p.id, p]));

  return (
    <Page title="Approved Submissions">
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

      {papers && shown.length === 0 && Object.keys(editsByPaper).length === 0 && <p>No approved papers yet.</p>}
      {shown.map((p) => (
        <button key={p.id} type="button" onClick={() => navigate(`/hod/papers/${p.id}/review`)} className={`${card} text-left cursor-pointer`}>
          <span className="font-headline text-headline-sm">{p.title}</span>
          <span className="text-body-md">Class {p.class_level} {p.subject} · {p.status === 'Submitted' ? 'Waiting for your review' : p.status}</span>
        </button>
      ))}
    </Page>
  );
};
