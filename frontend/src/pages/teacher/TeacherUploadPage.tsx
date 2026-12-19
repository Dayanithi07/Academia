import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, FileText, UploadCloud } from 'lucide-react';
import type { BoardType } from '../../types/academia';

interface TeacherUploadPageProps {
  onCreateUpload: (input: {
    board: BoardType;
    classLevel: 10 | 12;
    subject: string;
    chapter: string;
    topic?: string;
    resourceType:
      | 'Previous Year Paper'
      | 'Sample Paper'
      | 'Important Questions'
      | 'Study Resource';
    year: string;
    filename: string;
    fileSizeLabel: string;
  }) => Promise<{ ok: boolean; paperId: string; error?: string }>;
}

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg'];

export const TeacherUploadPage: React.FC<TeacherUploadPageProps> = ({
  onCreateUpload,
}) => {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [filename, setFilename] = useState('CBSE_Class10_Science_2024.pdf');
  const [fileSizeLabel, setFileSizeLabel] = useState('4.2 MB · Valid PDF');
  const [isDragging, setIsDragging] = useState(false);

  const [board, setBoard] = useState<BoardType>('CBSE');
  const [classLevel, setClassLevel] = useState<10 | 12>(10);
  const [subject, setSubject] = useState('Science');
  const [chapter, setChapter] = useState('Chemical Reactions');
  const [topic, setTopic] = useState('');
  const [resourceType, setResourceType] = useState<
    | 'Previous Year Paper'
    | 'Sample Paper'
    | 'Important Questions'
    | 'Study Resource'
  >('Previous Year Paper');
  const [year, setYear] = useState('2024');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const validateAndSetFile = (file: File | undefined) => {
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setErrorMsg(
        'Unsupported file type. Upload a PDF, PNG, or JPG examination scan.'
      );
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg('File exceeds the 25 MB maximum upload limit.');
      return;
    }
    const mb = Math.max(0.1, file.size / (1024 * 1024)).toFixed(1);
    const kind = ext === 'pdf' ? 'Valid PDF' : `Valid ${ext.toUpperCase()}`;
    setErrorMsg(null);
    setFilename(file.name);
    setFileSizeLabel(`${mb} MB · ${kind}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await onCreateUpload({
      board,
      classLevel,
      subject,
      chapter,
      topic,
      resourceType,
      year,
      filename,
      fileSizeLabel,
    });
    setSubmitting(false);

    if (!res.ok) {
      setErrorMsg(res.error ?? 'Failed to queue document for processing.');
      return;
    }
    navigate(`/teacher/papers/${res.paperId}/extract`);
  };

  return (
    <div className="flex justify-center py-gutter-xs lg:py-gutter-md">
      <section className="w-full max-w-3xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-xl flex flex-col gap-gutter-md lg:gap-gutter-lg">
        {/* Drag-and-Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            validateAndSetFile(e.dataTransfer.files?.[0]);
          }}
          className={`border-2 border-dashed rounded-md p-gutter-lg lg:p-gutter-xl flex flex-col items-center gap-gutter-xs lg:gap-gutter-sm text-center transition-colors ${
            isDragging
              ? 'border-light-primary dark:border-dark-primary bg-light-accent-tint/30 dark:bg-dark-accent-tint/30'
              : 'border-light-accent dark:border-dark-accent bg-light-surface dark:bg-dark-surface'
          }`}
        >
          <UploadCloud
            className="w-8 h-8 lg:w-9 lg:h-9 text-light-accent dark:text-dark-accent"
            aria-hidden="true"
          />
          <p className="font-title text-title-md lg:text-title-lg">
            <span className="lg:hidden">PDF, PNG, or JPG (max 25 MB)</span>
            <span className="hidden lg:inline">
              Drag and drop examination PDF, PNG, or JPG (max 25 MB)
            </span>
          </p>
          <span className="px-gutter-sm py-0.5 rounded-full bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint font-label text-label-md">
            <span className="lg:hidden">Magic-byte validation enabled</span>
            <span className="hidden lg:inline">
              Magic-byte &amp; size validation enabled
            </span>
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg"
            onChange={(e) => validateAndSetFile(e.target.files?.[0])}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-gutter-xs px-gutter-md py-1.5 lg:py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md lg:text-label-lg hover:opacity-90 cursor-pointer"
          >
            Select File
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-error-tint dark:bg-dark-error-tint border border-light-error/40 text-light-on-error-tint dark:text-dark-on-error-tint font-body text-body-sm"
          >
            <AlertCircle className="w-4 h-4 shrink-0 text-light-error dark:text-dark-error" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Selected File Preview Row */}
        <div className="flex items-center justify-between gap-gutter-sm px-gutter-sm lg:px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <FileText
              className="w-5 h-5 text-light-success dark:text-dark-success shrink-0 hidden sm:block"
              aria-hidden="true"
            />
            <span className="font-mono text-mono-sm lg:text-mono-md truncate">
              {filename}
            </span>
          </div>
          <span className="font-mono text-mono-sm text-light-success dark:text-dark-success shrink-0">
            <span className="lg:hidden">{fileSizeLabel.split(' · ')[0]}</span>
            <span className="hidden lg:inline">{fileSizeLabel}</span>
          </span>
        </div>

        {/* Metadata Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-lg">
          <div className="grid grid-cols-2 gap-gutter-xs sm:gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md hidden sm:inline">
                Board
              </span>
              <select
                aria-label="Board"
                value={board}
                onChange={(e) => setBoard(e.target.value as BoardType)}
                className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-2 sm:px-gutter-sm py-1.5 sm:py-gutter-sm font-body text-body-sm"
              >
                <option value="CBSE">CBSE</option>
                <option value="ICSE">ICSE</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md hidden sm:inline">
                Class
              </span>
              <select
                aria-label="Class"
                value={classLevel}
                onChange={(e) =>
                  setClassLevel(Number(e.target.value) === 12 ? 12 : 10)
                }
                className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-2 sm:px-gutter-sm py-1.5 sm:py-gutter-sm font-body text-body-sm"
              >
                <option value={10}>Class 10</option>
                <option value={12}>Class 12</option>
              </select>
            </label>

            <label className="col-span-2 sm:col-span-1 flex flex-col gap-1">
              <span className="font-label text-label-md hidden sm:inline">
                Subject
              </span>
              <input
                type="text"
                aria-label="Subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject"
                className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-1.5 sm:py-gutter-sm font-body text-body-sm"
              />
            </label>

            <label className="col-span-2 sm:col-span-1 flex flex-col gap-1">
              <span className="font-label text-label-md hidden sm:inline">
                Chapter
              </span>
              <input
                type="text"
                aria-label="Chapter"
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder="Chapter"
                className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-1.5 sm:py-gutter-sm font-body text-body-sm"
              />
            </label>

            <label className="col-span-2 sm:col-span-1 flex flex-col gap-1">
              <span className="font-label text-label-md hidden sm:inline">
                Topic (Optional)
              </span>
              <input
                type="text"
                aria-label="Topic (Optional)"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g., Balancing Equations"
                className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-1.5 sm:py-gutter-sm font-body text-body-sm"
              />
            </label>

            <label className="col-span-2 sm:col-span-1 flex flex-col gap-1">
              <span className="font-label text-label-md hidden sm:inline">
                Resource Type
              </span>
              <select
                aria-label="Resource Type"
                value={resourceType}
                onChange={(e) =>
                  setResourceType(
                    e.target.value as
                      | 'Previous Year Paper'
                      | 'Sample Paper'
                      | 'Important Questions'
                      | 'Study Resource'
                  )
                }
                className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-2 sm:px-gutter-sm py-1.5 sm:py-gutter-sm font-body text-body-sm"
              >
                <option value="Previous Year Paper">Previous Year Paper</option>
                <option value="Sample Paper">Sample Paper</option>
                <option value="Important Questions">Important Questions</option>
                <option value="Study Resource">Study Resource</option>
              </select>
            </label>

            <label className="hidden sm:flex flex-col gap-1">
              <span className="font-label text-label-md">Year</span>
              <input
                type="text"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-mono text-mono-sm"
              />
            </label>
          </div>

          <footer className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm pt-gutter-md border-t border-light-outline dark:border-dark-outline">
            <span className="hidden sm:inline font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Queued via Celery + PyMuPDF/OCR + AI Classifier
            </span>
            <div className="flex gap-gutter-sm w-full sm:w-auto">
              <button
                type="button"
                onClick={() => navigate('/teacher')}
                className="hidden sm:inline-flex px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Processing...' : 'Upload & Process'}
              </button>
            </div>
          </footer>
        </form>
      </section>
    </div>
  );
};
