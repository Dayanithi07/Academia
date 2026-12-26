import React, { useEffect, useMemo, useState } from 'react';
import { Eye, Trash2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { CustomSelect } from '../../components/common/CustomSelect';
import { DateTimePicker } from '../../components/common/DateTimePicker';
import { SkeletonList, Spinner } from '../../components/common/Loader';
import { Modal } from '../../components/common/Modal';
import { StatusBadge } from '../../components/common/StatusBadge';
import { apiKey, useApi } from '../../lib/useApi';
import { queryClient } from '../../lib/queryClient';
import { AutoBalancePanel } from '../../components/exam/AutoBalancePanel';
import { ExamStructurePanel } from '../../components/exam/ExamStructurePanel';
import { analyzeStructure, inferQuestionKind, parseLocalInput, toLocalInput, type QuestionKind } from '../../lib/examStructure';
import { getUserProfile } from '../../services/apiClient';
import { papersApi, type Question } from '../../services/papers';
import { formatMathText } from '../../utils/mathText';
import { button, card, Field, input, Page } from './ui';

const KIND_LABELS: Record<QuestionKind, string> = {
  mcq: 'MCQ',
  short: 'Short Answer',
  detailed: 'Detailed',
};

const KIND_TONES: Record<QuestionKind, 'neutral' | 'warning' | 'accent'> = {
  mcq: 'accent',
  short: 'warning',
  detailed: 'neutral',
};

interface ActiveExamItem {
  id: string;
  title: string;
  class_level: 10 | 12;
  subject: string;
  duration_minutes: number;
  total_marks: number;
  question_ids?: string[] | null;
  status: string;
  opens_at?: string | null;
  closes_at?: string | null;
}

const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '');
const startOfNextSlot = () => {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(Math.ceil((d.getMinutes() + 1) / 5) * 5);
  return d;
};

const EXAM_DRAFT_KEY = 'academia_exam_builder_draft_v1';

interface ExamBuilderDraft {
  classLevel?: number;
  section?: string;
  subject?: string;
  title?: string;
  minutes?: number;
  lateEntryMinutes?: number;
  durationManual?: boolean;
  opensAt?: string;
  closesAt?: string;
  policy?: 'warn' | 'auto_submit';
  maxViolations?: number;
  picked?: string[];
  markOverrides?: Record<string, string>;
  plannedTotalMarks?: string;
  plannedMcqMarks?: string;
  plannedShortMarks?: string;
  plannedDetailedMarks?: string;
}

function readExamDraft(): ExamBuilderDraft | null {
  try {
    const raw = localStorage.getItem(EXAM_DRAFT_KEY);
    return raw ? (JSON.parse(raw) as ExamBuilderDraft) : null;
  } catch {
    return null;
  }
}

