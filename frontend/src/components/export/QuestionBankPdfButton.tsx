import React, { useState } from 'react';
import { FileText } from 'lucide-react';
import { exportQuery } from '../../lib/questionBankFilters';
import { plain } from '../../pages/workflow/ui';
import { PdfPreviewModal } from './PdfPreviewModal';

interface Props {
  classLevel: number;
  subject: string;
  chapter: string;
  topics: string[];
  disabled?: boolean;
}

/** "Preview / Download PDF" for the question bank, using the filters currently applied. */
export const QuestionBankPdfButton: React.FC<Props> = ({ classLevel, subject, chapter, topics, disabled }) => {
  const [open, setOpen] = useState(false);
  const path = `/question-bank/export.pdf?${exportQuery({ classLevel, subject, chapter, topics })}`;
  return (
    <>
      <button type="button" className={`${plain} inline-flex items-center gap-gutter-xs`} disabled={disabled} onClick={() => setOpen(true)}>
        <FileText className="w-4 h-4" aria-hidden="true" />
        <span>Preview / Download PDF</span>
      </button>
      <PdfPreviewModal
        isOpen={open}
        path={path}
        title="Question bank PDF"
        filename={`question-bank-${subject.toLowerCase()}-class-${classLevel}.pdf`}
        onClose={() => setOpen(false)}
      />
    </>
  );
};
