import React from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import type { ExamStructure, Slice } from '../../lib/examStructure';

const Bar: React.FC<{ percent: number }> = ({ percent }) => (
  <div className="h-2 flex-1 rounded bg-light-surface dark:bg-dark-surface overflow-hidden" aria-hidden="true">
    <div className="h-full bg-light-primary dark:bg-dark-primary" style={{ width: `${Math.min(100, percent)}%` }} />
  </div>
);

const Row: React.FC<{ slice: Slice; prefix?: string }> = ({ slice, prefix }) => (
  <div className="flex items-center gap-gutter-sm font-body text-body-sm">
    <span className="w-40 truncate">{prefix ? `${prefix} · ` : ''}{slice.label}</span>
    <Bar percent={slice.percent} />
    <span className="w-36 text-right tabular-nums">{slice.count} Q · {slice.marks} marks · {slice.percent}%</span>
  </div>
);

const ICON = {
  ok: <CheckCircle2 className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-label="OK" />,
  warn: <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-label="Warning" />,
  block: <XCircle className="w-4 h-4 text-light-error dark:text-dark-error shrink-0" aria-label="Blocker" />,
};

/** Live summary of the exam being built: marks by type, difficulty and chapter, plus publish checks. */
export const ExamStructurePanel: React.FC<{ structure: ExamStructure; durationMinutes: number }> = ({ structure, durationMinutes }) => (
  <section aria-label="Exam structure" className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="font-headline text-headline-sm">Exam structure</h2>
      <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
        {structure.totalQuestions} questions · {structure.totalMarks} marks · suggested {structure.suggestedMinutes} min (you set {durationMinutes})
      </span>
    </div>
    {structure.totalQuestions === 0 ? (
      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Pick questions to see the mark distribution.</p>
    ) : (
      <>
        <div className="flex flex-col gap-1">
          <h3 className="font-label text-label-md font-semibold">Paper outline</h3>
          {structure.byKind.map((k) => <Row key={k.kind} slice={k} prefix={`Section ${k.section}`} />)}
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="font-label text-label-md font-semibold">By difficulty</h3>
          {structure.byDifficulty.map((d) => <Row key={d.label} slice={d} />)}
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="font-label text-label-md font-semibold">By chapter</h3>
          {structure.byChapter.map((c) => <Row key={c.label} slice={c} />)}
        </div>
      </>
    )}
    <ul className="flex flex-col gap-1" aria-label="Publish checks">
      {structure.checks.map((c, i) => (
        <li key={i} className="flex items-start gap-2 font-body text-body-sm">{ICON[c.level]}<span>{c.text}</span></li>
      ))}
    </ul>
  </section>
);
