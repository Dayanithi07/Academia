import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { CustomSelect } from '../../components/common/CustomSelect';
import { SkeletonList, Spinner } from '../../components/common/Loader';
import { papersApi, type Paper } from '../../services/papers';
import { button, card, Field, input, Page } from './ui';

export const UploadPaperPage: React.FC = () => {
  const navigate = useNavigate();
  const [papers, setPapers] = useState<Paper[] | null>(null);
  const [subject, setSubject] = useState('Physics');
  const [classLevel, setClassLevel] = useState('12');
  const [board, setBoard] = useState('CBSE');
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    papersApi.list().then(setPapers).catch((e: Error) => setError(e.message));
  }, []);

  const upload = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const paper = await papersApi.upload(new FormData(e.currentTarget));
      navigate(`/teacher/papers/${paper.id}/extract`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Page title="Upload a question paper" back="/teacher">
      <form onSubmit={upload} className={card}>
        <Field label="PDF file (text PDF with numbered questions)">
          <input className={input} type="file" name="file" accept="application/pdf" required />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
          <Field label="Title"><input className={input} name="title" required defaultValue="Physics Unit Test" /></Field>
          <Field label="Subject">
            <CustomSelect
              name="subject"
              ariaLabel="Subject"
              value={subject}
              onChange={setSubject}
              options={[
                { value: 'Physics', label: 'Physics' },
                { value: 'Mathematics', label: 'Mathematics' },
                { value: 'Chemistry', label: 'Chemistry' },
                { value: 'Science', label: 'Science' },
              ]}
            />
          </Field>
          <Field label="Class">
            <CustomSelect
              name="class_level"
              ariaLabel="Class"
              value={classLevel}
              onChange={setClassLevel}
              options={[
                { value: '10', label: '10' },
                { value: '12', label: '12' },
              ]}
            />
          </Field>
          <Field label="Board">
            <CustomSelect
              name="board"
              ariaLabel="Board"
              value={board}
              onChange={setBoard}
              options={[
                { value: 'CBSE', label: 'CBSE' },
                { value: 'ICSE', label: 'ICSE' },
              ]}
            />
          </Field>
          <Field label="Chapter"><input className={input} name="chapter" required defaultValue="Electricity" /></Field>
          <Field label="Year"><input className={input} name="year" required defaultValue="2026" /></Field>
        </div>
        <button type="submit" className={`${button} self-start inline-flex items-center gap-gutter-xs`} disabled={busy}>
          {busy && <Spinner size="xs" />}
          <span>{busy ? 'Extracting questions...' : 'Upload and extract'}</span>
        </button>
        {error && <p role="alert" className="text-body-md">⚠ {error}</p>}
      </form>

      <div className={card}>
        <h2 className="font-headline text-headline-sm">Papers ({papers?.length ?? 0})</h2>
        {papers === null ? (
          <SkeletonList items={3} variant="row" />
        ) : (
          papers.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-gutter-sm py-1.5 border-b border-light-outline/40 dark:border-dark-outline/40 last:border-b-0">
              <button
                type="button"
                onClick={() => navigate(`/teacher/papers/${p.id}/extract`)}
                className="flex-1 text-left flex justify-between items-center gap-gutter-sm cursor-pointer hover:text-light-accent dark:hover:text-dark-accent min-w-0"
              >
                <span className="truncate">{p.title} · Class {p.class_level} {p.subject}</span>
                <span className="font-label text-label-md shrink-0">
                  {p.status}{p.status === 'Approved' ? ' · Edit / Versions' : ''}
                </span>
              </button>
              {(p.status === 'Draft' || p.status === 'Submitted') && (
                <button
                  type="button"
                  disabled={deletingId === p.id}
                  onClick={async () => {
                    setDeletingId(p.id);
                    setError('');
                    try {
                      await papersApi.deletePaper(p.id);
                      localStorage.removeItem(`academia_draft_edits_v1_${p.id}`);
                      setPapers((prev) => (prev ? prev.filter((item) => item.id !== p.id) : prev));
                    } catch (err) {
                      setError((err as Error).message);
                    } finally {
                      setDeletingId(null);
                    }
                  }}
                  aria-label={`Delete draft ${p.title}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-error/40 dark:border-dark-error/40 text-light-error dark:text-dark-error hover:bg-light-error/10 dark:hover:bg-dark-error/10 font-label text-label-sm cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {deletingId === p.id ? <Spinner size="sm" /> : <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                  <span>Delete</span>
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </Page>
  );
};
