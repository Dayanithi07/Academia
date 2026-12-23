import React, { useEffect, useState } from 'react';
import { CustomSelect } from '../../components/common/CustomSelect';
import { SkeletonList } from '../../components/common/Loader';
import { papersApi, type Question } from '../../services/papers';
import { formatMathText } from '../../utils/mathText';
import { card, Field } from './ui';

const LETTERS = ['A', 'B', 'C', 'D'];
const SUBJECTS = ['Physics', 'Mathematics', 'Chemistry', 'Science'];

/** Approved questions of the student's school. The API never sends students the answers. */
export const StudentBankPage: React.FC = () => {
  const [classLevel, setClassLevel] = useState(12);
  const [subject, setSubject] = useState('Physics');
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let stale = false;
    setQuestions(null);
    setError('');
    papersApi.bank(classLevel, subject)
      .then((found) => { if (!stale) setQuestions(found); })
      .catch((e: Error) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [classLevel, subject]);

  return (
    <div className="max-w-4xl w-full mx-auto flex flex-col gap-gutter-md">
      <div className={card}>
        <div className="grid grid-cols-2 gap-gutter-sm">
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
              options={SUBJECTS.map((s) => ({ value: s, label: s }))}
            />
          </Field>
        </div>
      </div>

      {error && <p role="alert">⚠ {error}</p>}
      {!error && questions === null && <SkeletonList items={4} variant="question" />}
      {questions?.length === 0 && <p>No approved {subject} questions for class {classLevel} yet.</p>}
      {questions?.map((q, i) => (
        <div key={q.id} className={card}>
          <p className="text-body-md">{i + 1}. {formatMathText(q.stem)}</p>
          {q.options && (
            <ul className="text-body-md">
              {q.options.map((option, k) => <li key={k}>{LETTERS[k]}. {formatMathText(option)}</li>)}
            </ul>
          )}
          <p className="font-label text-label-md">{q.marks}M · {q.chapter} · {q.difficulty}</p>
        </div>
      ))}
    </div>
  );
};
