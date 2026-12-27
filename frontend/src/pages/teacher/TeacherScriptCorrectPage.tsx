import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { SectionSpinner, Spinner } from '../../components/common/Loader';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useApi } from '../../lib/useApi';
import { readSessionDraft, removeSessionDraft, writeSessionDraft } from '../../lib/useSessionState';
import {
  schoolApi,
  type ApiExam,
  type ApiIntegrityEvent,
  type ApiScriptDetail,
} from '../../services/schoolApi';
import { formatMathText } from '../../utils/mathText';
import { LoadError } from '../workflow/DataRoutes';
import { button, card, input } from '../workflow/ui';

const OPTION_KEYS = ['A', 'B', 'C', 'D'] as const;

const KIND_LABELS: Record<'mcq' | 'short' | 'detailed', string> = {
  mcq: 'MCQ',
  short: 'Short Answer',
  detailed: 'Detailed',
};

const KIND_TONES: Record<'mcq' | 'short' | 'detailed', 'accent' | 'warning' | 'neutral'> = {
  mcq: 'accent',
  short: 'warning',
  detailed: 'neutral',
};

const summarizeIntegrity = (events: ApiIntegrityEvent[] = []) => {
  const tabs = events.filter((e) => e.kind === 'tab_hidden');
  const awaySeconds = Math.round(tabs.reduce((sum, e) => sum + (e.duration_ms ?? 0), 0) / 1000);
  const exits = events.filter((e) => e.kind === 'fullscreen_exit').length;
  const other = events.filter((e) => ['copy', 'paste', 'contextmenu'].includes(e.kind)).length;
  return { tabs: tabs.length, awaySeconds, exits, other, total: tabs.length + exits + other, clean: tabs.length + exits + other === 0 };
};

