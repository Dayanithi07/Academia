import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CustomSelect } from '../../components/common/CustomSelect';
import { SectionSpinner, Spinner } from '../../components/common/Loader';
import { StatusBadge } from '../../components/common/StatusBadge';
import { schoolApi, type ApiScript } from '../../services/schoolApi';
import { LoadError } from '../workflow/DataRoutes';
import { button, card, input } from '../workflow/ui';

const formatTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—');

const ScriptRow: React.FC<{ examId: string; script: ApiScript }> = ({ examId, script }) => {
  const queryClient = useQueryClient();
  const [score, setScore] = useState(script.score === null ? '' : String(script.score));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const waiting = script.status === 'In Progress';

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
        {waiting && <span className="font-body text-body-sm">Still in progress: scoring opens after submission.</span>}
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
  const exams = useQuery({ queryKey: ['teacher', 'exam-list'], queryFn: schoolApi.exams });
  const selected = examId ?? exams.data?.[0]?.id;
  const scripts = useQuery({
    queryKey: ['teacher', 'scripts', selected],
    queryFn: () => schoolApi.scripts(selected as string),
    enabled: Boolean(selected),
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

      {scripts.isLoading && <SectionSpinner label="Loading scripts..." minHeightClass="min-h-32" />}
      {scripts.error && <LoadError error={scripts.error} onRetry={() => void scripts.refetch()} />}
      {scripts.data?.length === 0 && (
        <div className={card}>
          <p className="font-body text-body-md">No student has started this examination yet.</p>
        </div>
      )}
      {scripts.data?.map((script) => (
        <ScriptRow key={script.id} examId={selected as string} script={script} />
      ))}
    </div>
  );
};
