import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, History, RotateCcw, X } from 'lucide-react';
import { CustomSelect } from '../../components/common/CustomSelect';
import { SkeletonList, Spinner } from '../../components/common/Loader';
import { Modal } from '../../components/common/Modal';
import { papersApi, type Paper, type Question, type QuestionVersion } from '../../services/papers';
import { formatMathText, hasMathMarkup } from '../../utils/mathText';
import { diffWords } from '../../utils/textDiff';
import { button, card, Field, input, Page, plain } from './ui';

const LETTERS = ['A', 'B', 'C', 'D'];
type QuestionFormat = 'mcq' | 'short' | 'detailed';

function inferFormat(q: Question): QuestionFormat {
  if (q.options) return 'mcq';
  return q.marks >= 4 ? 'detailed' : 'short';
}

/** Teacher mode: correct the extraction and submit. HOD mode: approve or return it. */
export const PaperReviewPage: React.FC<{ mode: 'teacher' | 'hod' }> = ({ mode }) => {
  const { paperId = '' } = useParams();
  const navigate = useNavigate();
  const [paper, setPaper] = useState<Paper | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [feedback, setFeedback] = useState('');
  const [visibility, setVisibility] = useState<'Private' | 'Public'>('Private');
  const [toast, setToast] = useState<{ kind: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [dirtyCount, setDirtyCount] = useState(0);
  const [historyQuestionId, setHistoryQuestionId] = useState<string | null>(null);
  const [versions, setVersions] = useState<QuestionVersion[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [restoreBackup, setRestoreBackup] = useState<Record<string, Question>>({});
  const [editRejectFeedback, setEditRejectFeedback] = useState<Record<string, string>>({});
  const dirtyIdsRef = useRef<Set<string>>(new Set());
  const baselineMapRef = useRef<Record<string, Question>>({});
  const questionsRef = useRef<Question[]>([]);
  const home = mode === 'teacher' ? '/teacher/upload' : '/hod/submissions';

  questionsRef.current = questions;

  const showToast = useCallback((kind: 'error' | 'success' | 'info', text: string) => {
    setToast({ kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const ms = toast.kind === 'error' ? 5000 : 3500;
    const id = setTimeout(() => setToast(null), ms);
    return () => clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    Promise.all([papersApi.list(), papersApi.questions(paperId)])
      .then(([papers, qs]) => {
        setPaper(papers.find((p) => p.id === paperId) ?? null);
        const baseline: Record<string, Question> = {};
        const hydrated = qs.map((q) => {
          baseline[q.id] = q;
          if (q.pending_edit && (q.edit_status === 'Pending' || q.edit_status === 'Rejected')) {
            return {
              ...q,
              stem: q.pending_edit.stem,
              chapter: q.pending_edit.chapter,
              topic: q.pending_edit.topic,
              marks: q.pending_edit.marks,
              difficulty: q.pending_edit.difficulty,
              options: q.pending_edit.options,
              correct_option: q.pending_edit.correct_option,
            };
          }
          return q;
        });
        baselineMapRef.current = baseline;
        setQuestions(hydrated);
      })
      .catch((e: Error) => showToast('error', e.message));
  }, [paperId, showToast]);

  if (!paper) {
    return (
      <Page title="Loading paper..." back={home}>
        {toast?.kind === 'error' ? (
          <p role="alert" className="text-light-error dark:text-dark-error">⚠ {toast.text}</p>
        ) : (
          <SkeletonList items={4} variant="question" />
        )}
    </Page>
    );
  }

  const isApprovedPaper = paper.status === 'Approved';
  const isSubmittedPaper = paper.status === 'Submitted';
  const editable = mode === 'teacher';
  const canAddOrRemove = mode === 'teacher' && (paper.status === 'Draft' || paper.status === 'Rejected' || isSubmittedPaper);

  const openHistory = async (questionId: string) => {
    setHistoryQuestionId(questionId);
    setLoadingVersions(true);
    try {
      const list = await papersApi.versions(questionId);
      setVersions(list);
    } catch (err) {
      showToast('error', (err as Error).message);
      setVersions([]);
    } finally {
      setLoadingVersions(false);
    }
  };

  const change = (id: string, patch: Partial<Question>) => {
    setQuestions((all) => all.map((q) => (q.id === id ? { ...q, ...patch } : q)));
    if (!editable) return;
    dirtyIdsRef.current.add(id);
    setDirtyCount(dirtyIdsRef.current.size);
  };

  const restoreVersion = (v: QuestionVersion) => {
    const current = questionsRef.current.find((q) => q.id === v.question_id);
    if (!current || !editable) return;
    setRestoreBackup((prev) => (prev[current.id] ? prev : { ...prev, [current.id]: { ...current, options: current.options ? [...current.options] : null } }));
    change(current.id, {
      stem: v.stem,
      chapter: v.chapter,
      topic: v.topic,
      marks: v.marks,
      difficulty: v.difficulty as Question['difficulty'],
      options: v.options ? [...v.options] : null,
      correct_option: v.correct_option,
    });
    setHistoryQuestionId(null);
    showToast('info', `Loaded v${v.version} into editor. Click "Undo" to revert or "Save changes" to apply.`);
  };

  const undoRestore = (questionId: string) => {
    const backup = restoreBackup[questionId];
    if (!backup) return;
    setQuestions((all) => all.map((q) => (q.id === questionId ? backup : q)));
    setRestoreBackup((prev) => {
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
    showToast('info', 'Restored previous question content.');
  };

  const changeFormat = (q: Question, format: QuestionFormat) => {
    if (format === 'mcq') {
      change(q.id, {
        options: q.options ?? ['', '', '', ''],
        correct_option: q.correct_option ?? null,
        marks: q.marks > 2 ? 1 : q.marks,
      });
    } else if (format === 'short') {
      change(q.id, {
        options: null,
        correct_option: null,
        marks: q.options || q.marks >= 4 ? 2 : q.marks,
      });
    } else {
      change(q.id, {
        options: null,
        correct_option: null,
        marks: q.marks < 4 ? 5 : q.marks,
      });
    }
  };

  const run = async (action: () => Promise<unknown>, actionName?: string) => {
    setBusy(true);
    setBusyAction(actionName ?? null);
    try {
      await action();
    } catch (err) {
      showToast('error', (err as Error).message);
    }
    setBusy(false);
    setBusyAction(null);
  };

  const flushDirty = async () => {
    const pendingIds = Array.from(dirtyIdsRef.current);
    if (pendingIds.length === 0) return;
    const toSave = questionsRef.current.filter((q) => pendingIds.includes(q.id));
    const updatedList = await Promise.all(
      toSave.map(async (q) => {
        const saved = await papersApi.save(q);
        dirtyIdsRef.current.delete(q.id);
        return saved;
      })
    );
    const updatedById = Object.fromEntries(updatedList.map((u) => [u.id, u]));
    setQuestions((all) =>
      all.map((q) => {
        const saved = updatedById[q.id];
        if (!saved) return q;
        baselineMapRef.current[q.id] = saved;
        if (saved.pending_edit && saved.edit_status === 'Pending') {
          return {
            ...saved,
            stem: saved.pending_edit.stem,
            chapter: saved.pending_edit.chapter,
            topic: saved.pending_edit.topic,
            marks: saved.pending_edit.marks,
            difficulty: saved.pending_edit.difficulty,
            options: saved.pending_edit.options,
            correct_option: saved.pending_edit.correct_option,
          };
        }
        return saved;
      })
    );
    setDirtyCount(dirtyIdsRef.current.size);
  };

  const addQuestion = (format: QuestionFormat) =>
    run(async () => {
      const isMcq = format === 'mcq';
      const defaultMarks = isMcq ? 1 : format === 'short' ? 2 : 5;
      const defaultStem = isMcq
        ? 'New MCQ question (edit me)'
        : format === 'short'
          ? 'New short-answer question (edit me)'
          : 'New detailed / long-answer question (edit me)';
      const added = await papersApi.add(paper.id, {
        stem: defaultStem,
        board: paper.board,
        class_level: paper.class_level,
        subject: paper.subject,
        chapter: paper.chapter,
        topic: paper.chapter,
        marks: defaultMarks,
        difficulty: 'Medium',
        options: isMcq ? ['', '', '', ''] : null,
        correct_option: null,
      });
      setQuestions((all) => [...all, added]);
      showToast('success', `${isMcq ? 'MCQ' : format === 'short' ? 'Short-answer' : 'Detailed'} question added.`);
    }, `add-${format}`);

  const removeQuestion = (id: string) =>
    run(async () => {
      dirtyIdsRef.current.delete(id);
      setDirtyCount(dirtyIdsRef.current.size);
      await papersApi.remove(id);
      setQuestions((all) => all.filter((q) => q.id !== id));
      showToast('info', 'Question removed.');
    });

  return (
    <Page title={paper.title} back={home}>
      {toast && (
        <div
          role={toast.kind === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`fixed top-20 right-6 z-50 max-w-md w-[calc(100vw-3rem)] rounded-lg border px-4 py-3 shadow-lg flex items-start gap-3 ${
            toast.kind === 'error'
              ? 'bg-red-50 dark:bg-red-950/90 border-red-300 dark:border-red-700 text-red-900 dark:text-red-100'
              : toast.kind === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/90 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100'
                : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface'
          }`}
        >
          {toast.kind === 'error' ? (
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-600 dark:text-red-400" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          )}
          <span className="text-sm font-medium flex-1">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="p-0.5 rounded hover:opacity-70 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-body-md">
          Class {paper.class_level} {paper.subject} · {questions.length} questions · <strong>{paper.status}</strong>
        </p>
        {editable && (
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {dirtyCount > 0 ? `${dirtyCount} unsaved change(s)` : 'All changes saved'}
          </span>
        )}
      </div>
      {paper.status === 'Rejected' && paper.hod_feedback && <p className={card}>HOD feedback: {paper.hod_feedback}</p>}
      {mode === 'teacher' && isApprovedPaper && (
        <div className={`${card} border-light-accent/40 dark:border-dark-accent/40`}>
          <p className="text-body-sm">
            <strong>Approved Paper (Editable):</strong> Edit any question below and click <strong>Save &amp; Request HOD Approval</strong>. Only your edited fields will be highlighted and sent to HOD; the live Question Bank stays unchanged until HOD approves.
          </p>
        </div>
      )}

      {questions.map((q, i) => {
        const format = inferFormat(q);
        const baseline = baselineMapRef.current[q.id] ?? q;
        const pendingChanged = new Set<string>(q.pending_edit?.changed_fields ?? []);
        if (isApprovedPaper && dirtyIdsRef.current.has(q.id)) {
          if (q.stem !== baseline.stem) pendingChanged.add('stem');
          if (q.marks !== baseline.marks) pendingChanged.add('marks');
          if (q.chapter !== baseline.chapter) pendingChanged.add('chapter');
          if (q.difficulty !== baseline.difficulty) pendingChanged.add('difficulty');
          if (JSON.stringify(q.options) !== JSON.stringify(baseline.options)) pendingChanged.add('options');
          if (q.correct_option !== baseline.correct_option) pendingChanged.add('correct_option');
        }
        const hi = (field: string) =>
          pendingChanged.has(field)
            ? 'ring-2 ring-amber-400/80 bg-amber-50/40 dark:bg-amber-950/20 rounded p-1.5 -m-1.5'
            : '';
        return (
        <div key={q.id} className={`${card} ${q.edit_status === 'Pending' ? 'border-amber-400 dark:border-amber-600' : ''}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-light-outline/60 dark:border-dark-outline/60">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-mono-sm px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline">
                v{q.version ?? 1}
              </span>
              {q.edit_status === 'Pending' && (
                <span className="text-xs font-medium px-2 py-0.5 rounded bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                  Edited · Pending HOD Approval ({Array.from(pendingChanged).join(', ') || 'modified'})
                </span>
              )}
              {q.edit_status === 'Rejected' && (
                <span className="text-xs font-medium px-2 py-0.5 rounded bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-200">
                  Edit Returned{q.edit_feedback ? `: ${q.edit_feedback}` : ''}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              {editable && restoreBackup[q.id] && (
                <button
                  type="button"
                  onClick={() => undoRestore(q.id)}
                  className="inline-flex items-center gap-1 text-xs font-label text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Undo Restore</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void openHistory(q.id)}
                className="inline-flex items-center gap-1 text-xs font-label text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer"
              >
                <History className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Version History</span>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-gutter-sm items-start">
            <div className={`sm:col-span-8 ${hi('stem')}`}>
              <Field label={`Question ${i + 1}`}>
                <textarea className={input} rows={format === 'detailed' ? 4 : 2} value={q.stem} disabled={!editable} onChange={(e) => change(q.id, { stem: e.target.value })} />
              </Field>
              {hasMathMarkup(q.stem) && (
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                  Preview: <span className="text-light-on-surface dark:text-dark-on-surface">{formatMathText(q.stem)}</span>
                </p>
              )}
              {pendingChanged.has('stem') && (
                <div className="mt-1.5 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface p-2 text-xs leading-relaxed">
                  <span className="font-mono text-[11px] uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant block mb-1">
                    Diff vs Approved (v{q.version ?? 1})
                  </span>
                  {diffWords(formatMathText(baseline.stem), formatMathText(q.stem)).map((seg, idx) =>
                    seg.kind === 'removed' ? (
                      <del key={idx} className="bg-red-100 text-red-900 dark:bg-red-950/70 dark:text-red-200 px-0.5 rounded line-through">
                        {seg.text}
                      </del>
                    ) : seg.kind === 'added' ? (
                      <ins key={idx} className="bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200 px-0.5 rounded no-underline font-medium">
                        {seg.text}
                      </ins>
                    ) : (
                      <span key={idx}>{seg.text}</span>
                    )
                  )}
                </div>
              )}
            </div>
            <div className="sm:col-span-4">
              <Field label="Question Type">
                <CustomSelect
                  ariaLabel={`Question ${i + 1} type`}
                  value={format}
                  disabled={!editable}
                  onChange={(val) => changeFormat(q, val as QuestionFormat)}
                  options={[
                    { value: 'mcq', label: 'MCQ (Objective)' },
                    { value: 'short', label: 'Short Answer (Written)' },
                    { value: 'detailed', label: 'Detailed / Long Answer' },
                  ]}
                />
              </Field>
            </div>
          </div>
          <div className={`flex flex-col gap-gutter-xs ${hi('options') || hi('correct_option')}`}>
          {q.options?.map((option, k) => (
            <div key={k} className="flex flex-col gap-0.5">
              <div className="flex items-center gap-gutter-sm">
                <input type="radio" name={`answer-${q.id}`} aria-label={`Question ${i + 1} correct answer ${LETTERS[k]}`} checked={q.correct_option === k} disabled={!editable} onChange={() => change(q.id, { correct_option: k })} />
                <span className="font-mono text-mono-sm">{LETTERS[k]}</span>
                <input className={input} value={option} disabled={!editable} onChange={(e) => change(q.id, { options: q.options!.map((o, n) => (n === k ? e.target.value : o)) })} />
              </div>
              {hasMathMarkup(option) && (
                <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant pl-7">
                  Preview: <span className="text-light-on-surface dark:text-dark-on-surface">{formatMathText(option)}</span>
                </span>
              )}
            </div>
          ))}
          {(pendingChanged.has('options') || pendingChanged.has('correct_option')) && baseline.options && (
            <div className="rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface p-2 text-xs flex flex-col gap-1">
              <span className="font-mono text-[11px] uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Options Diff vs Approved (v{q.version ?? 1})
              </span>
              {(q.options ?? []).map((opt, idx) => {
                const oldOpt = baseline.options?.[idx] ?? '';
                const optChanged = oldOpt !== opt;
                const ansChanged = baseline.correct_option !== q.correct_option && (baseline.correct_option === idx || q.correct_option === idx);
                if (!optChanged && !ansChanged) return null;
                return (
                  <div key={idx} className="flex flex-wrap items-center gap-1">
                    <span className="font-mono font-semibold">{LETTERS[idx]})</span>
                    {optChanged ? (
                      diffWords(formatMathText(oldOpt), formatMathText(opt)).map((seg, sIdx) =>
                        seg.kind === 'removed' ? (
                          <del key={sIdx} className="bg-red-100 text-red-900 dark:bg-red-950/70 dark:text-red-200 px-0.5 rounded line-through">
                            {seg.text}
                          </del>
                        ) : seg.kind === 'added' ? (
                          <ins key={sIdx} className="bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200 px-0.5 rounded no-underline font-medium">
                            {seg.text}
                          </ins>
                        ) : (
                          <span key={sIdx}>{seg.text}</span>
                        )
                      )
                    ) : (
                      <span>{formatMathText(opt)}</span>
                    )}
                    {ansChanged && (
                      <span className="ml-1 font-mono">
                        {baseline.correct_option === idx && (
                          <del className="bg-red-100 text-red-900 dark:bg-red-950/70 dark:text-red-200 px-1 rounded mr-1">
                            −Correct
                          </del>
                        )}
                        {q.correct_option === idx && (
                          <ins className="bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200 px-1 rounded no-underline font-medium">
                            +Correct
                          </ins>
                        )}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          </div>
          {q.options && q.correct_option === null && <p className="text-body-sm text-amber-700 dark:text-amber-300">⚠ Select the correct answer.</p>}
          {!q.options && (
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {format === 'detailed' ? 'Detailed written answer: graded manually by teacher.' : 'Short written answer: graded manually by teacher.'}
            </p>
          )}
          {canAddOrRemove && (
            <button type="button" className={`${plain} self-end`} disabled={busy} aria-label={`Remove question ${i + 1}`} onClick={() => removeQuestion(q.id)}>Remove</button>
          )}
          <div className="grid grid-cols-3 gap-gutter-sm">
            <div className={hi('marks')}>
              <Field label="Marks"><input className={input} type="number" min={1} max={20} value={q.marks} disabled={!editable} onChange={(e) => change(q.id, { marks: Number(e.target.value) })} /></Field>
              {pendingChanged.has('marks') && (
                <p className="text-xs mt-0.5 font-mono">
                  <del className="bg-red-100 text-red-900 dark:bg-red-950/70 dark:text-red-200 px-1 rounded mr-1">-{baseline.marks}</del>
                  <ins className="bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200 px-1 rounded no-underline">+{q.marks}</ins>
                </p>
              )}
            </div>
            <div className={hi('chapter')}>
              <Field label="Chapter"><input className={input} value={q.chapter} disabled={!editable} onChange={(e) => change(q.id, { chapter: e.target.value })} /></Field>
              {pendingChanged.has('chapter') && (
                <p className="text-xs mt-0.5 font-mono">
                  <del className="bg-red-100 text-red-900 dark:bg-red-950/70 dark:text-red-200 px-1 rounded mr-1">-{baseline.chapter}</del>
                  <ins className="bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200 px-1 rounded no-underline">+{q.chapter}</ins>
                </p>
              )}
            </div>
            <div className={hi('difficulty')}>
              <Field label="Difficulty">
                <CustomSelect
                  ariaLabel={`Question ${i + 1} difficulty`}
                  value={q.difficulty}
                  disabled={!editable}
                  onChange={(val) => change(q.id, { difficulty: val as Question['difficulty'] })}
                  options={[
                    { value: 'Easy', label: 'Easy' },
                    { value: 'Medium', label: 'Medium' },
                    { value: 'Hard', label: 'Hard' },
                  ]}
                />
              </Field>
              {pendingChanged.has('difficulty') && (
                <p className="text-xs mt-0.5 font-mono">
                  <del className="bg-red-100 text-red-900 dark:bg-red-950/70 dark:text-red-200 px-1 rounded mr-1">-{baseline.difficulty}</del>
                  <ins className="bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200 px-1 rounded no-underline">+{q.difficulty}</ins>
                </p>
              )}
            </div>
          </div>
          {mode === 'hod' && q.edit_status === 'Pending' && (
            <div className="mt-2 pt-2 border-t border-amber-300 dark:border-amber-700 flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className={`${input} flex-1 min-w-[200px]`}
                  placeholder="Feedback if rejecting this edit (min 3 chars)"
                  value={editRejectFeedback[q.id] ?? ''}
                  onChange={(e) => setEditRejectFeedback((prev) => ({ ...prev, [q.id]: e.target.value }))}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(async () => {
                    const updated = await papersApi.approveEdit(q.id);
                    baselineMapRef.current[q.id] = updated;
                    setQuestions((all) => all.map((x) => (x.id === q.id ? updated : x)));
                    showToast('success', `Question ${i + 1} edit approved (now v${updated.version}).`);
                  }, `approve-edit-${q.id}`)}
                  className={`${button} inline-flex items-center gap-1`}
                >
                  {busyAction === `approve-edit-${q.id}` && <Spinner size="xs" />}
                  <span>Approve Edit</span>
                </button>
                <button
                  type="button"
                  disabled={busy || (editRejectFeedback[q.id] ?? '').trim().length < 3}
                  onClick={() => run(async () => {
                    const updated = await papersApi.rejectEdit(q.id, editRejectFeedback[q.id]);
                    baselineMapRef.current[q.id] = updated;
                    setQuestions((all) => all.map((x) => (x.id === q.id ? { ...updated, ...(updated.pending_edit ?? {}) } : x)));
                    showToast('info', `Question ${i + 1} edit returned to teacher.`);
                  }, `reject-edit-${q.id}`)}
                  className={`${plain} inline-flex items-center gap-1`}
                >
                  {busyAction === `reject-edit-${q.id}` && <Spinner size="xs" />}
                  <span>Reject Edit</span>
                </button>
              </div>
            </div>
          )}
        </div>
        );
      })}

      {mode === 'teacher' && paper.status === 'Approved' && (
        <div className={card}>
          <p>These questions are in the question bank. Students see them once you publish an exam.</p>
          <button type="button" className={`${button} self-start`} onClick={() => navigate(`/teacher/exams/new?class=${paper.class_level}&subject=${encodeURIComponent(paper.subject)}`)}>
            Create exam from these questions
          </button>
        </div>
      )}

      {editable && (
        <div className="sticky bottom-0 z-10 -mx-gutter-md px-gutter-md lg:-mx-gutter-lg lg:px-gutter-lg py-gutter-sm bg-light-surface/95 dark:bg-dark-surface/95 backdrop-blur border-t border-light-outline dark:border-dark-outline flex flex-wrap gap-gutter-sm">
          {canAddOrRemove && (
            <>
              <button type="button" className={`${plain} inline-flex items-center gap-gutter-xs`} disabled={busy} onClick={() => addQuestion('mcq')}>
                {busyAction === 'add-mcq' && <Spinner size="xs" />}
                <span>+ Add MCQ</span>
              </button>
              <button type="button" className={`${plain} inline-flex items-center gap-gutter-xs`} disabled={busy} onClick={() => addQuestion('short')}>
                {busyAction === 'add-short' && <Spinner size="xs" />}
                <span>+ Add Short Answer</span>
              </button>
              <button type="button" className={`${plain} inline-flex items-center gap-gutter-xs`} disabled={busy} onClick={() => addQuestion('detailed')}>
                {busyAction === 'add-detailed' && <Spinner size="xs" />}
                <span>+ Add Detailed Question</span>
              </button>
            </>
          )}
          <button type="button" className={`${isApprovedPaper ? button : plain} inline-flex items-center gap-gutter-xs`} disabled={busy} onClick={() => run(async () => { await flushDirty(); showToast('success', isApprovedPaper ? 'Edited content saved and sent for HOD approval.' : 'All changes saved.'); }, 'save')}>
            {busyAction === 'save' && <Spinner size="xs" />}
            <span>{isApprovedPaper ? 'Save & Request HOD Approval' : 'Save changes'}</span>
          </button>
          {isSubmittedPaper && (
            <button type="button" className={`${button} inline-flex items-center gap-gutter-xs`} disabled={busy} onClick={() => run(async () => { await flushDirty(); showToast('success', 'Submitted paper updated for HOD review.'); navigate(home); }, 'update-submitted')}>
              {busyAction === 'update-submitted' && <Spinner size="xs" />}
              <span>Update Submission for HOD</span>
            </button>
          )}
          {(paper.status === 'Draft' || paper.status === 'Rejected') && (
            <button type="button" className={`${button} inline-flex items-center gap-gutter-xs`} disabled={busy} onClick={() => run(async () => { await flushDirty(); await papersApi.submit(paper.id); navigate(home); }, 'submit')}>
              {busyAction === 'submit' && <Spinner size="xs" />}
              <span>Submit to HOD</span>
            </button>
          )}
        </div>
      )}

      {mode === 'hod' && paper.status === 'Submitted' && (
        <div className={card}>
          <Field label="Resource Visibility (upon approval)">
            <CustomSelect
              ariaLabel="Resource visibility"
              value={visibility}
              disabled={busy}
              onChange={(val) => setVisibility(val as 'Private' | 'Public')}
              options={[
                { value: 'Private', label: 'Private (School Only)' },
                { value: 'Public', label: 'Public (Send to Admin for Cross-School Sharing)' },
              ]}
            />
          </Field>
          <Field label="Feedback (needed to return the paper)">
            <textarea className={input} rows={2} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
          </Field>
          <div className="flex gap-gutter-sm">
            <button type="button" className={`${button} inline-flex items-center gap-gutter-xs`} disabled={busy} onClick={() => run(async () => { await papersApi.approve(paper.id, visibility); navigate(home); }, 'approve')}>
              {busyAction === 'approve' && <Spinner size="xs" />}
              <span>Approve into question bank</span>
            </button>
            <button type="button" className={`${plain} inline-flex items-center gap-gutter-xs`} disabled={busy || feedback.trim().length < 3} onClick={() => run(async () => { await papersApi.reject(paper.id, feedback); navigate(home); }, 'reject')}>
              {busyAction === 'reject' && <Spinner size="xs" />}
              <span>Return to teacher</span>
            </button>
          </div>
        </div>
      )}
      <Modal
        isOpen={historyQuestionId !== null}
        title="Question Version History"
        onClose={() => setHistoryQuestionId(null)}
      >
        {loadingVersions ? (
          <SkeletonList items={3} variant="row" />
        ) : versions.length === 0 ? (
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            No prior approved versions recorded yet (currently v1).
          </p>
        ) : (
          <div className="flex flex-col gap-3 max-h-[60vh] overflow-y-auto">
            {versions.map((v) => (
              <div
                key={v.id}
                onClick={() => { if (editable) restoreVersion(v); }}
                role={editable ? 'button' : undefined}
                tabIndex={editable ? 0 : undefined}
                onKeyDown={(e) => {
                  if (editable && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    restoreVersion(v);
                  }
                }}
                className={`${card} ${editable ? 'cursor-pointer hover:border-light-accent dark:hover:border-dark-accent transition-colors' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-mono-sm font-semibold">v{v.version}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {new Date(v.created_at).toLocaleString()}
                    </span>
                    {editable && (
                      <span className="text-xs font-label text-light-accent dark:text-dark-accent">
                        Use this version
                      </span>
                    )}
                  </div>
                </div>
                {v.change_summary && <p className="text-xs font-medium text-amber-700 dark:text-amber-300">{v.change_summary}</p>}
                <p className="text-body-sm">{formatMathText(v.stem)}</p>
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {v.marks} marks · {v.chapter} · {v.difficulty}
                </p>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </Page>
  );
};
