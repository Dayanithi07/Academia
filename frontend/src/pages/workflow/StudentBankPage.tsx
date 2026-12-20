import React, { useEffect, useState } from 'react';
import { papersApi, type Question } from '../../services/papers';
import { card, Field, input } from './ui';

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
            <select className={input} value={classLevel} onChange={(e) => setClassLevel(Number(e.target.value))}><option>10</option><option>12</option></select>
          </Field>
          <Field label="Subject">
            <select className={input} value={subject} onChange={(e) => setSubject(e.target.value)}>
              {SUBJECTS.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
        </div>
      </div>

      {error && <p role="alert">⚠ {error}</p>}
      {!error && questions === null && <p>Loading questions...</p>}
      {questions?.length === 0 && <p>No approved {subject} questions for class {classLevel} yet.</p>}
      {questions?.map((q, i) => (
        <div key={q.id} className={card}>
          <p className="text-body-md">{i + 1}. {q.stem}</p>
          {q.options && (
            <ul className="text-body-md">
              {q.options.map((option, k) => <li key={k}>{LETTERS[k]}. {option}</li>)}
            </ul>
          )}
          <p className="font-label text-label-md">{q.marks}M · {q.chapter} · {q.difficulty}</p>
        </div>
      ))}
    </div>
  );
};
