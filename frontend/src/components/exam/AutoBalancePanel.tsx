import React, { useEffect, useMemo, useState } from 'react';
import { describeShortfalls, equalWeights, toWeightages, validateWeights, weightsTotal } from '../../lib/autoBalance';
import { papersApi } from '../../services/papers';
import { button, card, Field, input } from '../../pages/workflow/ui';
import { Spinner } from '../common/Loader';

interface Props {
  classLevel: number;
  subject: string;
  /** Chapters present in the approved bank for the chosen class and subject. */
  chapters: string[];
  defaultTotalMarks: string;
  /** Replaces the current selection with the assembled question ids. */
  onApply: (ids: string[]) => void;
}

/** Picks questions for a target mark total split over chapter weightages (server side), then ticks them. */
export const AutoBalancePanel: React.FC<Props> = ({ classLevel, subject, chapters, defaultTotalMarks, onApply }) => {
  const key = chapters.join('|');
  const [weights, setWeights] = useState<Record<string, string>>(() => equalWeights(chapters));
  const [target, setTarget] = useState(defaultTotalMarks || '20');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notes, setNotes] = useState<string[]>([]);
  const [result, setResult] = useState('');

  // New chapter list (class or subject changed): start again from an equal split.
  useEffect(() => { setWeights(equalWeights(chapters)); setNotes([]); setResult(''); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const problem = useMemo(() => validateWeights(weights, Number(target)), [weights, target]);
  const total = weightsTotal(weights);

  const run = async () => {
    if (problem) return;
    setBusy(true);
    setError('');
    setNotes([]);
    setResult('');
    try {
      const res = await papersApi.autoAssemble({
        class_level: classLevel, subject, total_marks: Number(target), weightages: toWeightages(weights),
      });
      onApply(res.questions.map((q) => q.id));
      setResult(`Selected ${res.questions.length} questions, ${res.assembled_marks} of ${res.target_marks} marks.`);
      setNotes(describeShortfalls(res.shortfalls));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={card}>
      <h2 className="font-headline text-headline-sm">Auto-balance</h2>
      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
        Pick questions automatically for a target total, split across chapters by weightage. This replaces your current selection.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
        <Field label="Target marks">
          <input className={input} type="text" inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value.replace(/[^0-9]/g, ''))} />
        </Field>
        {chapters.map((c) => (
          <Field key={c} label={`${c} (%)`}>
            <input
              className={input}
              type="text"
              inputMode="numeric"
              value={weights[c] ?? ''}
              onChange={(e) => setWeights({ ...weights, [c]: e.target.value.replace(/[^0-9]/g, '') })}
            />
          </Field>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-gutter-sm">
        <button type="button" className={`${button} inline-flex items-center gap-gutter-xs`} disabled={busy || chapters.length === 0 || problem !== null} onClick={() => void run()}>
          {busy && <Spinner size="xs" />}<span>Auto-balance</span>
        </button>
        <button
          type="button"
          disabled={busy || chapters.length === 0}
          className="font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:no-underline"
          onClick={() => setWeights(equalWeights(chapters))}
        >
          Reset to equal split
        </button>
        <span role="status" className={`font-mono text-mono-sm ${problem ? 'text-light-error dark:text-dark-error' : ''}`}>
          Total {total}%{problem ? ` · ${problem}` : ''}
        </span>
      </div>
      {error && <p role="alert" className="font-body text-body-sm">⚠ {error}</p>}
      {result && <p role="status" className="font-body text-body-sm">{result}</p>}
      {notes.length > 0 && (
        <div role="alert" className="rounded border border-light-warning/40 dark:border-dark-warning/40 bg-light-warning-tint dark:bg-dark-warning-tint px-3 py-2 font-body text-body-sm text-light-on-warning-tint dark:text-dark-on-warning-tint">
          <strong>Not enough questions to hit every target:</strong>
          <ul className="list-disc pl-5">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      )}
    </div>
  );
};
