import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export const card = 'bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm';
export const input = 'w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-xs font-body text-body-md';
export const button = 'px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg cursor-pointer disabled:opacity-50 disabled:cursor-default';
export const plain = 'px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export const Page: React.FC<{ title: string; back?: string; children: React.ReactNode }> = ({ title, back, children }) => {
  const navigate = useNavigate();
  return (
    <div className="w-full text-light-on-surface dark:text-dark-on-surface font-body">
      <div className="max-w-4xl mx-auto flex flex-col gap-gutter-md">
        {back && (
          <button type="button" onClick={() => navigate(back)} className={`${plain} self-start inline-flex items-center gap-gutter-xs`}>
            <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back
          </button>
        )}
        <h1 className="font-headline text-headline-lg">{title}</h1>
        {children}
      </div>
    </div>
  );
};

export const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="flex flex-col gap-1 font-label text-label-md">
    {label}
    {children}
  </label>
);
