import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { CustomSelect } from '../../components/common/CustomSelect';
import { SkeletonList, Spinner } from '../../components/common/Loader';
import { apiKey, useApi } from '../../lib/useApi';
import { queryClient } from '../../lib/queryClient';
import { getUserProfile } from '../../services/apiClient';
import { papersApi, type Paper } from '../../services/papers';
import { button, card, Field, input, Page } from './ui';

export const UploadPaperPage: React.FC = () => {
  const profile = getUserProfile();
  const navigate = useNavigate();
  const papersQuery = useApi<Paper[]>('/teacher/papers');
  const papers = papersQuery.data ?? null;
  const [subject, setSubject] = useState(profile.subject ?? 'Physics');
  const [classLevel, setClassLevel] = useState(profile.classLevel ? String(profile.classLevel) : '12');
  const [board, setBoard] = useState('CBSE');
  const [resourceType, setResourceType] = useState<'Question Bank' | 'Sample Question Paper' | 'Study Material'>('Question Bank');
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadError = papersQuery.error ? (papersQuery.error as Error).message : '';

  const upload = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const chosenFile = formData.get('file') as File | null;
    if (!chosenFile || chosenFile.size === 0) {
      setError('Please select a file to upload.');
      return;
    }
    if (!String(formData.get('title') ?? '').trim()) {
      setError('Please enter a title for this upload.');
      return;
    }
    if (!String(formData.get('chapter') ?? '').trim()) {
      setError('Please enter a chapter or syllabus scope.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const paper = await papersApi.upload(new FormData(e.currentTarget));
      await queryClient.invalidateQueries({ queryKey: apiKey('/teacher/papers') });
      if (resourceType === 'Study Material' || paper.question_count === 0) {
        setNotice(`Uploaded "${paper.title}" (${paper.resource_type}). Submit it to your HOD for approval below.`);
        e.currentTarget.reset();
        setBusy(false);
      } else {
        navigate(`/teacher/papers/${paper.id}/extract`);
      }
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const fileLabel =
    resourceType === 'Study Material'
      ? 'Study notes or reference PDF (skips question extraction)'
      : resourceType === 'Sample Question Paper'
        ? 'Sample question paper PDF (optional extraction + downloadable PDF)'
        : 'PDF or image with numbered questions (extracted to Question Bank)';

  return (
    <Page title="Upload a paper or study resource" back="/teacher">
      <form onSubmit={upload} noValidate className={card}>
        <Field label="Resource Type">
          <CustomSelect
            name="resource_type"
            ariaLabel="Resource Type"
            value={resourceType}
            onChange={(v) => setResourceType(v as typeof resourceType)}
            options={[
              { value: 'Question Bank', label: 'Question Bank (Extract Questions)' },
              { value: 'Sample Question Paper', label: 'Sample Question Paper' },
              { value: 'Study Material', label: 'Study Material / Notes' },
            ]}
          />
        </Field>
        <Field label={fileLabel}>
          <input
            className={input}
            type="file"
            name="file"
            accept={resourceType === 'Study Material' ? 'application/pdf' : 'application/pdf,image/png,image/jpeg'}
            required
          />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
          <Field label="Title"><input className={input} name="title" required placeholder="e.g. Physics Unit Test" /></Field>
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
          <Field label={resourceType === 'Sample Question Paper' ? 'Chapter / Syllabus Scope' : 'Chapter'}>
            <input
              className={input}
              name="chapter"
              required
              defaultValue={resourceType === 'Sample Question Paper' ? 'Full Syllabus' : ''}
              placeholder={resourceType === 'Sample Question Paper' ? 'Full Syllabus' : 'e.g. Current Electricity'}
            />
          </Field>
          {resourceType === 'Study Material' && (
            <Field label="Topic (optional)">
              <input className={input} name="topic" placeholder="e.g. Ohm's Law & Drift Velocity" />
            </Field>
          )}
          <Field label={resourceType === 'Sample Question Paper' ? 'Year' : 'Year (optional)'}>
            <input className={input} name="year" required={resourceType === 'Sample Question Paper'} defaultValue="2026" />
          </Field>
        </div>
        <button type="submit" className={`${button} self-start inline-flex items-center gap-gutter-xs`} disabled={busy}>
          {busy && <Spinner size="xs" />}
          <span>
            {busy
              ? resourceType === 'Study Material'
                ? 'Uploading resource...'
                : 'Uploading & extracting...'
              : resourceType === 'Study Material'
                ? 'Upload Study Material'
                : resourceType === 'Sample Question Paper'
                  ? 'Upload Sample Paper'
                  : 'Upload and extract'}
          </span>
        </button>
        {notice && <p role="status" className="text-body-md text-light-success dark:text-dark-success">{notice}</p>}
        {(error || loadError) && <p role="alert" className="text-body-md">⚠ {error || loadError}</p>}
      </form>

      <div id="papers" className={card}>
        <h2 className="font-headline text-headline-sm">Papers ({papers?.length ?? 0})</h2>
        {papers === null ? (
          <SkeletonList items={3} variant="row" />
        ) : papers.length === 0 ? (
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-gutter-sm">
            No uploaded papers or study resources yet. Upload a PDF above to extract questions, share a sample paper, or publish study material.
          </p>
        ) : (
          papers.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-gutter-sm py-1.5 border-b border-light-outline/40 dark:border-dark-outline/40 last:border-b-0">
              <button
                type="button"
                onClick={() => navigate(`/teacher/papers/${p.id}/extract`)}
                className="flex-1 text-left flex justify-between items-center gap-gutter-sm cursor-pointer hover:text-light-accent dark:hover:text-dark-accent min-w-0"
              >
                <span className="truncate">
                  {p.title} · Class {p.class_level} {p.subject} · {p.resource_type}
                </span>
                <span className="font-label text-label-md shrink-0">
                  {p.status}{p.status === 'Approved' ? ' · Edit / Versions' : ''}
                </span>
              </button>
              {p.status === 'Draft' && p.question_count === 0 && (
                <button
                  type="button"
                  disabled={submittingId === p.id}
                  onClick={async () => {
                    setSubmittingId(p.id);
                    setError('');
                    try {
                      await papersApi.submit(p.id);
                      await queryClient.invalidateQueries({ queryKey: apiKey('/teacher/papers') });
                      setNotice(`Submitted "${p.title}" to HOD for approval.`);
                    } catch (err) {
                      setError((err as Error).message);
                    } finally {
                      setSubmittingId(null);
                    }
                  }}
                  className="px-2.5 py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {submittingId === p.id ? 'Submitting...' : 'Submit to HOD'}
                </button>
              )}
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
                      await queryClient.invalidateQueries({ queryKey: apiKey('/teacher/papers') });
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
