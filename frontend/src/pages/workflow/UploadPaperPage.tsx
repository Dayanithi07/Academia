import React, { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { CustomSelect } from '../../components/common/CustomSelect';
import { SkeletonList, Spinner } from '../../components/common/Loader';
import { ALLOWED_UPLOAD_LABEL, MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from '../../lib/uploadLimits';
import { loadDraftFile, removeDraftFile, saveDraftFile } from '../../lib/draftFileStore';
import { apiKey, useApi } from '../../lib/useApi';
import { queryClient } from '../../lib/queryClient';
import { removeSessionDraft, useSessionState } from '../../lib/useSessionState';
import { getUserProfile } from '../../services/apiClient';
import { papersApi, type Paper } from '../../services/papers';
import { button, card, Field, input, Page } from './ui';

export const UploadPaperPage: React.FC = () => {
  const profile = getUserProfile();
  const navigate = useNavigate();
  const papersQuery = useApi<Paper[]>('/teacher/papers');
  const papers = papersQuery.data ?? null;
  const [subject, setSubject] = useSessionState('teacher_upload.subject', profile.subject ?? 'Physics');
  const [classLevel, setClassLevel] = useSessionState('teacher_upload.classLevel', profile.classLevel ? String(profile.classLevel) : '12');
  const [board, setBoard] = useSessionState('teacher_upload.board', 'CBSE');
  const [resourceType, setResourceType] = useSessionState<'Question Bank' | 'Sample Question Paper' | 'Study Material'>('teacher_upload.resourceType', 'Question Bank');
  const [title, setTitle] = useSessionState('teacher_upload.title', '');
  const [chapter, setChapter] = useSessionState('teacher_upload.chapter', '');
  const [topic, setTopic] = useSessionState('teacher_upload.topic', '');
  const [year, setYear] = useSessionState('teacher_upload.year', '2026');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadStage, setUploadStage] = useState('');
  const [activeJobId, setActiveJobId] = useSessionState<string | null>('teacher_upload.activeJobId', null);
  const pollingInSubmitRef = useRef(false);

  useEffect(() => {
    let active = true;
    void loadDraftFile('teacher_upload.file').then((file) => {
      if (!active || !file) return;
      setSelectedFile(file);
      if (fileInputRef.current) {
        try {
          const dt = new DataTransfer();
          dt.items.add(file);
          fileInputRef.current.files = dt.files;
        } catch {
          // Fallback: upload handler still uses selectedFile state
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const resetUploadForm = (formEl?: HTMLFormElement | null) => {
    formEl?.reset();
    if (fileInputRef.current) fileInputRef.current.value = '';
    setSelectedFile(null);
    setTitle('');
    setChapter('');
    setTopic('');
    setYear('2026');
    setActiveJobId(null);
    setUploadProgress(null);
    setUploadStage('');
    void removeDraftFile('teacher_upload.file');
    removeSessionDraft('teacher_upload.title');
    removeSessionDraft('teacher_upload.chapter');
    removeSessionDraft('teacher_upload.topic');
    removeSessionDraft('teacher_upload.year');
    removeSessionDraft('teacher_upload.activeJobId');
  };

  useEffect(() => {
    if (!activeJobId || pollingInSubmitRef.current) return;
    let cancelled = false;
    setBusy(true);
    setUploadProgress(25);
    setUploadStage('Resuming upload progress...');
    void papersApi
      .pollUploadJob(activeJobId, (info) => {
        if (cancelled) return;
        setUploadProgress(info.percent);
        setUploadStage(info.stage);
      })
      .then(async (paper) => {
        if (cancelled) return;
        await queryClient.invalidateQueries({ queryKey: apiKey('/teacher/papers') });
        resetUploadForm();
        setBusy(false);
        if (paper.resource_type === 'Study Material' || paper.question_count === 0) {
          setNotice(`Uploaded "${paper.title}" (${paper.resource_type}). Submit it to your HOD for approval below.`);
        } else {
          navigate(`/teacher/papers/${paper.id}/extract`);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setActiveJobId(null);
        setUploadProgress(null);
        setUploadStage('');
        setBusy(false);
        const msg = err instanceof Error ? err.message : 'Upload failed.';
        if (!/not found/i.test(msg)) setError(msg);
      });
    return () => {
      cancelled = true;
    };
  }, [activeJobId]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let file = e.target.files?.[0] ?? null;
    if (file && file.size > MAX_UPLOAD_BYTES) {
      setError(`"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB. The maximum upload size is ${MAX_UPLOAD_MB} MB.`);
      e.target.value = '';
      file = null;
    } else {
      setError('');
    }
    setSelectedFile(file);
    if (file) {
      void saveDraftFile('teacher_upload.file', file);
    } else {
      void removeDraftFile('teacher_upload.file');
    }
  };

  const clearSelectedFile = () => {
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    void removeDraftFile('teacher_upload.file');
  };
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadError = papersQuery.error ? (papersQuery.error as Error).message : '';

  const upload = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const chosenFile = (formData.get('file') as File | null)?.size
      ? (formData.get('file') as File)
      : selectedFile;
    if (!chosenFile || chosenFile.size === 0) {
      setError('Please select a file to upload.');
      return;
    }
    if (chosenFile.size > MAX_UPLOAD_BYTES) {
      setError(`The maximum upload size is ${MAX_UPLOAD_MB} MB.`);
      return;
    }
    formData.set('file', chosenFile);
    if (!String(formData.get('title') ?? '').trim()) {
      setError('Please enter a title for this upload.');
      return;
    }
    if (!String(formData.get('chapter') ?? '').trim()) {
      setError('Please enter a chapter or syllabus scope.');
      return;
    }
    setBusy(true);
    pollingInSubmitRef.current = true;
    setUploadProgress(0);
    setUploadStage('Starting upload...');
    setError('');
    setNotice('');
    try {
      const formRef = e.currentTarget;
      const paper = await papersApi.upload(formData, (info) => {
        setUploadProgress(info.percent);
        setUploadStage(info.stage);
        if (info.jobId) setActiveJobId(info.jobId);
      });
      await queryClient.invalidateQueries({ queryKey: apiKey('/teacher/papers') });
      resetUploadForm(formRef);
      if (resourceType === 'Study Material' || paper.question_count === 0) {
        setNotice(`Uploaded "${paper.title}" (${paper.resource_type}). Submit it to your HOD for approval below.`);
        setBusy(false);
      } else {
        navigate(`/teacher/papers/${paper.id}/extract`);
      }
    } catch (err) {
      setActiveJobId(null);
      setError((err as Error).message);
      setUploadProgress(null);
      setUploadStage('');
      setBusy(false);
    } finally {
      pollingInSubmitRef.current = false;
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
            ref={fileInputRef}
            className={input}
            type="file"
            name="file"
            onChange={handleFileChange}
            accept={resourceType === 'Study Material' ? 'application/pdf' : 'application/pdf,image/png,image/jpeg'}
            required={!selectedFile}
          />
          <p className="mt-1.5 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Maximum file size: <strong className="text-light-on-surface dark:text-dark-on-surface">{MAX_UPLOAD_MB} MB</strong> · {resourceType === 'Study Material' ? 'PDF' : ALLOWED_UPLOAD_LABEL}
          </p>
          {selectedFile && (
            <div className="mt-1.5 flex items-center justify-between gap-2 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span className="truncate">
                Attached: <strong className="text-light-on-surface dark:text-dark-on-surface">{selectedFile.name}</strong> ({(selectedFile.size / (1024 * 1024)).toFixed(2)} MB)
              </span>
              <button
                type="button"
                onClick={clearSelectedFile}
                className="text-label-sm underline hover:text-light-error dark:hover:text-dark-error cursor-pointer shrink-0"
              >
                Remove
              </button>
            </div>
          )}
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
          <Field label="Title"><input className={input} name="title" value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="e.g. Physics Unit Test" /></Field>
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
              value={chapter}
              onChange={(e) => setChapter(e.target.value)}
              placeholder={resourceType === 'Sample Question Paper' ? 'Full Syllabus' : 'e.g. Current Electricity'}
            />
          </Field>
          {resourceType === 'Study Material' && (
            <Field label="Topic (optional)">
              <input className={input} name="topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Ohm's Law & Drift Velocity" />
            </Field>
          )}
          <Field label={resourceType === 'Sample Question Paper' ? 'Year' : 'Year (optional)'}>
            <input className={input} name="year" required={resourceType === 'Sample Question Paper'} value={year} onChange={(e) => setYear(e.target.value)} />
          </Field>
        </div>
        <button type="submit" className={`${button} self-start inline-flex items-center gap-gutter-xs`} disabled={busy}>
          {busy && <Spinner size="xs" />}
          <span>
            {busy
              ? uploadProgress !== null
                ? `Processing (${uploadProgress}%)...`
                : 'Processing...'
              : resourceType === 'Study Material'
                ? 'Upload Study Material'
                : resourceType === 'Sample Question Paper'
                  ? 'Upload Sample Paper'
                  : 'Upload and extract'}
          </span>
        </button>
        {busy && uploadProgress !== null && (
          <div
            className="flex flex-col gap-1"
            role="progressbar"
            aria-valuenow={uploadProgress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="h-2 w-full rounded-full bg-light-surface-variant dark:bg-dark-surface-variant overflow-hidden">
              <div
                className="h-full bg-light-primary dark:bg-dark-primary transition-all duration-300"
                style={{ width: `${Math.max(4, uploadProgress)}%` }}
              />
            </div>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {uploadStage || 'Processing paper...'} ({uploadProgress}%)
            </p>
          </div>
        )}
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
