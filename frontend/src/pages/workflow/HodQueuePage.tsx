import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SkeletonList } from '../../components/common/Loader';
import { papersApi, type Paper } from '../../services/papers';
import { card, Page } from './ui';

export const HodQueuePage: React.FC = () => {
  const navigate = useNavigate();
  const [papers, setPapers] = useState<Paper[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    papersApi.list().then(setPapers).catch((e: Error) => setError(e.message));
  }, []);

  const shown = (papers ?? []).filter((p) => p.status !== 'Draft');
  return (
    <Page title="Paper submissions">
      {error && <p role="alert">⚠ {error}</p>}
      {!error && papers === null && <SkeletonList items={4} variant="row" />}
      {papers && shown.length === 0 && <p>No papers have been submitted yet.</p>}
      {shown.map((p) => (
        <button key={p.id} type="button" onClick={() => navigate(`/hod/papers/${p.id}/review`)} className={`${card} text-left cursor-pointer`}>
          <span className="font-headline text-headline-sm">{p.title}</span>
          <span className="text-body-md">Class {p.class_level} {p.subject} · {p.status === 'Submitted' ? 'Waiting for your review' : p.status}</span>
        </button>
      ))}
    </Page>
  );
};
