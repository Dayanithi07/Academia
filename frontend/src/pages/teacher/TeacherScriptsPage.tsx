import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  ClipboardCheck,
  Download,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { SectionSpinner, Spinner } from '../../components/common/Loader';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useApi } from '../../lib/useApi';
import { useSessionState } from '../../lib/useSessionState';
import {
  schoolApi,
  type ApiExam,
  type ApiIntegrityEvent,
  type ApiScript,
} from '../../services/schoolApi';
import { LoadError } from '../workflow/DataRoutes';
import { button, card, input } from '../workflow/ui';

const formatTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—';

const summarizeIntegrity = (events: ApiIntegrityEvent[] = []) => {
  const tabs = events.filter((e) => e.kind === 'tab_hidden');
  const awaySeconds = Math.round(tabs.reduce((sum, e) => sum + (e.duration_ms ?? 0), 0) / 1000);
  const exits = events.filter((e) => e.kind === 'fullscreen_exit').length;
  const other = events.filter((e) => ['copy', 'paste', 'contextmenu'].includes(e.kind)).length;
  const total = tabs.length + exits + other;
  return { tabs: tabs.length, awaySeconds, exits, other, total, clean: total === 0 };
};

const REASONS: Record<string, string> = {
  student: 'Submitted by student',
  timeout: 'Auto-submitted at deadline',
  closed: 'Closed by exam window',
  violations: 'Auto-submitted (violation limit)',
};

const formatCountdown = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
};

const SCRIPTS_LOCKED = /open when the examination closes/i;

type ScriptFilter = 'all' | 'submitted' | 'evaluated' | 'in_progress' | 'flagged';

