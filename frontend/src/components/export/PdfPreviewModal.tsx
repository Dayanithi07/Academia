import React, { useEffect, useState } from 'react';
import { Modal } from '../common/Modal';
import { Skeleton } from '../common/Loader';
import { fetchBlob, saveBlob } from '../../services/apiClient';
import { button, plain } from '../../pages/workflow/ui';

interface Props {
  isOpen: boolean;
  /** API path of a PDF endpoint, for example `/question-bank/export.pdf?class_level=12`. */
  path: string;
  title: string;
  filename: string;
  onClose: () => void;
}

/** Turns a failed export into a sentence; 404/501 mean the server does not offer the PDF yet. */
export function describeExportError(message: string): string {
  if (/not found|\(404\)|\(501\)|not implemented/i.test(message)) {
    return 'PDF export is not available on the server yet. Please try again later.';
  }
  return message || 'The PDF could not be generated.';
}

/** Fetches a PDF with the signed-in session, previews it in the page and offers Download / Close. */
export const PdfPreviewModal: React.FC<Props> = ({ isOpen, path, title, filename, onClose }) => {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    setBlob(null);
    setUrl(null);
    setError('');
    fetchBlob(path)
      .then((b) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(b);
        setBlob(b);
        setUrl(objectUrl);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(describeExportError(e.message));
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [isOpen, path, attempt]);

  return (
    <Modal isOpen={isOpen} title={title} onClose={onClose} maxWidthClass="max-w-5xl">
      {error ? (
        <div role="alert" className="flex flex-col gap-gutter-sm font-body text-body-md">
          <p>⚠ {error}</p>
          <button type="button" className={`${plain} self-start`} onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      ) : !url ? (
        <div role="status" aria-busy="true" aria-label="Preparing PDF" className="flex flex-col gap-gutter-sm">
          <Skeleton className="h-[60vh] w-full" rounded="md" />
        </div>
      ) : (
        <iframe title={`${title} preview`} src={`${url}#navpanes=0`} className="w-full h-[65vh] rounded border border-light-outline dark:border-dark-outline" />
      )}
      <div className="flex justify-end gap-gutter-sm">
        <button type="button" className={plain} onClick={onClose}>Close</button>
        <button type="button" className={button} disabled={!blob} onClick={() => blob && saveBlob(blob, filename)}>
          Download
        </button>
      </div>
    </Modal>
  );
};
