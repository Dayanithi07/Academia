import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { CustomSelect } from '../../components/common/CustomSelect';
import { DateTimePicker } from '../../components/common/DateTimePicker';
import { SkeletonList, Spinner } from '../../components/common/Loader';
import { StatusBadge } from '../../components/common/StatusBadge';
import { apiKey } from '../../lib/useApi';
import { queryClient } from '../../lib/queryClient';
import { ExamStructurePanel } from '../../components/exam/ExamStructurePanel';
import { analyzeStructure, inferQuestionKind, parseLocalInput, toLocalInput, type QuestionKind } from '../../lib/examStructure';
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

export const BuildExamPage: React.FC = () => {
  const [params] = useSearchParams(); // set when arriving from an approved paper
  const [classLevel, setClassLevel] = useState(Number(params.get('class')) || 12);
  const [subject, setSubject] = useState(params.get('subject') || 'Physics');
  const [title, setTitle] = useState(`Class ${classLevel} ${subject} Test`);
  const [minutes, setMinutes] = useState(30);
  const [durationManual, setDurationManual] = useState(false);
  const [opensAt, setOpensAt] = useState(() => toLocalInput(startOfNextSlot()));
  const [closesAt, setClosesAt] = useState(() => toLocalInput(new Date(startOfNextSlot().getTime() + 2 * 3600_000)));
  const [policy, setPolicy] = useState<'warn' | 'auto_submit'>('warn');
  const [maxViolations, setMaxViolations] = useState(3);
  const [bank, setBank] = useState<Question[]>([]);
  const [usedIds, setUsedIds] = useState<string[]>([]);
  const [activeExams, setActiveExams] = useState<ActiveExamItem[]>([]);
  const [loadingExams, setLoadingExams] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loadingBank, setLoadingBank] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [kindFilter, setKindFilter] = useState<'all' | QuestionKind>('all');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const loadExamMetadata = useCallback(async () => {
    setLoadingExams(true);
    try {
      const [examsList, usedList] = await Promise.all([
        papersApi.exams(),
        papersApi.usedQuestions(),
      ]);
      setActiveExams(examsList);
      setUsedIds(usedList);
    } catch {
      // Non-blocking: exam list error does not hide question bank
    } finally {
      setLoadingExams(false);
    }
  }, []);

  useEffect(() => {
    void loadExamMetadata();
  }, [loadExamMetadata]);

  useEffect(() => {
    let stale = false;
    setPicked([]);
    setLoadingBank(true);
    papersApi
      .bank(classLevel, subject)
      .then((qs) => { if (!stale) setBank(qs); })
      .catch((e: Error) => { if (!stale) setMessage(e.message); })
      .finally(() => { if (!stale) setLoadingBank(false); });
    return () => { stale = true; };
  }, [classLevel, subject]);

  const pickedQuestions = useMemo(() => bank.filter((q) => picked.includes(q.id)), [bank, picked]);
  const marks = pickedQuestions.reduce((sum, q) => sum + q.marks, 0);
  const opensDate = parseLocalInput(opensAt);
  const closesDate = parseLocalInput(closesAt);
  const structure = useMemo(
    () => analyzeStructure({ picked: pickedQuestions, available: bank, durationMinutes: minutes, opensAt: opensDate, closesAt: closesDate }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pickedQuestions, bank, minutes, opensAt, closesAt],
  );
  const autoMinutes = pickedQuestions.length > 0 ? Math.min(300, Math.max(10, structure.suggestedMinutes)) : 30;
  useEffect(() => {
    if (!durationManual) {
      setMinutes(autoMinutes);
    }
  }, [durationManual, autoMinutes]);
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
      // The API expects at least 10 for this field and replaces it with the real total.
      await papersApi.publish({
        title, class_level: classLevel, subject, duration_minutes: minutes, total_marks: Math.max(10, marks), question_ids: picked,
        opens_at: (opensDate ?? new Date()).toISOString(), closes_at: closesDate?.toISOString(),
        violation_policy: policy, max_violations: maxViolations,
      });
      setMessage(`Published "${title}" to students.`);
      setPicked([]);
      await loadExamMetadata();
      await queryClient.invalidateQueries({ queryKey: apiKey('/teacher/exams') });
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
      await loadExamMetadata();
      await queryClient.invalidateQueries({ queryKey: apiKey('/teacher/exams') });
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
            return (
              <label
                key={q.id}
                className="flex items-start gap-gutter-sm py-1.5 px-2 rounded hover:bg-light-surface dark:hover:bg-dark-surface cursor-pointer"
              >
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={picked.includes(q.id)}
                  onChange={() => toggle(q.id)}
                />
                <span className="flex-1 font-body text-body-md">{formatMathText(q.stem)}</span>
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                  {showUsedTag && <StatusBadge label="Recently Used" tone="neutral" />}
                  <StatusBadge label={KIND_LABELS[kind]} tone={KIND_TONES[kind]} />
                  <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {q.marks}M · {q.chapter}
                  </span>
                </div>
              </label>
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
              onChange={setOpensAt}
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
              onChange={setClosesAt}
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
        </div>
      </div>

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

      <div className="flex flex-wrap items-center gap-gutter-sm">
        <button type="button" className={button} disabled={busy || !structure.canPublish} onClick={publish}>
          {busy ? <Spinner size="sm" /> : `Publish exam (${picked.length} Qs · ${marks} marks)`}
        </button>
        {message && <span role="status" className="font-body text-body-sm">{message}</span>}
      </div>

      <ExamStructurePanel structure={structure} durationMinutes={minutes} />
    </Page>
  );
};