const ScriptRow: React.FC<{
  examId: string;
  script: ApiScript;
  events?: ApiIntegrityEvent[];
  locked: boolean;
}> = ({ examId, script, events, locked }) => {
  const navigate = useNavigate();
  const integrity = summarizeIntegrity(events);
  const queryClient = useQueryClient();
  const [score, setScore] = useState(script.score === null ? '' : String(script.score));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const waiting = script.status === 'In Progress' || locked;

  useEffect(() => {
    setScore(script.score === null ? '' : String(script.score));
  }, [script.score]);

  const quickSave = async () => {
    const value = Number(score);
    if (score.trim() === '' || Number.isNaN(value) || value < 0 || value > script.max_score) {
      setMessage({ ok: false, text: `Enter a score between 0 and ${script.max_score}.` });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await schoolApi.grade(examId, script.id, { score: value });
      await queryClient.invalidateQueries({ queryKey: ['teacher'] });
      setMessage({ ok: true, text: 'Saved' });
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const statusTone =
    script.status === 'Evaluated'
      ? 'success'
      : script.status === 'Submitted'
      ? 'accent'
      : 'neutral';

  const initialScore = script.score === null ? '' : String(script.score);
  const isScoreChanged = score.trim() !== initialScore;

  return (
    <div className={card}>
      <div className="flex flex-wrap items-start gap-gutter-sm justify-between">
        <div className="flex flex-col gap-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-title text-title-md">{script.student_name}</span>
            <StatusBadge label={script.status} tone={statusTone} />
            {script.appeal_status === 'Appealed' && (
              <StatusBadge label="Appeal Requested" tone="warning" />
            )}
            {script.student_confirmed && (
              <StatusBadge label="Confirmed" tone="success" />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span>Submitted {formatTime(script.submitted_at)}</span>
            {script.submit_reason && (
              <>
                <span>·</span>
                <span>{REASONS[script.submit_reason] ?? script.submit_reason}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-label-sm border ${
              integrity.clean
                ? 'border-light-success/30 dark:border-dark-success/30 bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint'
                : 'border-light-error/30 dark:border-dark-error/30 bg-light-error-tint dark:bg-dark-error-tint text-light-error dark:text-dark-error'
            }`}
          >
            {integrity.clean ? (
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {integrity.clean
                ? 'Clean'
                : `${integrity.tabs} tab · ${integrity.exits} exit${integrity.awaySeconds ? ` · ${integrity.awaySeconds}s` : ''}`}
            </span>
          </span>

          <button
            type="button"
            disabled={script.status === 'In Progress'}
            onClick={() => navigate(`/teacher/exams/${examId}/evaluate/${script.id}`)}
            className={`${button} inline-flex items-center gap-1.5 disabled:opacity-45`}
          >
            <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
            <span>Open &amp; Correct</span>
          </button>
        </div>
      </div>

      {/* Quick Total Override Row */}
      <div className="flex flex-wrap items-center gap-gutter-sm pt-2 border-t border-light-outline/60 dark:border-dark-outline/60">
        <div className="flex items-center gap-2 shrink-0">
          <label className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant" htmlFor={`score-${script.id}`}>
            Total Score
          </label>
          <input
            id={`score-${script.id}`}
            className={`${input} w-24 tabular-nums`}
            type="text"
            inputMode="decimal"
            value={score}
            disabled={waiting || saving}
            onChange={(e) => setScore(e.target.value.replace(/[^0-9.]/g, ''))}
            aria-label={`Score for ${script.student_name}`}
          />
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
            / {script.max_score}
          </span>
        </div>

        <button
          type="button"
          className="px-3 py-1.5 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-sm cursor-pointer disabled:opacity-45"
          disabled={waiting || saving || !isScoreChanged}
          onClick={quickSave}
        >
          {saving ? <Spinner size="sm" /> : 'Quick Save'}
        </button>

        {script.status === 'In Progress' && !locked && (
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Scoring opens after submission.
          </span>
        )}
        {message && (
          <span
            role={message.ok ? 'status' : 'alert'}
            className={`font-body text-body-sm ${
              message.ok ? 'text-light-success dark:text-dark-success' : 'text-light-error dark:text-dark-error'
            }`}
          >
            {message.ok ? '✓' : '⚠'} {message.text}
          </span>
        )}
      </div>
    </div>
  );
};

/** Step 1: Examinations directory (/teacher/evaluate). Step 2: Scripts list (/teacher/exams/:examId/evaluate). */
export const TeacherScriptsPage: React.FC = () => {
  const { examId } = useParams();
  const navigate = useNavigate();
  const exams = useApi<ApiExam[]>('/teacher/exams');
  const [examSearch, setExamSearch] = useSessionState('teacher_scripts.examSearch', '');
  const [examStatusFilter, setExamStatusFilter] = useSessionState<'all' | 'Live' | 'Scheduled' | 'Completed'>('teacher_scripts.examStatusFilter', 'all');

  const [search, setSearch] = useSessionState(`teacher_scripts:${examId ?? 'dir'}.search`, '');
  const [filter, setFilter] = useSessionState<ScriptFilter>(`teacher_scripts:${examId ?? 'dir'}.filter`, 'all');

  const selectedExam = exams.data?.find((e) => e.id === examId);
  const closesAtMs = selectedExam?.closes_at ? new Date(selectedExam.closes_at).getTime() : null;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const remaining = closesAtMs === null ? 0 : closesAtMs - nowMs;
  const timeLocked = Boolean(examId) && remaining > 0;

  // Scripts and integrity are not even requested while the window is open (the server answers 409).
  const canFetch = Boolean(examId) && Boolean(selectedExam) && !timeLocked;
  const lockedAnswer = (err: unknown) => err instanceof Error && SCRIPTS_LOCKED.test(err.message);
  const scripts = useQuery({
    queryKey: ['teacher', 'scripts', examId],
    queryFn: () => schoolApi.scripts(examId as string),
    enabled: canFetch,
    staleTime: 0,
    refetchOnMount: 'always',
    retry: (count, err) => !lockedAnswer(err) && count < 2,
  });
  const integrity = useQuery({
    queryKey: ['teacher', 'integrity', examId],
    queryFn: () => schoolApi.integrity(examId as string),
    enabled: canFetch,
    staleTime: 0,
    refetchOnMount: 'always',
    retry: (count, err) => !lockedAnswer(err) && count < 2,
  });
  const locked = timeLocked || lockedAnswer(scripts.error) || lockedAnswer(integrity.error);
  const roster = useQuery({
    queryKey: ['teacher', 'roster', examId],
    queryFn: () => schoolApi.roster(examId ?? ''),
    enabled: Boolean(examId) && locked,
    refetchInterval: locked ? 15000 : false,
  });
  const [extendingId, setExtendingId] = useState<string | null>(null);
  const handleExtend = async (attemptId: string, extraMinutes = 5) => {
    setExtendingId(attemptId);
    try {
      await schoolApi.extendTime(examId ?? '', attemptId, extraMinutes);
      await roster.refetch();
    } finally {
      setExtendingId(null);
    }
  };

  useEffect(() => {
    if (closesAtMs === null || closesAtMs <= Date.now()) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [closesAtMs]);

  const wasLocked = React.useRef(false);
  useEffect(() => {
    if (wasLocked.current && !timeLocked && examId) {
      void exams.refetch();
      void scripts.refetch();
      void integrity.refetch();
    }
    wasLocked.current = timeLocked;
  }, [timeLocked]); // eslint-disable-line react-hooks/exhaustive-deps

  const allScripts = scripts.data ?? [];
  const stats = useMemo(() => {
    const submitted = allScripts.filter((s) => s.status === 'Submitted').length;
    const evaluated = allScripts.filter((s) => s.status === 'Evaluated').length;
    const inProgress = allScripts.filter((s) => s.status === 'In Progress').length;
    const scored = allScripts.filter((s) => s.status !== 'In Progress' && s.score !== null);
    const avg =
      scored.length > 0
        ? (scored.reduce((sum, s) => sum + (s.score ?? 0), 0) / scored.length).toFixed(1)
        : '—';
    return { total: allScripts.length, submitted, evaluated, inProgress, avg };
  }, [allScripts]);

  const filteredScripts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allScripts.filter((s) => {
      if (q && !s.student_name.toLowerCase().includes(q)) return false;
      if (filter === 'submitted') return s.status === 'Submitted';
      if (filter === 'evaluated') return s.status === 'Evaluated';
      if (filter === 'in_progress') return s.status === 'In Progress';
      if (filter === 'flagged') {
        const ev = integrity.data?.[s.id] ?? [];
        return ev.length > 0 || (s.violation_count ?? 0) > 0;
      }
      return true;
    });
  }, [allScripts, search, filter, integrity.data]);

  const filteredExams = useMemo(() => {
    const list = exams.data ?? [];
    const q = examSearch.trim().toLowerCase();
    return list.filter((e) => {
      if (q && !`${e.title} ${e.subject}`.toLowerCase().includes(q)) return false;
      if (examStatusFilter !== 'all' && e.status !== examStatusFilter) return false;
      return true;
    });
  }, [exams.data, examSearch, examStatusFilter]);

  const exportCsv = () => {
    if (!selectedExam || allScripts.length === 0) return;
    const esc = (v: string | number) => {
      const s = String(v).replace(/"/g, '""');
      return /^[=+\-@]/.test(s) ? `"'${s}"` : `"${s}"`;
    };
    const header = ['Student', 'Status', 'Score', 'Max Score', 'Violations', 'Submit Reason', 'Submitted At'];
    const rows = allScripts.map((s) => [
      esc(s.student_name),
      esc(s.status),
      esc(s.score ?? ''),
      esc(s.max_score),
      esc(s.violation_count ?? 0),
      esc(s.submit_reason ?? ''),
      esc(s.submitted_at ?? ''),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedExam.title.replace(/[^a-z0-9]+/gi, '_').toLowerCase()}_marks.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (exams.isLoading) return <SectionSpinner label="Loading examinations..." />;
  if (exams.error) return <LoadError error={exams.error} onRetry={() => void exams.refetch()} />;
  if (!exams.data?.length) {
    return (
      <div className={card}>
        <p className="font-body text-body-md">
          No examinations yet. Publish an exam from{' '}
          <button
            type="button"
            onClick={() => navigate('/teacher/exams/new')}
            className="font-semibold text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
          >
            Create Examination
          </button>{' '}
          and its submitted scripts will appear here.
        </p>
      </div>
    );
  }

  // Step 1: Examinations Directory (/teacher/evaluate)
  if (!examId) {
    return (
      <div className="max-w-5xl w-full mx-auto flex flex-col gap-gutter-md">
        <div className={card}>
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-sm">Select an Examination to Evaluate</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Open an examination to view student submissions and correct written answers question by question.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void exams.refetch()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-sm cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${exams.isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-2">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true" />
              <input
                type="text"
                className={`${input} w-full pl-9`}
                placeholder="Search examinations..."
                value={examSearch}
                onChange={(e) => setExamSearch(e.target.value)}
                aria-label="Search examinations"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'Live', 'Scheduled', 'Completed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setExamStatusFilter(st)}
                  className={`px-3 py-1.5 rounded font-label text-label-sm border cursor-pointer ${
                    examStatusFilter === st
                      ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-transparent'
                      : 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {st === 'all' ? `All (${exams.data.length})` : st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredExams.length === 0 ? (
          <div className={card}>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              No examinations match your filter.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-gutter-sm">
            {filteredExams.map((exam) => (
              <div
                key={exam.id}
                className={`${card} flex-row flex-wrap items-center justify-between gap-gutter-sm`}
              >
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-title text-title-md">{exam.title}</span>
                    <StatusBadge
                      label={exam.status}
                      tone={exam.status === 'Live' ? 'success' : exam.status === 'Scheduled' ? 'accent' : 'neutral'}
                    />
                  </div>
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Class {exam.class_level} {exam.subject} · {exam.duration_minutes} mins · {exam.total_marks} Marks
                    {exam.closes_at ? ` · Closes ${formatTime(exam.closes_at)}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/teacher/exams/${exam.id}/evaluate`)}
                  className={`${button} inline-flex items-center gap-1.5 shrink-0`}
                >
                  <span>Open Scripts</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Step 2: Student Scripts List (/teacher/exams/:examId/evaluate)
  return (
    <div className="max-w-5xl w-full mx-auto flex flex-col gap-gutter-md">
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => navigate('/teacher/evaluate')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-sm cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to Examinations</span>
            </button>
            {selectedExam && (
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <h2 className="font-headline text-headline-sm">{selectedExam.title}</h2>
                  <StatusBadge
                    label={selectedExam.status}
                    tone={selectedExam.status === 'Live' ? 'success' : selectedExam.status === 'Scheduled' ? 'accent' : 'neutral'}
                  />
                </div>
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Class {selectedExam.class_level} {selectedExam.subject} · {selectedExam.duration_minutes} mins · {selectedExam.total_marks} Marks
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={locked}
              onClick={() => {
                void scripts.refetch();
                void integrity.refetch();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-sm cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scripts.isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              disabled={allScripts.length === 0}
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-sm cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      </div>

      {locked && (
        <div className="flex flex-col gap-gutter-md">
          <div className={card} role="status">
            <p className="font-body text-body-md">
              {remaining > 0 ? (
                <>Scripts open when the examination closes in <strong className="tabular-nums">{formatCountdown(remaining)}</strong>.</>
              ) : (
                <>Scripts open when the examination closes.</>
              )}{' '}
              Student scripts and integrity reports stay hidden until the deadline.
            </p>
          </div>
          <div className={card}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-headline text-headline-sm">Live Student Roster ({roster.data?.length ?? 0})</h3>
              <button
                type="button"
                onClick={() => void roster.refetch()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-light-outline dark:border-dark-outline font-label text-label-sm cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${roster.isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>Refresh Roster</span>
              </button>
            </div>
            {!roster.data || roster.data.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No students have started this examination yet.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {roster.data.map((entry) => (
                  <div key={entry.attempt_id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface">
                    <div className="flex flex-col">
                      <span className="font-title text-title-sm">{entry.student_name}</span>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Deadline: {formatTime(entry.deadline_at)} · Violations: {entry.violation_count}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        label={entry.status}
                        tone={entry.status === 'In Progress' ? 'warning' : 'success'}
                      />
                      {entry.status === 'In Progress' && (
                        <button
                          type="button"
                          disabled={extendingId === entry.attempt_id}
                          onClick={() => void handleExtend(entry.attempt_id, 5)}
                          className="px-2.5 py-1 rounded border border-light-outline dark:border-dark-outline font-label text-label-sm hover:bg-light-surface-container-hover cursor-pointer disabled:opacity-50"
                        >
                          {extendingId === entry.attempt_id ? 'Extending...' : '+5m Time'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {!locked && (
        <>
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
        <div className={card}>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Total Scripts</span>
          <span className="font-headline text-headline-md tabular-nums">{stats.total}</span>
        </div>
        <div className={card}>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Needs Grading</span>
          <span className="font-headline text-headline-md tabular-nums">{stats.submitted}</span>
        </div>
        <div className={card}>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Evaluated</span>
          <span className="font-headline text-headline-md tabular-nums">{stats.evaluated}</span>
        </div>
        <div className={card}>
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Average Score</span>
          <span className="font-headline text-headline-md tabular-nums">
            {stats.avg === '—' ? '—' : `${stats.avg} / ${selectedExam?.total_marks ?? ''}`}
          </span>
        </div>
      </div>


      {/* Search & Status Filters */}
      {allScripts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true" />
            <input
              type="text"
              className={`${input} w-full pl-9`}
              placeholder="Search student..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search student"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter scripts">
            {(
              [
                ['all', `All (${stats.total})`],
                ['submitted', `Needs Grading (${stats.submitted})`],
                ['evaluated', `Evaluated (${stats.evaluated})`],
                ['in_progress', `In Progress (${stats.inProgress})`],
                ['flagged', 'Flagged'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 rounded font-label text-label-sm border cursor-pointer transition-colors ${
                  filter === key
                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-transparent'
                    : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {scripts.isLoading && <SectionSpinner label="Loading scripts..." minHeightClass="min-h-32" />}
      {scripts.error && <LoadError error={scripts.error} onRetry={() => void scripts.refetch()} />}
      {!scripts.isLoading && allScripts.length === 0 && (
        <div className={card}>
          <p className="font-body text-body-md">No student has started this examination yet.</p>
        </div>
      )}
      {!scripts.isLoading && allScripts.length > 0 && filteredScripts.length === 0 && (
        <div className={card}>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            No scripts match the current search or filter.
          </p>
        </div>
      )}
      {filteredScripts.map((script) => (
        <ScriptRow
          key={script.id}
          examId={examId}
          script={script}
          events={integrity.data?.[script.id]}
          locked={locked}
        />
      ))}
        </>
      )}
    </div>
  );
};