export const BuildExamPage: React.FC = () => {
  const [params] = useSearchParams(); // set when arriving from an approved paper
  const profile = useMemo(() => getUserProfile(), []);
  const savedDraft = useMemo(() => readExamDraft(), []);
  const initialClass = Number(params.get('class')) || savedDraft?.classLevel || profile.classLevel || 12;
  const initialSubject = params.get('subject') || savedDraft?.subject || profile.subject || 'Physics';

  const [classLevel, setClassLevel] = useState(initialClass);
  const [section, setSection] = useState(savedDraft?.section || profile.section || 'All');
  const [subject, setSubject] = useState(initialSubject);
  const [title, setTitle] = useState(savedDraft?.title || `Class ${initialClass} ${initialSubject} Test`);
  const [minutes, setMinutes] = useState(savedDraft?.minutes ?? 30);
  const [lateEntryMinutes, setLateEntryMinutes] = useState(savedDraft?.lateEntryMinutes ?? 10);
  const [durationManual, setDurationManual] = useState(savedDraft?.durationManual ?? false);
  const [opensAt, setOpensAt] = useState(() => savedDraft?.opensAt || toLocalInput(startOfNextSlot()));
  const [closesAt, setClosesAt] = useState(() => savedDraft?.closesAt || toLocalInput(new Date(startOfNextSlot().getTime() + 2 * 3600_000)));
  const [policy, setPolicy] = useState<'warn' | 'auto_submit'>(savedDraft?.policy ?? 'warn');
  const [maxViolations, setMaxViolations] = useState(savedDraft?.maxViolations ?? 3);
  const examsQuery = useApi<ActiveExamItem[]>('/teacher/exams');
  const usedQuery = useApi<string[]>('/teacher/exams/used-questions');
  const bankQuery = useApi<Question[]>(`/question-bank?class_level=${classLevel}&subject=${encodeURIComponent(subject)}`);
  const bank = useMemo(() => bankQuery.data ?? [], [bankQuery.data]);
  const usedIds = usedQuery.data ?? [];
  const chapterList = useMemo(() => [...new Set(bank.map((q) => q.chapter))].sort(), [bank]);
  const activeExams = examsQuery.data ?? [];
  const loadingExams = examsQuery.isLoading;
  const loadingBank = bankQuery.isLoading;
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>(savedDraft?.picked ?? []);
  const [markOverrides, setMarkOverrides] = useState<Record<string, string>>(savedDraft?.markOverrides ?? {});
  const [plannedTotalMarks, setPlannedTotalMarks] = useState(savedDraft?.plannedTotalMarks ?? '20');
  const [plannedMcqMarks, setPlannedMcqMarks] = useState(savedDraft?.plannedMcqMarks ?? '');
  const [plannedShortMarks, setPlannedShortMarks] = useState(savedDraft?.plannedShortMarks ?? '');
  const [plannedDetailedMarks, setPlannedDetailedMarks] = useState(savedDraft?.plannedDetailedMarks ?? '');
  const [kindFilter, setKindFilter] = useState<'all' | QuestionKind>('all');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const prevFilterRef = React.useRef({ classLevel: initialClass, subject: initialSubject });

  const refreshExamData = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: apiKey('/teacher/exams') }),
      queryClient.invalidateQueries({ queryKey: apiKey('/teacher/exams/used-questions') }),
    ]);

  // Switching class or subject starts a new selection.
  useEffect(() => {
    if (
      prevFilterRef.current.classLevel !== classLevel ||
      prevFilterRef.current.subject !== subject
    ) {
      setPicked([]);
      setMarkOverrides({});
      prevFilterRef.current = { classLevel, subject };
    }
  }, [classLevel, subject]);

  useEffect(() => {
    if (bankQuery.error) setMessage((bankQuery.error as Error).message);
  }, [bankQuery.error]);

  useEffect(() => {
    try {
      const payload: ExamBuilderDraft = {
        classLevel,
        section,
        subject,
        title,
        minutes,
        lateEntryMinutes,
        durationManual,
        opensAt,
        closesAt,
        policy,
        maxViolations,
        picked,
        markOverrides,
        plannedTotalMarks,
        plannedMcqMarks,
        plannedShortMarks,
        plannedDetailedMarks,
      };
      localStorage.setItem(EXAM_DRAFT_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    classLevel,
    section,
    subject,
    title,
    minutes,
    lateEntryMinutes,
    durationManual,
    opensAt,
    closesAt,
    policy,
    maxViolations,
    picked,
    markOverrides,
    plannedTotalMarks,
    plannedMcqMarks,
    plannedShortMarks,
    plannedDetailedMarks,
  ]);

  const pickedQuestions = useMemo(
    () =>
      bank
        .filter((q) => picked.includes(q.id))
        .map((q) => {
          const raw = markOverrides[q.id];
          const parsed = raw !== undefined && raw.trim() !== '' ? Number(raw) : q.marks;
          const safeMarks = !Number.isNaN(parsed) && parsed >= 1 && parsed <= 50 ? parsed : q.marks;
          return { ...q, marks: safeMarks };
        }),
    [bank, picked, markOverrides],
  );
  const marks = pickedQuestions.reduce((sum, q) => sum + q.marks, 0);
  const opensDate = parseLocalInput(opensAt);
  const closesDate = parseLocalInput(closesAt);
  const windowMinutes =
    opensDate && closesDate && closesDate > opensDate
      ? Math.round((closesDate.getTime() - opensDate.getTime()) / 60000)
      : null;
  const structure = useMemo(
    () => analyzeStructure({ picked: pickedQuestions, available: bank, durationMinutes: minutes, opensAt: opensDate, closesAt: closesDate }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pickedQuestions, bank, minutes, opensAt, closesAt],
  );
  const autoMinutes =
    pickedQuestions.length > 0
      ? Math.min(300, Math.max(10, structure.suggestedMinutes))
      : windowMinutes !== null && windowMinutes >= 10 && windowMinutes <= 300
      ? windowMinutes
      : 30;
  useEffect(() => {
    if (!durationManual) {
      setMinutes(autoMinutes);
    }
  }, [durationManual, autoMinutes]);

  const applyWindowMinutes = (nextOpens: string, nextCloses: string) => {
    if (durationManual) return;
    const o = parseLocalInput(nextOpens);
    const c = parseLocalInput(nextCloses);
    if (o && c && c > o) {
      const diff = Math.round((c.getTime() - o.getTime()) / 60000);
      if (diff >= 1) {
        setMinutes(Math.min(300, diff));
      }
    }
  };
  const toggle = (id: string) => setPicked((all) => (all.includes(id) ? all.filter((x) => x !== id) : [...all, id]));

  const toggleGroup = (items: Question[]) => {
    const ids = items.map((q) => q.id);
    const allSelected = ids.length > 0 && ids.every((id) => picked.includes(id));
    if (allSelected) {
      setPicked((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setPicked((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const publish = async () => {
    setBusy(true);
    setMessage('');
    try {
      const questionMarks: Record<string, number> = {};
      for (const pq of pickedQuestions) {
        const orig = bank.find((b) => b.id === pq.id);
        if (orig && pq.marks !== orig.marks) {
          questionMarks[pq.id] = pq.marks;
        }
      }
      // The API expects at least 10 for this field and replaces it with the real total.
      await papersApi.publish({
        title, class_level: classLevel, section, subject, duration_minutes: minutes, late_entry_minutes: lateEntryMinutes, total_marks: Math.max(10, marks), question_ids: picked,
        ...(Object.keys(questionMarks).length > 0 ? { question_marks: questionMarks } : {}),
        opens_at: (opensDate ?? new Date()).toISOString(), closes_at: closesDate?.toISOString(),
        violation_policy: policy, max_violations: maxViolations,
      });
      setMessage(`Published "${title}" to students.`);
      setPicked([]);
      setMarkOverrides({});
      try { localStorage.removeItem(EXAM_DRAFT_KEY); } catch { /* ignore */ }
      await refreshExamData();
    } catch (err) {
      setMessage((err as Error).message);
    }
    setBusy(false);
  };

  const handleDeleteExam = async (exam: ActiveExamItem) => {
    setDeletingId(exam.id);
    setMessage('');
    try {
      await papersApi.deleteExam(exam.id);
      setMessage(`Deleted examination "${exam.title}".`);
      await refreshExamData();
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setDeletingId(null);
    }
  };

  const usedSet = new Set(usedIds);
  const filteredBank = kindFilter === 'all' ? bank : bank.filter((q) => inferQuestionKind(q) === kindFilter);
  const recentlyUsedQuestions = filteredBank.filter((q) => usedSet.has(q.id));
  const freshQuestions = filteredBank.filter((q) => !usedSet.has(q.id));
  const mcqQuestions = freshQuestions.filter((q) => inferQuestionKind(q) === 'mcq');
  const shortQuestions = freshQuestions.filter((q) => inferQuestionKind(q) === 'short');
  const detailedQuestions = freshQuestions.filter((q) => inferQuestionKind(q) === 'detailed');

  const renderQuestionGroup = (heading: string, items: Question[], showUsedTag = false) => {
    if (items.length === 0) return null;
    const allSelected = items.every((q) => picked.includes(q.id));
    return (
      <div className="flex flex-col gap-2 pt-2 border-t border-light-outline dark:border-dark-outline first:border-t-0 first:pt-0">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-label text-label-md font-semibold text-light-on-surface dark:text-dark-on-surface">
            {heading} ({items.length})
          </h3>
          <button
            type="button"
            onClick={() => toggleGroup(items)}
            className="font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
          >
            {allSelected ? 'Clear section' : 'Select all'}
          </button>
        </div>
        <div className="flex flex-col gap-1.5">
          {items.map((q) => {
            const kind = inferQuestionKind(q);
            const isPicked = picked.includes(q.id);
            const overrideVal = markOverrides[q.id];
            const displayMarks = overrideVal !== undefined ? overrideVal : String(q.marks);
            return (
              <div
                key={q.id}
                className="flex items-start gap-gutter-sm py-1.5 px-2 rounded hover:bg-light-surface dark:hover:bg-dark-surface"
              >
                <label className="flex items-start gap-gutter-sm flex-1 min-w-0 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={isPicked}
                    onChange={() => toggle(q.id)}
                  />
                  <span className="flex-1 font-body text-body-md">{formatMathText(q.stem)}</span>
                </label>
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                  {showUsedTag && <StatusBadge label="Recently Used" tone="neutral" />}
                  <StatusBadge label={KIND_LABELS[kind]} tone={KIND_TONES[kind]} />
                  {isPicked ? (
                    <label className="inline-flex items-center gap-1 font-label text-label-sm">
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Marks for ${q.stem.slice(0, 30)}`}
                        value={displayMarks}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9]/g, '');
                          setMarkOverrides((prev) => ({
                            ...prev,
                            [q.id]: raw === '' ? '' : String(Math.min(50, Number(raw))),
                          }));
                        }}
                        onBlur={() => {
                          const n = Number(markOverrides[q.id]);
                          if (markOverrides[q.id] === '' || Number.isNaN(n) || n < 1) {
                            setMarkOverrides((prev) => ({ ...prev, [q.id]: String(q.marks) }));
                          }
                        }}
                        className="w-12 h-7 text-center rounded border border-light-primary/60 dark:border-dark-primary/60 bg-light-surface dark:bg-dark-surface font-mono text-mono-sm"
                      />
                      <span>M · {q.chapter}</span>
                    </label>
                  ) : (
                    <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {q.marks}M · {q.chapter}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <Page title="Build an exam" back="/teacher">
      <div className={card}>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h2 className="font-headline text-headline-sm">Active &amp; Scheduled Examinations ({activeExams.length})</h2>
        </div>
        {loadingExams ? (
          <SkeletonList items={2} variant="row" />
        ) : activeExams.length === 0 ? (
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            No examinations published yet.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {activeExams.map((exam) => (
              <div
                key={exam.id}
                className="flex flex-wrap items-center justify-between gap-gutter-sm px-3 py-2 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface"
              >
                <div className="flex flex-col min-w-0">
                  <span className="font-body text-body-md font-medium truncate">{exam.title}</span>
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Class {exam.class_level} {exam.subject} · {exam.duration_minutes} mins · {exam.total_marks} Marks
                  </span>
                  {exam.closes_at && (
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Opens {fmt(exam.opens_at)} · Closes {fmt(exam.closes_at)}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-gutter-sm shrink-0">
                  <StatusBadge
                    label={exam.status}
                    tone={exam.status === 'Live' ? 'success' : exam.status === 'Scheduled' ? 'accent' : 'neutral'}
                  />
                  <button
                    type="button"
                    disabled={deletingId === exam.id}
                    onClick={() => void handleDeleteExam(exam)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-light-error/40 dark:border-dark-error/40 text-light-error dark:text-dark-error hover:bg-light-error/10 dark:hover:bg-dark-error/10 font-label text-label-sm cursor-pointer disabled:opacity-50"
                    aria-label={`Delete ${exam.title}`}
                  >
                    {deletingId === exam.id ? <Spinner size="sm" /> : <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className={card}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
          <Field label="Title"><input className={input} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Duration (minutes, 10-300)
              </span>
              <div className="flex items-center gap-2">
                {durationManual ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDurationManual(false);
                      setMinutes(autoMinutes);
                    }}
                    className="font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                  >
                    Reset to auto ({autoMinutes}m)
                  </button>
                ) : (
                  <span className="font-label text-label-sm text-light-success dark:text-dark-success">
                    Auto-calculated
                  </span>
                )}
                {windowMinutes !== null && windowMinutes >= 10 && windowMinutes <= 300 && windowMinutes !== minutes && (
                  <button
                    type="button"
                    onClick={() => {
                      setDurationManual(true);
                      setMinutes(windowMinutes);
                    }}
                    className="font-label text-label-sm text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
                  >
                    Match window ({windowMinutes}m)
                  </button>
                )}
              </div>
            </div>
            <input
              className={input}
              type="text"
              inputMode="numeric"
              aria-label="Duration (minutes, 10-300)"
              value={minutes === 0 ? '' : String(minutes)}
              onChange={(e) => {
                setDurationManual(true);
                const raw = e.target.value.replace(/[^0-9]/g, '');
                setMinutes(raw === '' ? 0 : Math.min(300, Number(raw)));
              }}
              onBlur={() => {
                if (!minutes || minutes < 10) setMinutes(10);
              }}
            />
          </div>
          <Field label="Opens at">
            <DateTimePicker
              ariaLabel="Opens at"
              value={opensAt}
              onChange={(next) => {
                setOpensAt(next);
                applyWindowMinutes(next, closesAt);
              }}
              presets={[
                { label: 'Next slot', getDate: startOfNextSlot },
                { label: '+15m', getDate: () => new Date(Date.now() + 15 * 60_000) },
                { label: '+1h', getDate: () => new Date(Date.now() + 60 * 60_000) },
                {
                  label: 'Tomorrow 9 AM',
                  getDate: () => {
                    const d = new Date();
                    d.setDate(d.getDate() + 1);
                    d.setHours(9, 0, 0, 0);
                    return d;
                  },
                },
              ]}
            />
          </Field>
          <Field label="Closes at (scripts are ready then)">
            <DateTimePicker
              ariaLabel="Closes at"
              value={closesAt}
              onChange={(next) => {
                setClosesAt(next);
                applyWindowMinutes(opensAt, next);
              }}
              presets={[
                {
                  label: `+${minutes}m (Duration)`,
                  getDate: () => new Date((opensDate ?? new Date()).getTime() + Math.max(10, minutes) * 60_000),
                },
                {
                  label: '+1h from open',
                  getDate: () => new Date((opensDate ?? new Date()).getTime() + 60 * 60_000),
                },
                {
                  label: '+2h from open',
                  getDate: () => new Date((opensDate ?? new Date()).getTime() + 2 * 60 * 60_000),
                },
                {
                  label: '+3h from open',
                  getDate: () => new Date((opensDate ?? new Date()).getTime() + 3 * 60 * 60_000),
                },
              ]}
            />
            {opensDate && closesDate && closesDate <= opensDate && (
              <span role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">
                Closing time must be after the opening time.
              </span>
            )}
          </Field>
          <Field label="When a student leaves the exam screen">
            <CustomSelect
              ariaLabel="Violation policy"
              value={policy}
              onChange={(v) => setPolicy(v as 'warn' | 'auto_submit')}
              options={[
                { value: 'warn', label: 'Warn and record' },
                { value: 'auto_submit', label: 'Submit automatically after the limit' },
              ]}
            />
          </Field>
          <Field label="Allowed tab switches / fullscreen exits (1-10)">
            <input
              className={input}
              type="text"
              inputMode="numeric"
              value={maxViolations === 0 ? '' : String(maxViolations)}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^0-9]/g, '');
                setMaxViolations(raw === '' ? 0 : Math.min(10, Number(raw)));
              }}
              onBlur={() => {
                if (!maxViolations || maxViolations < 1) setMaxViolations(1);
              }}
            />
          </Field>
          <Field label="Class">
            <CustomSelect
              ariaLabel="Class"
              value={String(classLevel)}
              onChange={(val) => setClassLevel(Number(val))}
              options={[
                { value: '10', label: '10' },
                { value: '12', label: '12' },
              ]}
            />
          </Field>
          <Field label="Subject">
            <CustomSelect
              ariaLabel="Subject"
              value={subject}
              onChange={setSubject}
              options={[
                { value: 'Physics', label: 'Physics' },
                { value: 'Mathematics', label: 'Mathematics' },
                { value: 'Chemistry', label: 'Chemistry' },
                { value: 'Science', label: 'Science' },
              ]}
            />
          </Field>
          <Field label="Eligible Section">
            <CustomSelect
              ariaLabel="Eligible Section"
              value={section}
              onChange={setSection}
              options={[
                { value: 'All', label: 'All Sections' },
                { value: 'A', label: 'Section A' },
                { value: 'B', label: 'Section B' },
                { value: 'C', label: 'Section C' },
              ]}
            />
          </Field>
          <Field label="Late entry cutoff (mins, 0 = no cutoff)">
            <input
              className={input}
              type="text"
              inputMode="numeric"
              value={String(lateEntryMinutes)}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^0-9]/g, '');
                setLateEntryMinutes(raw === '' ? 0 : Math.min(120, Number(raw)));
              }}
            />
          </Field>
        </div>
      </div>

      {/* Planned Structure & Total Marks Blueprint */}
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h2 className="font-headline text-headline-sm">Planned Structure &amp; Total Marks</h2>
          <span className="font-mono text-mono-sm tabular-nums">
            Selected: <strong>{marks}</strong> / Planned: <strong>{plannedTotalMarks || '—'}</strong> Marks
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
          <Field label="Planned Total Marks">
            <input
              className={input}
              type="text"
              inputMode="numeric"
              value={plannedTotalMarks}
              onChange={(e) => setPlannedTotalMarks(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="e.g. 20"
            />
          </Field>
          <Field label="Section A (MCQ Marks)">
            <input
              className={input}
              type="text"
              inputMode="numeric"
              value={plannedMcqMarks}
              onChange={(e) => setPlannedMcqMarks(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="Optional"
            />
          </Field>
          <Field label="Section B (Short Marks)">
            <input
              className={input}
              type="text"
              inputMode="numeric"
              value={plannedShortMarks}
              onChange={(e) => setPlannedShortMarks(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="Optional"
            />
          </Field>
          <Field label="Section C (Detailed Marks)">
            <input
              className={input}
              type="text"
              inputMode="numeric"
              value={plannedDetailedMarks}
              onChange={(e) => setPlannedDetailedMarks(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="Optional"
            />
          </Field>
        </div>
        {(() => {
          const hasAnySection = Boolean(plannedMcqMarks || plannedShortMarks || plannedDetailedMarks);
          const sectionSum = (Number(plannedMcqMarks) || 0) + (Number(plannedShortMarks) || 0) + (Number(plannedDetailedMarks) || 0);
          const plannedTotal = Number(plannedTotalMarks) || 0;
          if (hasAnySection && plannedTotal > 0 && sectionSum !== plannedTotal) {
            return (
              <p role="alert" className="font-body text-body-sm text-light-warning dark:text-dark-warning mt-1">
                Section marks ({sectionSum}) do not match Planned Total Marks ({plannedTotal}).
              </p>
            );
          }
          return null;
        })()}
      </div>

      <AutoBalancePanel
        classLevel={classLevel}
        subject={subject}
        chapters={chapterList}
        defaultTotalMarks={plannedTotalMarks}
        onApply={(ids) => { setPicked(ids); setMarkOverrides({}); }}
      />

      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm mb-2">
          <h2 className="font-headline text-headline-sm">Approved questions ({filteredBank.length})</h2>
          <div className="w-48">
            <CustomSelect
              ariaLabel="Filter question type"
              value={kindFilter}
              onChange={(val) => setKindFilter(val as 'all' | QuestionKind)}
              options={[
                { value: 'all', label: `All Types (${bank.length})` },
                { value: 'mcq', label: `MCQ (${bank.filter((q) => inferQuestionKind(q) === 'mcq').length})` },
                { value: 'short', label: `Short Answer (${bank.filter((q) => inferQuestionKind(q) === 'short').length})` },
                { value: 'detailed', label: `Detailed (${bank.filter((q) => inferQuestionKind(q) === 'detailed').length})` },
              ]}
            />
          </div>
        </div>
        {loadingBank ? (
          <SkeletonList items={4} variant="question" />
        ) : filteredBank.length === 0 ? (
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            No approved questions found for this class and subject.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {renderQuestionGroup('Recently Used', recentlyUsedQuestions, true)}
            {renderQuestionGroup('MCQ (Objective)', mcqQuestions)}
            {renderQuestionGroup('Short Answer (Written)', shortQuestions)}
            {renderQuestionGroup('Detailed / Long Answer (Written)', detailedQuestions)}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            className={`${button} disabled:opacity-45`}
            disabled={busy || !structure.canPublish}
            onClick={publish}
          >
            {busy ? <Spinner size="sm" /> : `Publish exam (${picked.length} Qs · ${marks} marks)`}
          </button>
          {picked.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface hover:bg-light-surface-container-hover font-label text-label-md cursor-pointer"
              >
                <Eye className="w-4 h-4" aria-hidden="true" />
                <span>Preview as Student</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setPicked([]);
                  setMarkOverrides({});
                  setDurationManual(false);
                  try { localStorage.removeItem(EXAM_DRAFT_KEY); } catch { /* ignore */ }
                }}
                className="px-gutter-md py-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface hover:bg-light-surface-container-hover font-label text-label-md cursor-pointer"
              >
                Clear Selection
              </button>
            </>
          )}
          {message && <span role="status" className="font-body text-body-sm">{message}</span>}
        </div>
        {!structure.canPublish && (
          <div
            role="alert"
            className="rounded border border-light-warning/40 dark:border-dark-warning/40 bg-light-warning-tint dark:bg-dark-warning-tint px-3 py-2 font-body text-body-sm text-light-on-warning-tint dark:text-dark-on-warning-tint"
          >
            <strong>Cannot publish yet:</strong>{' '}
            {structure.checks
              .filter((c) => c.level === 'block')
              .map((c) => c.text)
              .join(' · ')}
          </div>
        )}
      </div>

      <ExamStructurePanel structure={structure} durationMinutes={minutes} />

      <Modal
        isOpen={previewOpen}
        title={`Student View Preview · ${title || 'Untitled Exam'}`}
        onClose={() => setPreviewOpen(false)}
        maxWidthClass="max-w-3xl"
      >
        <div className="flex flex-col gap-gutter-sm max-h-[65vh] overflow-y-auto pr-1">
          <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Class {classLevel} {subject} · {minutes} mins · {pickedQuestions.length} Questions · {marks} Marks (answer key hidden from students)
          </p>
          {pickedQuestions.map((q, idx) => (
            <div key={q.id} className="p-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Question {idx + 1} · {KIND_LABELS[inferQuestionKind(q)]}
                </span>
                <span className="font-mono text-mono-sm">{q.marks} {q.marks === 1 ? 'Mark' : 'Marks'}</span>
              </div>
              <p className="font-body text-body-md">{formatMathText(q.stem)}</p>
              {q.options && q.options.length > 0 && (
                <ul className="pl-4 list-disc font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {q.options.map((opt, oi) => (
                    <li key={oi}>{formatMathText(opt)}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </Modal>
    </Page>
  );
};
