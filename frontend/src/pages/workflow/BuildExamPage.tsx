import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { papersApi, type Question } from '../../services/papers';
import { button, card, Field, input, Page } from './ui';

export const BuildExamPage: React.FC = () => {
  const [params] = useSearchParams(); // set when arriving from an approved paper
  const [classLevel, setClassLevel] = useState(Number(params.get('class')) || 12);
  const [subject, setSubject] = useState(params.get('subject') || 'Physics');
  const [title, setTitle] = useState(`Class ${classLevel} ${subject} Test`);
  const [minutes, setMinutes] = useState(30);
  const [bank, setBank] = useState<Question[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPicked([]);
    papersApi.bank(classLevel, subject).then(setBank).catch((e: Error) => setMessage(e.message));
  }, [classLevel, subject]);

  const marks = bank.filter((q) => picked.includes(q.id)).reduce((sum, q) => sum + q.marks, 0);
  const toggle = (id: string) => setPicked((all) => (all.includes(id) ? all.filter((x) => x !== id) : [...all, id]));

  const publish = async () => {
    setBusy(true);
    setMessage('');
    try {
      // The API expects at least 10 for this field and replaces it with the real total.
      await papersApi.publish({ title, class_level: classLevel, subject, duration_minutes: minutes, total_marks: Math.max(10, marks), question_ids: picked });
      setMessage(`Published "${title}" to students.`);
      setPicked([]);
    } catch (err) {
      setMessage((err as Error).message);
    }
    setBusy(false);
  };

  return (
    <Page title="Build an exam" back="/teacher">
      <div className={card}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
          <Field label="Title"><input className={input} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Duration (minutes, 10-300)"><input className={input} type="number" min={10} max={300} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} /></Field>
          <Field label="Class">
            <select className={input} value={classLevel} onChange={(e) => setClassLevel(Number(e.target.value))}><option>10</option><option>12</option></select>
          </Field>
          <Field label="Subject">
            <select className={input} value={subject} onChange={(e) => setSubject(e.target.value)}>
              <option>Physics</option><option>Mathematics</option><option>Chemistry</option><option>Science</option>
            </select>
          </Field>
        </div>
      </div>

      <div className={card}>
        <h2 className="font-headline text-headline-sm">Approved questions ({bank.length})</h2>
        {bank.map((q) => (
          <label key={q.id} className="flex items-start gap-gutter-sm py-1 cursor-pointer">
            <input type="checkbox" checked={picked.includes(q.id)} onChange={() => toggle(q.id)} />
            <span className="flex-1">{q.stem}</span>
            <span className="font-label text-label-md">{q.marks}M · {q.chapter}</span>
          </label>
        ))}
      </div>

      <button type="button" className={`${button} self-start`} disabled={busy || picked.length === 0 || title.trim().length < 3} onClick={publish}>
        Publish {picked.length} questions ({marks} marks)
      </button>
      {message && <p role="status">{message}</p>}
    </Page>
  );
};