/** Question-by-question script correction workspace for a single student attempt. */
export const TeacherScriptCorrectPage: React.FC = () => {
  const { examId = '', attemptId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const exams = useApi<ApiExam[]>('/teacher/exams');
  const scriptsQuery = useQuery({
    queryKey: ['teacher', 'scripts', examId],
    queryFn: () => schoolApi.scripts(examId),
    enabled: Boolean(examId),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const detailQuery = useQuery({
    queryKey: ['teacher', 'script-detail', examId, attemptId],
    queryFn: () => schoolApi.scriptDetail(examId, attemptId),
    enabled: Boolean(examId && attemptId),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const integrityQuery = useQuery({
    queryKey: ['teacher', 'integrity', examId],
    queryFn: () => schoolApi.integrity(examId),
    enabled: Boolean(examId),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const [questionMarks, setQuestionMarks] = useState<Record<string, string>>({});
  const [questionRemarks, setQuestionRemarks] = useState<Record<string, string>>({});
  const [overallRemarks, setOverallRemarks] = useState('');
  const [initialSnapshot, setInitialSnapshot] = useState<{
    marks: Record<string, string>;
    remarks: Record<string, string>;
    overallRemarks: string;
  } | null>(null);
  const [showModelMap, setShowModelMap] = useState<Record<string, boolean>>({});
  const [showEvents, setShowEvents] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const detail: ApiScriptDetail | undefined = detailQuery.data;

  const draftKey = `teacher_script_correct:${attemptId}`;

  useEffect(() => {
    if (!detail) return;
    const initMarks: Record<string, string> = {};
    const initRemarks: Record<string, string> = {};
    for (const q of detail.questions) {
      const m = q.awarded_marks ?? q.auto_awarded ?? 0;
      initMarks[q.question_id] = String(m);
      initRemarks[q.question_id] = q.question_remark ?? '';
    }
    const saved = readSessionDraft<{
      marks?: Record<string, string>;
      remarks?: Record<string, string>;
      overallRemarks?: string;
    } | null>(draftKey, null);
    setQuestionMarks(saved?.marks ? { ...initMarks, ...saved.marks } : initMarks);
    setQuestionRemarks(saved?.remarks ? { ...initRemarks, ...saved.remarks } : initRemarks);
    setOverallRemarks(saved?.overallRemarks ?? detail.remarks ?? '');
    setInitialSnapshot({
      marks: initMarks,
      remarks: initRemarks,
      overallRemarks: detail.remarks ?? '',
    });
    setStatusMsg(null);
  }, [detail, draftKey]);

  const hasChanges = useMemo(() => {
    if (!initialSnapshot) return false;
    if (overallRemarks !== initialSnapshot.overallRemarks) return true;
    for (const qid of Object.keys(initialSnapshot.marks)) {
      if ((questionMarks[qid] ?? '') !== initialSnapshot.marks[qid]) return true;
      if ((questionRemarks[qid] ?? '') !== (initialSnapshot.remarks[qid] ?? '')) return true;
    }
    return false;
  }, [initialSnapshot, questionMarks, questionRemarks, overallRemarks]);

  useEffect(() => {
    if (!initialSnapshot || !attemptId) return;
    if (hasChanges) {
      writeSessionDraft(draftKey, {
        marks: questionMarks,
        remarks: questionRemarks,
        overallRemarks,
      });
    } else {
      removeSessionDraft(draftKey);
    }
  }, [attemptId, draftKey, hasChanges, initialSnapshot, overallRemarks, questionMarks, questionRemarks]);

  const exam = exams.data?.find((e) => e.id === examId);
  const allScripts = scriptsQuery.data ?? [];
  const gradableScripts = useMemo(
    () => allScripts.filter((s) => s.status !== 'In Progress'),
    [allScripts]
  );
  const currentIdx = gradableScripts.findIndex((s) => s.id === attemptId);
  const prevScript = currentIdx > 0 ? gradableScripts[currentIdx - 1] : null;
  const nextScript =
    currentIdx >= 0 && currentIdx < gradableScripts.length - 1 ? gradableScripts[currentIdx + 1] : null;
  const nextUnchecked = gradableScripts.find(
    (s) => s.id !== attemptId && s.status === 'Submitted'
  );

  const totals = useMemo(() => {
    if (!detail) return { mcq: 0, written: 0, total: 0 };
    let mcq = 0;
    let written = 0;
    for (const q of detail.questions) {
      const v = Number(questionMarks[q.question_id] ?? 0);
      const safe = Number.isNaN(v) ? 0 : Math.max(0, Math.min(q.marks, v));
      if (q.kind === 'mcq') mcq += safe;
      else written += safe;
    }
    return { mcq, written, total: mcq + written };
  }, [detail, questionMarks]);

  const markSections = useMemo(() => {
    if (!detail) return [];
    const byMarks = new Map<number, Array<{ q: ApiScriptDetail['questions'][number]; number: number }>>();
    detail.questions.forEach((q, idx) => {
      const list = byMarks.get(q.marks) ?? [];
      list.push({ q, number: idx + 1 });
      byMarks.set(q.marks, list);
    });
    return [...byMarks.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([marks, items], sIdx) => ({
        letter: String.fromCharCode(65 + sIdx),
        marks,
        items,
      }));
  }, [detail]);

  const events = integrityQuery.data?.[attemptId] ?? [];
  const integrity = summarizeIntegrity(events);

  const saveCorrection = async (goNextUnchecked = false) => {
    if (!detail) return;
    const parsedScores: Record<string, number> = {};
    for (const q of detail.questions) {
      const raw = (questionMarks[q.question_id] ?? '0').trim();
      const val = Number(raw === '' ? 0 : raw);
      if (Number.isNaN(val) || val < 0 || val > q.marks) {
        setStatusMsg({
          ok: false,
          text: `Question marks must be between 0 and ${q.marks} (check "${q.stem.slice(0, 40)}...").`,
        });
        return;
      }
      parsedScores[q.question_id] = val;
    }

    setSaving(true);
    setStatusMsg(null);
    try {
      await schoolApi.grade(examId, attemptId, {
        question_scores: parsedScores,
        question_remarks: questionRemarks,
        remarks: overallRemarks,
      });
      const savedMarks = Object.fromEntries(
        Object.entries(parsedScores).map(([k, v]) => [k, String(v)])
      );
      setInitialSnapshot({
        marks: savedMarks,
        remarks: { ...questionRemarks },
        overallRemarks,
      });
      removeSessionDraft(draftKey);
      await queryClient.invalidateQueries({ queryKey: ['teacher'] });
      setStatusMsg({ ok: true, text: 'Correction saved and marked Evaluated.' });
      if (goNextUnchecked && nextUnchecked) {
        navigate(`/teacher/exams/${examId}/evaluate/${nextUnchecked.id}`);
      }
    } catch (err) {
      setStatusMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  if (detailQuery.isLoading) return <SectionSpinner label="Loading student script..." />;
  if (detailQuery.error) {
    return (
      <div className="max-w-5xl w-full mx-auto flex flex-col gap-gutter-md">
        <button
          type="button"
          onClick={() => navigate(`/teacher/exams/${examId}/evaluate`)}
          className="inline-flex items-center gap-1.5 self-start px-3 py-1.5 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface font-label text-label-sm cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Scripts</span>
        </button>
        <LoadError error={detailQuery.error} onRetry={() => void detailQuery.refetch()} />
      </div>
    );
  }
  if (!detail) return null;

  return (
    <div className="max-w-6xl w-full mx-auto flex flex-col gap-gutter-md">
      {/* Top Navigation & Student Header */}
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => navigate(`/teacher/exams/${examId}/evaluate`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-sm cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to Scripts</span>
            </button>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <h2 className="font-headline text-headline-sm">{detail.student_name}</h2>
                <StatusBadge
                  label={detail.status}
                  tone={detail.status === 'Evaluated' ? 'success' : 'accent'}
                />
              </div>
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {exam ? `${exam.title} · Class ${exam.class_level} ${exam.subject}` : 'Examination Script'}
                {detail.submitted_at ? ` · Submitted ${new Date(detail.submitted_at).toLocaleString()}` : ''}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!prevScript}
              onClick={() => prevScript && navigate(`/teacher/exams/${examId}/evaluate/${prevScript.id}`)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface font-label text-label-sm cursor-pointer disabled:opacity-40"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={!nextScript}
              onClick={() => nextScript && navigate(`/teacher/exams/${examId}/evaluate/${nextScript.id}`)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface font-label text-label-sm cursor-pointer disabled:opacity-40"
            >
              <span>Next</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Student Appeal Banner */}
      {detail.appeal_status === 'Appealed' && (
        <div
          role="alert"
          className="rounded-md border border-light-warning/40 dark:border-dark-warning/40 bg-light-warning-tint dark:bg-dark-warning-tint p-gutter-md flex flex-col gap-1"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-label-md font-semibold text-light-on-warning-tint dark:text-dark-on-warning-tint">
              Student Requested Re-evaluation / Appeal
            </span>
            <span className="font-mono text-mono-sm text-light-on-warning-tint dark:text-dark-on-warning-tint">
              {detail.appeal_question_ids && detail.appeal_question_ids.length > 0
                ? `${detail.appeal_question_ids.length} question(s) flagged`
                : 'General / Common Appeal'}
            </span>
          </div>
          {detail.appeal_reason && (
            <p className="font-body text-body-sm text-light-on-warning-tint dark:text-dark-on-warning-tint">
              &ldquo;{detail.appeal_reason}&rdquo;
            </p>
          )}
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md items-start">
        {/* Left: Question-by-Question Correction (Split into Sections by Marks) */}
        <div className="lg:col-span-8 flex flex-col gap-gutter-lg">
          {markSections.map((section) => {
            const sectionMax = section.items.reduce((s, item) => s + item.q.marks, 0);
            const sectionAwarded = section.items.reduce((s, item) => {
              const v = Number(questionMarks[item.q.question_id] ?? 0);
              return s + (Number.isNaN(v) ? 0 : Math.max(0, Math.min(item.q.marks, v)));
            }, 0);
            return (
              <section key={section.marks} className="flex flex-col gap-gutter-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-1 border-b border-light-outline dark:border-dark-outline">
                  <div className="flex items-center gap-2">
                    <h3 className="font-headline text-headline-sm">
                      Section {section.letter} · {section.marks}-Mark {section.items.length === 1 ? 'Question' : 'Questions'}
                    </h3>
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      ({section.items.length} {section.items.length === 1 ? 'question' : 'questions'})
                    </span>
                  </div>
                  <span className="font-mono text-mono-sm font-semibold tabular-nums">
                    {sectionAwarded} / {sectionMax} Marks
                  </span>
                </div>

                <div className="flex flex-col gap-gutter-md">
                  {section.items.map(({ q, number }) => {
            const isMcq = q.kind === 'mcq';
            const chosenIdx = isMcq && q.student_answer !== null ? Number(q.student_answer) : -1;
            const chosenLabel =
              isMcq && chosenIdx >= 0 && q.options?.[chosenIdx]
                ? `${OPTION_KEYS[chosenIdx] ?? chosenIdx + 1}. ${q.options[chosenIdx]}`
                : q.student_answer;
            const correctLabel =
              isMcq && q.correct_option !== null && q.options?.[q.correct_option]
                ? `${OPTION_KEYS[q.correct_option] ?? q.correct_option + 1}. ${q.options[q.correct_option]}`
                : null;
            const currentMark = questionMarks[q.question_id] ?? '0';
            const showModel = Boolean(showModelMap[q.question_id]);

            return (
              <div key={q.question_id} className={card}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-col gap-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Question {number}
                      </span>
                      <StatusBadge label={KIND_LABELS[q.kind]} tone={KIND_TONES[q.kind]} />
                      {detail.appeal_status === 'Appealed' &&
                        detail.appeal_question_ids?.includes(q.question_id) && (
                          <StatusBadge label="Appeal Flagged" tone="warning" />
                        )}
                      <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {q.chapter}
                      </span>
                    </div>
                    <p className="font-body text-body-md font-medium">{formatMathText(q.stem)}</p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-mono text-mono-sm shrink-0">
                    Max {q.marks}M
                  </span>
                </div>

                {/* Student Answer Box */}
                <div className="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface p-3 flex flex-col gap-1.5">
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Student Response
                  </span>
                  {chosenLabel ? (
                    <div className="font-body text-body-md whitespace-pre-wrap">{formatMathText(chosenLabel)}</div>
                  ) : (
                    <span className="font-body text-body-sm italic text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      No answer submitted
                    </span>
                  )}
                  {correctLabel && (
                    <span className="font-label text-label-sm text-light-success dark:text-dark-success pt-1">
                      Answer Key: {formatMathText(correctLabel)}
                    </span>
                  )}
                </div>

                {q.explanation && (
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        setShowModelMap((prev) => ({ ...prev, [q.question_id]: !prev[q.question_id] }))
                      }
                      className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                    >
                      <span>{showModel ? 'Hide marking guide' : 'Show marking guide / explanation'}</span>
                      {showModel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    {showModel && (
                      <div className="mt-1.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-2.5 font-body text-body-sm">
                        {formatMathText(q.explanation)}
                      </div>
                    )}
                  </div>
                )}

                {/* Per-Question Marks & Feedback */}
                <div className="flex flex-wrap items-center gap-gutter-sm pt-2 border-t border-light-outline/60 dark:border-dark-outline/60">
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="font-label text-label-sm" htmlFor={`q-mark-${q.question_id}`}>
                      Marks
                    </label>
                    <input
                      id={`q-mark-${q.question_id}`}
                      type="text"
                      inputMode="decimal"
                      value={currentMark}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^0-9.]/g, '');
                        setQuestionMarks((prev) => ({ ...prev, [q.question_id]: raw }));
                      }}
                      className={`${input} w-20 tabular-nums`}
                    />
                    <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                      / {q.marks}
                    </span>
                  </div>

                  {!isMcq && (
                    <div className="flex items-center gap-1">
                      {[
                        { label: '0', val: 0 },
                        { label: `${q.marks / 2}`, val: q.marks / 2 },
                        { label: 'Full', val: q.marks },
                      ].map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() =>
                            setQuestionMarks((prev) => ({ ...prev, [q.question_id]: String(chip.val) }))
                          }
                          className={`px-2 py-1 rounded border font-label text-label-sm cursor-pointer ${
                            Number(currentMark) === chip.val
                              ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-transparent'
                              : 'border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover'
                          }`}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <input
                    type="text"
                    aria-label="Note to student"
                    placeholder="Note to student (optional)"
                    value={questionRemarks[q.question_id] ?? ''}
                    onChange={(e) =>
                      setQuestionRemarks((prev) => ({ ...prev, [q.question_id]: e.target.value }))
                    }
                    className={`${input} flex-1 min-w-[180px]`}
                  />
                </div>
              </div>
            );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        {/* Right: Sticky Summary & Save Panel */}
        <div className="lg:col-span-4 flex flex-col gap-gutter-md lg:sticky lg:top-4">
          <div className={card}>
            <h3 className="font-headline text-headline-sm">Correction Summary</h3>
            <div className="flex flex-col gap-2 py-2 border-y border-light-outline/60 dark:border-dark-outline/60 font-body text-body-md">
              <div className="flex items-center justify-between">
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">MCQ Auto-Score</span>
                <span className="font-mono text-mono-md tabular-nums">{totals.mcq}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Written Score</span>
                <span className="font-mono text-mono-md tabular-nums">{totals.written}</span>
              </div>
              <div className="flex items-center justify-between font-semibold pt-1 border-t border-light-outline/40 dark:border-dark-outline/40">
                <span>Total Score</span>
                <span className="font-mono text-mono-lg tabular-nums">
                  {totals.total} / {detail.max_score}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm">Integrity Status</span>
              <button
                type="button"
                disabled={integrity.clean}
                onClick={() => !integrity.clean && setShowEvents((v) => !v)}
                className={`inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full font-label text-label-sm border ${
                  integrity.clean
                    ? 'border-light-success/30 dark:border-dark-success/30 bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint cursor-default'
                    : 'border-light-error/30 dark:border-dark-error/30 bg-light-error-tint dark:bg-dark-error-tint text-light-error dark:text-dark-error cursor-pointer'
                }`}
              >
                {integrity.clean ? <ShieldCheck className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
                <span>
                  {integrity.clean
                    ? 'Clean · No violations'
                    : `${integrity.tabs} tab · ${integrity.exits} exit · ${integrity.awaySeconds}s away`}
                </span>
              </button>
              {showEvents && events.length > 0 && (
                <div className="rounded border border-light-error/30 dark:border-dark-error/30 bg-light-surface dark:bg-dark-surface p-2 flex flex-col gap-1 font-body text-body-sm">
                  {events.map((ev, i) => (
                    <span key={`${ev.occurred_at}-${i}`}>
                      {ev.kind.replace(/_/g, ' ')}
                      {ev.duration_ms ? ` (${Math.round(ev.duration_ms / 1000)}s)` : ''} ·{' '}
                      {new Date(ev.occurred_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <label className="flex flex-col gap-1 font-label text-label-sm">
              Overall Teacher Remarks
              <textarea
                rows={3}
                value={overallRemarks}
                onChange={(e) => setOverallRemarks(e.target.value)}
                placeholder="Overall feedback for the student..."
                className="w-full p-2.5 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface font-body text-body-sm focus:outline-none focus:ring-2 focus:ring-light-primary/30 dark:focus:ring-dark-primary/30"
              />
            </label>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={saving || !hasChanges}
                onClick={() => void saveCorrection(false)}
                className={`${button} w-full justify-center inline-flex items-center gap-2 disabled:opacity-45`}
              >
                {saving ? <Spinner size="sm" /> : <CheckCircle2 className="w-4 h-4" aria-hidden="true" />}
                <span>Save Correction</span>
              </button>
              {nextUnchecked && (
                <button
                  type="button"
                  disabled={saving || !hasChanges}
                  onClick={() => void saveCorrection(true)}
                  className="w-full px-gutter-md py-2 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md cursor-pointer disabled:opacity-45"
                >
                  Save &amp; Next Unchecked ({nextUnchecked.student_name})
                </button>
              )}
              {!hasChanges && (
                <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant text-center">
                  Make changes to marks or notes to save.
                </span>
              )}
            </div>

            {statusMsg && (
              <span
                role={statusMsg.ok ? 'status' : 'alert'}
                className={`font-body text-body-sm ${
                  statusMsg.ok ? 'text-light-success dark:text-dark-success' : 'text-light-error dark:text-dark-error'
                }`}
              >
                {statusMsg.ok ? '✓' : '⚠'} {statusMsg.text}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
