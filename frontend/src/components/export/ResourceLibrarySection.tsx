import React, { useState } from 'react';
import { FileText } from 'lucide-react';
import { SkeletonList } from '../common/Loader';
import { StatusBadge } from '../common/StatusBadge';
import { PdfPreviewModal } from './PdfPreviewModal';
import { useApi } from '../../lib/useApi';
import type { Paper } from '../../services/papers';
import { plain } from '../../pages/workflow/ui';

interface Props {
  resourceType: 'Sample Question Paper' | 'Study Material';
  classLevel?: number;
  subject?: string;
}

/** Shared list of HOD-approved Sample Question Papers or Study Materials with watermarked PDF preview & download. */
export const ResourceLibrarySection: React.FC<Props> = ({ resourceType, classLevel, subject }) => {
  const params = new URLSearchParams({ resource_type: resourceType });
  if (classLevel) params.set('class_level', String(classLevel));
  if (subject && subject !== 'All') params.set('subject', subject);

  const query = useApi<Paper[]>(`/question-bank/resources?${params.toString()}`);
  const items = query.data ?? null;
  const error = query.error ? (query.error as Error).message : '';
  const [previewPaper, setPreviewPaper] = useState<Paper | null>(null);

  if (error) return <p role="alert" className="text-body-md">⚠ {error}</p>;
  if (items === null) return <SkeletonList items={3} variant="row" />;

  if (items.length === 0) {
    return (
      <div className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-xl text-center flex flex-col items-center gap-gutter-xs">
        <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
          No approved {resourceType.toLowerCase()}s available
          {subject && subject !== 'All' ? ` for ${subject}` : ''}
          {classLevel ? ` (Class ${classLevel})` : ''} yet.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-gutter-sm">
      {items.map((p) => (
        <article
          key={p.id}
          className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
        >
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-gutter-xs">
              <StatusBadge label={p.resource_type ?? resourceType} tone="accent" />
              {p.year && <StatusBadge label={p.year} tone="neutral" mono />}
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Class {p.class_level} · {p.subject} · {p.board}
              </span>
            </div>
            <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
              {p.title}
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Chapter: {p.chapter}
              {p.topic && p.topic !== p.chapter ? ` · Topic: ${p.topic}` : ''}
            </p>
          </div>
          <button
            type="button"
            className={`${plain} inline-flex items-center gap-gutter-xs shrink-0 self-start sm:self-center`}
            onClick={() => setPreviewPaper(p)}
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            <span>Preview / Download PDF</span>
          </button>
        </article>
      ))}

      {previewPaper && (
        <PdfPreviewModal
          isOpen
          path={`/question-bank/resources/${previewPaper.id}/file.pdf`}
          title={previewPaper.title}
          filename={`${previewPaper.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`}
          onClose={() => setPreviewPaper(null)}
        />
      )}
    </div>
  );
};
