import React from 'react';

interface StatCardProps {
  title: string;
  value: string;
  subtitle?: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  progressPercent?: number;
  valueTone?: 'default' | 'success' | 'error';
  onClick?: () => void;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  icon,
  badge,
  progressPercent,
  valueTone = 'default',
  onClick,
}) => {
  const valueColorClass =
    valueTone === 'success'
      ? 'text-light-success dark:text-dark-success'
      : valueTone === 'error'
        ? 'text-light-error dark:text-dark-error'
        : 'text-light-on-surface dark:text-dark-on-surface';

  const cardClasses = `h-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md sm:p-gutter-lg flex flex-col justify-between gap-gutter-sm text-left ${
    onClick
      ? 'hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover transition-colors duration-state-change cursor-pointer'
      : ''
  }`;

  const content = (
    <>
      <header className="flex items-center justify-between gap-gutter-sm w-full">
        <h2 className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {title}
        </h2>
        {badge ? (
          badge
        ) : icon ? (
          <span className="shrink-0">{icon}</span>
        ) : null}
      </header>

      <div className="flex flex-col gap-gutter-xs w-full">
        <p className={`font-mono text-headline-md sm:text-headline-lg tabular-nums ${valueColorClass}`}>
          {value}
        </p>

        {typeof progressPercent === 'number' && (
          <div className="w-full h-1.5 rounded-full bg-light-outline dark:bg-dark-outline overflow-hidden my-1">
            <div
              className="h-full bg-light-accent dark:bg-dark-accent rounded-full transition-all duration-surface-enter"
              style={{ width: `${Math.max(0, Math.min(100, progressPercent))}%` }}
            />
          </div>
        )}

        {subtitle && (
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
            {subtitle}
          </p>
        )}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cardClasses}>
        {content}
      </button>
    );
  }

  return <article className={cardClasses}>{content}</article>;
};
