import React from 'react';

interface FilterBarProps {
  children: React.ReactNode;
  className?: string;
}

export const FilterBar: React.FC<FilterBarProps> = ({ children, className = '' }) => {
  return (
    <section
      aria-label="Filter controls"
      className={`bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md grid grid-cols-1 md:grid-cols-12 gap-gutter-md items-end ${className}`}
    >
      {children}
    </section>
  );
};
