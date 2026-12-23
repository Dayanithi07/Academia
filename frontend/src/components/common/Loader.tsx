import React from 'react';
import { Loader2 } from 'lucide-react';

/* -------------------------------------------------------------------------- */
/*  Skeleton Primitives                                                       */
/* -------------------------------------------------------------------------- */

export interface SkeletonProps {
  /** Additional Tailwind classes for sizing, spacing, or layout. */
  className?: string;
  /** Border radius token matching Academia's scale. Defaults to 'sm'. */
  rounded?: 'sm' | 'md' | 'lg' | 'full';
}

const RADIUS_CLASS: Record<NonNullable<SkeletonProps['rounded']>, string> = {
  sm: 'rounded-sm',
  md: 'rounded-md',
  lg: 'rounded-lg',
  full: 'rounded-full',
};

/**
 * Base animated skeleton block. Respects `prefers-reduced-motion` via `index.css`
 * and `motion-safe:animate-pulse`.
 */
export const Skeleton: React.FC<SkeletonProps> = ({
  className = 'h-4 w-full',
  rounded = 'sm',
}) => (
  <div
    aria-hidden="true"
    className={`bg-light-outline/70 dark:bg-dark-outline/80 motion-safe:animate-pulse ${RADIUS_CLASS[rounded]} ${className}`}
  />
);

export interface SkeletonTextProps {
  /** Number of text lines to render. Defaults to 3. */
  lines?: number;
  /** Width class for the final line (e.g. 'w-2/3', 'w-1/2'). Defaults to 'w-3/4'. */
  lastLineWidth?: string;
  className?: string;
}

/** Multi-line text placeholder for paragraphs, stems, or descriptions. */
export const SkeletonText: React.FC<SkeletonTextProps> = ({
  lines = 3,
  lastLineWidth = 'w-3/4',
  className = '',
}) => {
  const count = Math.max(1, lines);
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading text"
      className={`flex flex-col gap-gutter-xs ${className}`}
    >
      <span className="sr-only">Loading...</span>
      {Array.from({ length: count }).map((_, idx) => {
        const isLast = count > 1 && idx === count - 1;
        return (
          <Skeleton
            key={idx}
            className={`h-3.5 ${isLast ? lastLineWidth : 'w-full'}`}
          />
        );
      })}
    </div>
  );
};

export interface SkeletonCardProps {
  /** Show a top-right badge/icon placeholder (matches StatCard). */
  hasBadge?: boolean;
  /** Show a progress bar placeholder (matches StatCard progressPercent). */
  hasProgress?: boolean;
  /** Number of subtitle/body lines below the main value. Defaults to 1. */
  lines?: number;
  className?: string;
}

/**
 * Card skeleton matching `StatCard` and dashboard summary panels.
 */
export const SkeletonCard: React.FC<SkeletonCardProps> = ({
  hasBadge = true,
  hasProgress = false,
  lines = 1,
  className = '',
}) => (
  <article
    role="status"
    aria-busy="true"
    aria-label="Loading card"
    className={`h-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md sm:p-gutter-lg flex flex-col justify-between gap-gutter-sm ${className}`}
  >
    <span className="sr-only">Loading...</span>
    <div className="flex items-center justify-between gap-gutter-sm w-full">
      <Skeleton className="h-3.5 w-28" />
      {hasBadge && <Skeleton className="h-5 w-12" rounded="full" />}
    </div>
    <div className="flex flex-col gap-gutter-xs w-full">
      <Skeleton className="h-7 w-24" />
      {hasProgress && <Skeleton className="h-1.5 w-full my-1" rounded="full" />}
      {Array.from({ length: Math.max(0, lines) }).map((_, idx) => (
        <Skeleton
          key={idx}
          className={`h-3 ${idx === lines - 1 ? 'w-2/3' : 'w-5/6'}`}
        />
      ))}
    </div>
  </article>
);

export interface SkeletonTableProps {
  /** Number of body rows to render. Defaults to 5. */
  rows?: number;
  /** Number of columns per row. Defaults to 5. */
  columns?: number;
  /** Match DataTable `compact` padding. Defaults to false. */
  compact?: boolean;
  /** Render the table header row. Defaults to true. */
  showHeader?: boolean;
  className?: string;
}

/**
 * Table skeleton matching `DataTable` surface, border, header, and row dividers.
 */
