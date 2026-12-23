import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { formatMathText } from '../../utils/mathText';
import type { Question } from '../../types/academia';
import { StatusBadge } from '../common/StatusBadge';

interface QuestionCardProps {
  question: Question;
  actions?: React.ReactNode;
}

export const QuestionCard: React.FC<QuestionCardProps> = ({
  question,
  actions,
}) => {
  const [showExplanation, setShowExplanation] = useState(false);

  return (
    <article className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-gutter-sm text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface">
            {question.id.toUpperCase()}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {question.board} Class {question.classLevel}
          </span>
          <span aria-hidden="true">·</span>
          <span>{question.subject}</span>
          <span aria-hidden="true">·</span>
          <span>{question.chapter}</span>
        </div>

        <div className="flex items-center gap-gutter-sm">
          <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {question.marks} {question.marks === 1 ? 'Mark' : 'Marks'} · {question.confidence}% AI conf.
          </span>
          <StatusBadge label={question.status} />
        </div>
      </div>

      <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
        {formatMathText(question.stem)}
      </p>

      {question.aiExplanation && (
        <div className="flex flex-col gap-gutter-xs">
          <button
            type="button"
            onClick={() => setShowExplanation((prev) => !prev)}
            className="self-start inline-flex items-center gap-1 font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
          >
            <span>{showExplanation ? 'Hide AI Note' : 'View AI Classification Note'}</span>
            {showExplanation ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>

          {showExplanation && (
            <div className="bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint rounded px-gutter-md py-gutter-sm font-body text-body-sm">
              {question.aiExplanation}
            </div>
          )}
        </div>
      )}

      {actions && (
        <div className="pt-gutter-xs border-t border-light-outline dark:border-dark-outline flex items-center justify-end gap-gutter-sm">
          {actions}
        </div>
      )}
    </article>
  );
};
