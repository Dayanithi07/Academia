import React from 'react';
import { Star } from 'lucide-react';
import { importanceLabel, type BankItem } from '../../lib/questionBankFilters';

const TONE: Record<string, string> = {
  High: 'bg-red-100 text-red-900 border-red-300 dark:bg-red-900/40 dark:text-red-200 dark:border-red-700',
  Medium: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-900/40 dark:text-amber-200 dark:border-amber-700',
  Low: 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-900/40 dark:text-sky-200 dark:border-sky-700',
  none: 'bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint border-light-accent/40 dark:border-dark-accent/40',
};

/** "Important · High" badge; renders nothing for questions that are not important. The text carries the meaning, colour only reinforces it. */
export const ImportanceBadge: React.FC<{ q: Pick<BankItem, 'is_important' | 'importance' | 'resource_type'> }> = ({ q }) => {
  const label = importanceLabel(q);
  if (!label) return null;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-label text-label-sm ${TONE[q.importance ?? 'none']}`}>
      <Star className="w-3 h-3 fill-current" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};