export const SkeletonTable: React.FC<SkeletonTableProps> = ({
  rows = 5,
  columns = 5,
  compact = false,
  showHeader = true,
  className = '',
}) => {
  const cellPad = compact ? 'px-gutter-sm py-gutter-sm' : 'px-gutter-md py-gutter-sm';
  const rowCount = Math.max(1, rows);
  const colCount = Math.max(1, columns);

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading table"
      className={`w-full overflow-x-auto bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded ${className}`}
    >
      <span className="sr-only">Loading table data...</span>
      <table className="w-full text-left border-collapse">
        {showHeader && (
          <thead>
            <tr className="border-b border-light-outline dark:border-dark-outline bg-light-surface-container/40 dark:bg-dark-surface-container/40">
              {Array.from({ length: colCount }).map((_, cIdx) => (
                <th key={cIdx} scope="col" className={cellPad}>
                  <Skeleton className="h-3 w-20" />
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody className="divide-y divide-light-outline dark:divide-dark-outline">
          {Array.from({ length: rowCount }).map((_, rIdx) => (
            <tr key={rIdx}>
              {Array.from({ length: colCount }).map((_, cIdx) => (
                <td key={cIdx} className={cellPad}>
                  <Skeleton
                    className={`h-3.5 ${
                      cIdx === 0
                        ? 'w-32'
                        : cIdx === colCount - 1
                          ? 'w-16 ml-auto'
                          : 'w-24'
                    }`}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export interface SkeletonListProps {
  /** Number of list items to render. Defaults to 4. */
  items?: number;
  /** 'row' for compact list/audit items; 'question' for QuestionCard / review items. */
  variant?: 'row' | 'question';
  className?: string;
}

/**
 * List skeleton for feeds, audit logs, duplicate queues, or question cards.
 */
export const SkeletonList: React.FC<SkeletonListProps> = ({
  items = 4,
  variant = 'row',
  className = '',
}) => {
  const count = Math.max(1, items);

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading list"
      className={`flex flex-col gap-gutter-sm ${className}`}
    >
      <span className="sr-only">Loading items...</span>
      {Array.from({ length: count }).map((_, idx) =>
        variant === 'question' ? (
          <article
            key={idx}
            className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm"
          >
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-xs">
                <Skeleton className="h-5 w-14" rounded="full" />
                <Skeleton className="h-5 w-20" rounded="full" />
              </div>
              <Skeleton className="h-4 w-16" />
            </div>
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-xs pt-gutter-xs">
              <Skeleton className="h-8 w-full" rounded="sm" />
              <Skeleton className="h-8 w-full" rounded="sm" />
            </div>
          </article>
        ) : (
          <div
            key={idx}
            className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex items-center justify-between gap-gutter-md"
          >
            <div className="flex flex-col gap-gutter-xs flex-1 min-w-0">
              <Skeleton className="h-4 w-48 max-w-full" />
              <Skeleton className="h-3 w-32 max-w-full" />
            </div>
            <Skeleton className="h-6 w-20 shrink-0" rounded="full" />
          </div>
        ),
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  Spinner Components                                                        */
/* -------------------------------------------------------------------------- */

export interface SpinnerProps {
  /** Icon size. Use 'xs' or 'sm' inside buttons; 'md' or 'lg' for sections. */
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** Color tone. 'current' inherits button/text color. */
  tone?: 'current' | 'accent' | 'primary' | 'muted';
  /** Accessible label announced to screen readers. Defaults to 'Loading'. */
  label?: string;
  className?: string;
}

const SPINNER_SIZE_CLASS: Record<NonNullable<SpinnerProps['size']>, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-6 h-6',
  lg: 'w-8 h-8',
};

const SPINNER_TONE_CLASS: Record<NonNullable<SpinnerProps['tone']>, string> = {
  current: 'text-current',
  accent: 'text-light-accent dark:text-dark-accent',
  primary: 'text-light-primary dark:text-dark-primary',
  muted: 'text-light-on-surface-variant dark:text-dark-on-surface-variant',
};

/**
 * Inline spinner for buttons, badges, and compact status indicators.
 */
export const Spinner: React.FC<SpinnerProps> = ({
  size = 'sm',
  tone = 'current',
  label = 'Loading',
  className = '',
}) => (
  <span
    role="status"
    aria-live="polite"
    className={`inline-flex items-center justify-center shrink-0 ${className}`}
  >
    <Loader2
      aria-hidden="true"
      className={`motion-safe:animate-spin ${SPINNER_SIZE_CLASS[size]} ${SPINNER_TONE_CLASS[tone]}`}
    />
    <span className="sr-only">{label}</span>
  </span>
);

export interface SectionSpinnerProps {
  /** Optional visible caption below the spinner. */
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  /** Minimum height utility class for the container. Defaults to 'min-h-48'. */
  minHeightClass?: string;
  className?: string;
}

/**
 * Centered section/panel spinner for modal bodies, drawers, or async blocks
 * where a structural skeleton isn't applicable.
 */
export const SectionSpinner: React.FC<SectionSpinnerProps> = ({
  label = 'Loading...',
  size = 'md',
  minHeightClass = 'min-h-48',
  className = '',
}) => (
  <div
    role="status"
    aria-live="polite"
    className={`w-full ${minHeightClass} flex flex-col items-center justify-center gap-gutter-sm p-gutter-lg text-light-on-surface-variant dark:text-dark-on-surface-variant ${className}`}
  >
    <Loader2
      aria-hidden="true"
      className={`motion-safe:animate-spin text-light-accent dark:text-dark-accent ${SPINNER_SIZE_CLASS[size]}`}
    />
    {label && <p className="font-body text-body-sm">{label}</p>}
  </div>
);

export interface OverlaySpinnerProps {
  /** Whether the overlay is visible. Defaults to true. */
  active?: boolean;
  /** Fixed viewport overlay vs absolute parent-container overlay. Defaults to false. */
  fullScreen?: boolean;
  /** Optional visible message inside the overlay pill. */
  label?: string;
  className?: string;
}

/**
 * Blocking overlay spinner for full-screen bootstraps, live exam initialization,
 * or modal/section submission locks. Parent must be `relative` when `fullScreen` is false.
 */
export const OverlaySpinner: React.FC<OverlaySpinnerProps> = ({
  active = true,
  fullScreen = false,
  label = 'Loading...',
  className = '',
}) => {
  if (!active) return null;

  return (
    <div
      role="status"
      aria-live="assertive"
      aria-busy="true"
      className={`${
        fullScreen ? 'fixed inset-0 z-50' : 'absolute inset-0 z-20 rounded-[inherit]'
      } bg-light-surface/75 dark:bg-dark-surface/75 backdrop-blur-[1px] flex items-center justify-center p-gutter-md ${className}`}
    >
      <div className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md px-gutter-lg py-gutter-md flex items-center gap-gutter-sm shadow-sm">
        <Loader2
          aria-hidden="true"
          className="w-5 h-5 motion-safe:animate-spin text-light-accent dark:text-dark-accent shrink-0"
        />
        <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
          {label}
        </span>
      </div>
    </div>
  );
};
