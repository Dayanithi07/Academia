import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { SkeletonCard } from '../../components/common/Loader';
import { enterFullscreen } from '../../lib/useExamIntegrity';
import { useApi } from '../../lib/useApi';
import type { StudentAssignedExam } from '../../types/academia';
import { button, card, Page, plain } from '../workflow/ui';

interface RawExam {
  id: string;
  title: string;
  subject: string;
  class_level: number;
  duration_minutes: number;
  total_marks: number;
  status: string;
  opens_at?: string | null;
  closes_at?: string | null;
  violation_policy?: string | null;
  max_violations?: number | null;
}

const fmt = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Not set';

/** Wording for the integrity policy; falls back to generic text while the server has not sent one. */
export function integrityText(policy?: string | null, max?: number | null): string {
  const limit = max && max > 0 ? max : 3;
  if (policy === 'auto_submit') {
    return `The examination is submitted automatically after ${limit} violations (tab switches or leaving fullscreen).`;
  }
  if (policy === 'warn') {
    return `You receive a warning for each violation, up to ${limit}. Every violation is reported to your teacher.`;
  }
  return `Violations are counted and reported to your teacher. The default limit is ${limit}; your teacher chooses whether reaching it only warns you or submits the paper automatically.`;
}

interface Props {
  exams: StudentAssignedExam[];
}

export const ExamInstructionsPage: React.FC<Props> = ({ exams }) => {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const { data, isLoading } = useApi<RawExam[]>('/student/exams');
  const [agreed, setAgreed] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const raw = data?.find((e) => e.id === examId);
  const mapped = exams.find((e) => e.id === examId);

  if (isLoading && !raw) {
    return <Page title="Examination Instructions" back="/student/exams"><SkeletonCard /></Page>;
  }
  if (!raw) {
    return (
      <Page title="Examination Instructions" back="/student/exams">
        <div className={card}>This examination was not found or is not assigned to you.</div>
      </Page>
    );
  }

  const now = Date.now();
  const opens = raw.opens_at ? new Date(raw.opens_at).getTime() : null;
  const closes = raw.closes_at ? new Date(raw.closes_at).getTime() : null;
  const submitted = Boolean(mapped?.attemptId) || mapped?.status === 'Submitted';
  const isLive = raw.status === 'Live' && (opens === null || opens <= now) && (closes === null || closes > now);
  const canStart = agreed && isLive && !submitted;
  const note = submitted
    ? 'You have already submitted this examination.'
    : isLive
      ? ''
      : opens && opens > now
        ? `This examination opens ${fmt(raw.opens_at)}.`
        : 'This examination is not open.';

  const start = () => {
    if (!canStart) return;
    // Must run inside this click: browsers refuse fullscreen without a user gesture.
    void enterFullscreen();
    navigate(`/student/exams/${raw.id}/live`);
  };

  const facts: [string, string][] = [
    ['Subject', raw.subject],
    ['Class', String(raw.class_level)],
    ['Duration', `${raw.duration_minutes} minutes`],
    ['Total marks', String(raw.total_marks)],
    ['Opens', fmt(raw.opens_at)],
    ['Closes', fmt(raw.closes_at)],
  ];

  return (
    <Page title={raw.title} back="/student/exams">
      <section className={card} aria-label="Examination details">
        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-sm">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{k}</dt>
              <dd className="font-mono text-mono-md">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={card} aria-label="Rules">
        <h2 className="font-headline text-headline-sm">Rules</h2>
        <ul className="list-disc pl-5 flex flex-col gap-gutter-xs text-body-md">
          <li>You have one attempt. Once you start, you cannot restart the paper.</li>
          <li>The timer is enforced by the server clock; refreshing or reopening the page does not add time.</li>
          <li>Answers autosave every few seconds. You can mark questions for review and revisit them before submitting.</li>
          <li>The paper is submitted automatically when the timer reaches 00:00:00.</li>
        </ul>
      </section>

      <section className={card} aria-label="Integrity policy">
        <h2 className="font-headline text-headline-sm">Integrity policy</h2>
        <ul className="list-disc pl-5 flex flex-col gap-gutter-xs text-body-md">
          <li>The examination runs in fullscreen. Leaving fullscreen is recorded.</li>
          <li>Switching tabs or windows is recorded and reported to your teacher.</li>
          <li>{integrityText(raw.violation_policy, raw.max_violations)}</li>
        </ul>
      </section>

      <div className={card}>
        <label className="flex items-start gap-gutter-sm font-body text-body-md cursor-pointer">
          <input
            type="checkbox"
            className="mt-1"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
          />
          I have read and understood the instructions
        </label>
        {note && <p role="status" className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{note}</p>}
        <div className="flex gap-gutter-sm justify-end">
          <button type="button" className={plain} onClick={() => navigate('/student/exams')}>Back to exams</button>
          <button type="button" className={button} disabled={!canStart} onClick={start}>Start examination</button>
        </div>
      </div>
    </Page>
  );
};
