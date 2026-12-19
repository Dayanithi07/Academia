import React from 'react';

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'error';

export type StatusLabel =
  | 'Draft'
  | 'Submitted'
  | 'Resubmitted'
  | 'Approved'
  | 'Rejected'
  | 'Active'
  | 'Inactive'
  | 'Suspended'
  | 'Pending'
  | 'Dismissed'
  | 'Live'
  | 'Healthy'
  | 'Flagged'
  | 'Taken Down'
  | 'Awaiting Review'
  | 'Review'
  | 'Potential Duplicate'
  | 'pgvector'
  | 'Admin'
  | 'HOD'
  | 'Teacher'
  | 'Student'
  | string;

interface StatusBadgeProps {
  label: StatusLabel;
  tone?: BadgeTone;
  mono?: boolean;
  dot?: boolean;
  bordered?: boolean;
  className?: string;
}

const DEFAULT_TONE_MAP: Record<string, BadgeTone> = {
  Approved: 'success',
  Active: 'success',
  Live: 'success',
  Healthy: 'success',
  'On Track': 'success',
  'Class 10 & 12': 'success',
  'Results Published': 'success',
  'Live Now': 'success',
  Correct: 'success',
  Submitted: 'warning',
  Resubmitted: 'accent',
  'Resubmit Paper': 'warning',
  Editing: 'accent',
  Published: 'accent',
  Upcoming: 'accent',
  pgvector: 'accent',
  Admin: 'accent',
  HOD: 'accent',
  Student: 'accent',
  Pending: 'warning',
  Flagged: 'warning',
  Partial: 'warning',
  'Awaiting Review': 'warning',
  Review: 'warning',
  'Potential Duplicate': 'warning',
  'Moderate Gap': 'warning',
  Draft: 'neutral',
  Inactive: 'neutral',
  Dismissed: 'neutral',
  Teacher: 'neutral',
  Rejected: 'error',
  Suspended: 'error',
  'Taken Down': 'error',
  'Critical Gap': 'error',
  Incorrect: 'error',
};

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral:
    'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline dark:border-dark-outline',
  accent:
    'bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint',
  success:
    'bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint',
  warning:
    'bg-light-warning-tint dark:bg-dark-warning-tint text-light-on-warning-tint dark:text-dark-on-warning-tint',
  error:
    'bg-light-error-tint dark:bg-dark-error-tint text-light-on-error-tint dark:text-dark-on-error-tint',
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-light-on-surface-variant dark:bg-dark-on-surface-variant',
  accent: 'bg-light-accent dark:bg-dark-accent',
  success: 'bg-light-success dark:bg-dark-success',
  warning: 'bg-light-warning dark:bg-dark-warning',
  error: 'bg-light-error dark:bg-dark-error',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  tone,
  mono = false,
  dot = false,
  bordered = false,
  className = '',
}) => {
  const resolvedTone = tone ?? DEFAULT_TONE_MAP[label] ?? 'neutral';
  const borderClass =
    bordered && resolvedTone !== 'neutral'
      ? 'border border-light-outline dark:border-dark-outline'
      : '';

  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${
        mono ? 'font-mono text-mono-sm tabular-nums' : 'font-label text-label-md'
      } ${TONE_CLASSES[resolvedTone]} ${borderClass} ${className}`}
    >
      {dot && (
        <span
          className={`w-1.5 h-1.5 rounded-full ${DOT_CLASSES[resolvedTone]}`}
          aria-hidden="true"
        />
      )}
      <span>{label}</span>
    </span>
  );
};
