import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CustomSelect } from '../../components/common/CustomSelect';
import { SectionSpinner, Spinner } from '../../components/common/Loader';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useApi } from '../../lib/useApi';
import { schoolApi, type ApiExam, type ApiIntegrityEvent, type ApiScript } from '../../services/schoolApi';
import { LoadError } from '../workflow/DataRoutes';
import { button, card, input } from '../workflow/ui';

const formatTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—');

const summarizeIntegrity = (events: ApiIntegrityEvent[] = []) => {
  const tabs = events.filter((e) => e.kind === 'tab_hidden');
  const awaySeconds = Math.round(tabs.reduce((sum, e) => sum + (e.duration_ms ?? 0), 0) / 1000);
  const exits = events.filter((e) => e.kind === 'fullscreen_exit').length;
  const other = events.filter((e) => ['copy', 'paste', 'contextmenu'].includes(e.kind)).length;
  return { tabs: tabs.length, awaySeconds, exits, other, clean: tabs.length + exits + other === 0 };
};

const REASONS: Record<string, string> = { student: 'Submitted by student', timeout: 'Auto-submitted at the deadline', closed: 'Closed by the exam window', violations: 'Auto-submitted: too many violations' };

const formatCountdown = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':');
};

const ScriptRow: React.FC<{ examId: string; script: ApiScript; events?: ApiIntegrityEvent[]; locked: boolean }> = ({ examId, script, events, locked }) => {
  const integrity = summarizeIntegrity(events);
  const queryClient = useQueryClient();
  const [score, setScore] = useState(script.score === null ? '' : String(script.score));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const waiting = script.status === 'In Progress' || locked;

  useEffect(() => setScore(script.score === null ? '' : String(script.score)), [script.score]);

  const save = async () => {
    const value = Number(score);
    if (score.trim() === '' || Number.isNaN(value) || value < 0) {
      setMessage({ ok: false, text: 'Enter a score of 0 or more.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await schoolApi.grade(examId, script.id, value);
      await queryClient.invalidateQueries({ queryKey: ['teacher'] });
      setMessage({ ok: true, text: 'Saved' });
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    }
    setSaving(false);
  };

  return (
    <div className={card}>
      <div className="flex flex-wrap items-center gap-gutter-sm justify-between">
        <div className="flex flex-col">
          <span className="font-title text-title-md">{script.student_name}</span>
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Submitted {formatTime(script.submitted_at)}
          </span>
        </div>
        <StatusBadge label={script.status} />
      </div>
      {script.submit_reason && (
        <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{REASONS[script.submit_reason] ?? script.submit_reason}</span>
      )}
      <span className={`font-body text-body-sm ${integrity.clean ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant' : 'text-light-error dark:text-dark-error'}`}>
        {integrity.clean
          ? 'Integrity: no violations recorded'
          : `Integrity: ${integrity.tabs} tab switch${integrity.tabs === 1 ? '' : 'es'} (${integrity.awaySeconds}s away), ${integrity.exits} fullscreen exit${integrity.exits === 1 ? '' : 's'}${integrity.other ? `, ${integrity.other} copy/paste/right-click` : ''}`}
      </span>
      <div className="flex flex-wrap items-center gap-gutter-sm">
        <label className="flex items-center gap-gutter-xs font-label text-label-md">
          Score
          <input
            className={`${input} w-24`}
            type="number"
            min={0}
            max={script.max_score}
            step="0.5"
            value={score}
            disabled={waiting || saving}
            onChange={(e) => setScore(e.target.value)}
            aria-label={`Score for ${script.student_name}`}
          />
          <span>/ {script.max_score}</span>
        </label>
        <button type="button" className={button} disabled={waiting || saving} onClick={save}>
          {saving ? <Spinner size="sm" /> : 'Save score'}
        </button>
        {waiting && <span className="font-body text-body-sm">{locked ? 'Scoring opens when the examination closes.' : 'Still in progress: scoring opens after submission.'}</span>}
        {message && (
          <span role={message.ok ? 'status' : 'alert'} className="font-body text-body-sm">
            {message.ok ? '✓' : '⚠'} {message.text}
          </span>
        )}
      </div>
    </div>
  );
};

/** Lists the submitted scripts of one exam; the teacher can adjust any student's total score. */
export const TeacherScriptsPage: React.FC = () => {
  const { examId } = useParams();
  const navigate = useNavigate();
  const exams = useApi<ApiExam[]>('/teacher/exams');
  const selected = examId ?? exams.data?.[0]?.id;
  const scripts = useQuery({
    queryKey: ['teacher', 'scripts', selected],
    queryFn: () => schoolApi.scripts(selected as string),
    enabled: Boolean(selected),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const selectedExam = exams.data?.find((e) => e.id === selected);
  const closesAtMs = selectedExam?.closes_at ? new Date(selectedExam.closes_at).getTime() : null;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const remaining = closesAtMs === null ? 0 : closesAtMs - nowMs;
  const locked = remaining > 0;
  useEffect(() => {
    if (closesAtMs === null || closesAtMs <= Date.now()) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [closesAtMs]);
  const wasLocked = React.useRef(false);
  useEffect(() => {
    // The moment the window closes, reload: the server has just finalised every open attempt.
    if (wasLocked.current && !locked) {
      void scripts.refetch();
      void exams.refetch();
    }
    wasLocked.current = locked;
  }, [locked]); // eslint-disable-line react-hooks/exhaustive-deps
  const integrity = useQuery({
    queryKey: ['teacher', 'integrity', selected],
    queryFn: () => schoolApi.integrity(selected as string),
    enabled: Boolean(selected),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  if (exams.isLoading) return <SectionSpinner label="Loading examinations..." />;
  if (exams.error) return <LoadError error={exams.error} onRetry={() => void exams.refetch()} />;
  if (!exams.data?.length) {
    return (
      <div className={card}>
        <p className="font-body text-body-md">
          No examinations yet. Publish an exam from <strong>Create Examination</strong> and its submitted scripts will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl w-full mx-auto flex flex-col gap-gutter-md">
      <div className={card}>
        <label className="flex flex-col gap-1 font-label text-label-md">
          Examination
          <CustomSelect
            ariaLabel="Examination"
            value={selected ?? ''}
            onChange={(id) => navigate(`/teacher/exams/${id}/evaluate`)}
            options={exams.data.map((e) => ({ value: e.id, label: `${e.title} (Class ${e.class_level} ${e.subject})` }))}
          />
        </label>
        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Multiple-choice answers are marked automatically. Use this page to adjust a student's total score.
        </p>
      </div>

      {locked && (
        <div className={card} role="status">
          <p className="font-body text-body-md">
            Scripts open when the examination closes in <strong className="tabular-nums">{formatCountdown(remaining)}</strong>.
            Until then you see who is writing; answers and scoring unlock at the deadline.
          </p>
        </div>
      )}
      {scripts.isLoading && <SectionSpinner label="Loading scripts..." minHeightClass="min-h-32" />}
      {scripts.error && <LoadError error={scripts.error} onRetry={() => void scripts.refetch()} />}
      {scripts.data?.length === 0 && (
        <div className={card}>
          <p className="font-body text-body-md">No student has started this examination yet.</p>
        </div>
      )}
      {scripts.data?.map((script) => (
        <ScriptRow key={script.id} examId={selected as string} script={script} events={integrity.data?.[script.id]} locked={locked} />
      ))}
    </div>
  );
};
