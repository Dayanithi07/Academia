import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { papersApi, type Paper, type Question } from '../../services/papers';
import { button, card, Field, input, Page, plain } from './ui';

const LETTERS = ['A', 'B', 'C', 'D'];

/** Teacher mode: correct the extraction and submit. HOD mode: approve or return it. */
export const PaperReviewPage: React.FC<{ mode: 'teacher' | 'hod' }> = ({ mode }) => {
  const { paperId = '' } = useParams();
  const navigate = useNavigate();
  const [paper, setPaper] = useState<Paper | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [feedback, setFeedback] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const home = mode === 'teacher' ? '/teacher/upload' : '/hod/submissions';

  useEffect(() => {
    Promise.all([papersApi.list(), papersApi.questions(paperId)])
      .then(([papers, qs]) => {
        setPaper(papers.find((p) => p.id === paperId) ?? null);
        setQuestions(qs);
      })
      .catch((e: Error) => setMessage(e.message));
  }, [paperId]);

  if (!paper) return <Page title="Loading paper..." back={home}>{message && <p>{message}</p>}</Page>;

  const editable = mode === 'teacher' && (paper.status === 'Draft' || paper.status === 'Rejected');
  const change = (id: string, patch: Partial<Question>) =>
    setQuestions((all) => all.map((q) => (q.id === id ? { ...q, ...patch } : q)));

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (err) {
      setMessage((err as Error).message);
    }
    setBusy(false);
  };
  const saveAll = () => Promise.all(questions.map((q) => papersApi.save(q)));

  const addQuestion = () =>
    run(async () => {
      const added = await papersApi.add(paper.id, {
        stem: 'New question (edit me)', board: paper.board, class_level: paper.class_level, subject: paper.subject,
        chapter: paper.chapter, topic: paper.chapter, marks: 1, difficulty: 'Medium', options: ['', '', '', ''], correct_option: null,
      });
      setQuestions((all) => [...all, added]);
    });

  const removeQuestion = (id: string) =>
    run(async () => {
      await papersApi.remove(id);
      setQuestions((all) => all.filter((q) => q.id !== id));
    });

  return (
    <Page title={paper.title} back={home}>
      <p className="text-body-md">
        Class {paper.class_level} {paper.subject} · {questions.length} questions · <strong>{paper.status}</strong>
      </p>
      {paper.status === 'Rejected' && paper.hod_feedback && <p className={card}>HOD feedback: {paper.hod_feedback}</p>}

      {questions.map((q, i) => (
        <div key={q.id} className={card}>
          <Field label={`Question ${i + 1}`}>
            <textarea className={input} rows={2} value={q.stem} disabled={!editable} onChange={(e) => change(q.id, { stem: e.target.value })} />
          </Field>
          {q.options?.map((option, k) => (
            <div key={k} className="flex items-center gap-gutter-sm">
              <input type="radio" name={`answer-${q.id}`} aria-label={`Question ${i + 1} correct answer ${LETTERS[k]}`} checked={q.correct_option === k} disabled={!editable} onChange={() => change(q.id, { correct_option: k })} />
              <span className="font-mono text-mono-sm">{LETTERS[k]}</span>
              <input className={input} value={option} disabled={!editable} onChange={(e) => change(q.id, { options: q.options!.map((o, n) => (n === k ? e.target.value : o)) })} />
            </div>
          ))}
          {q.options && q.correct_option === null && <p className="text-body-sm">⚠ Select the correct answer.</p>}
          {!q.options && <p className="text-body-sm">Written answer: not scored automatically.</p>}
          {editable && (
            <button type="button" className={`${plain} self-end`} disabled={busy} aria-label={`Remove question ${i + 1}`} onClick={() => removeQuestion(q.id)}>Remove</button>
          )}
          <div className="grid grid-cols-3 gap-gutter-sm">
            <Field label="Marks"><input className={input} type="number" min={1} max={20} value={q.marks} disabled={!editable} onChange={(e) => change(q.id, { marks: Number(e.target.value) })} /></Field>
            <Field label="Chapter"><input className={input} value={q.chapter} disabled={!editable} onChange={(e) => change(q.id, { chapter: e.target.value })} /></Field>
            <Field label="Difficulty">
              <select className={input} value={q.difficulty} disabled={!editable} onChange={(e) => change(q.id, { difficulty: e.target.value as Question['difficulty'] })}>
                <option>Easy</option><option>Medium</option><option>Hard</option>
              </select>
            </Field>
          </div>
        </div>
      ))}

      {message && <p role="alert">⚠ {message}</p>}

      {mode === 'teacher' && paper.status === 'Approved' && (
        <div className={card}>
          <p>These questions are in the question bank. Students see them once you publish an exam.</p>
          <button type="button" className={`${button} self-start`} onClick={() => navigate(`/teacher/exams/new?class=${paper.class_level}&subject=${encodeURIComponent(paper.subject)}`)}>
            Create exam from these questions
          </button>
        </div>
      )}

      {editable && (
        <div className="flex flex-wrap gap-gutter-sm">
          <button type="button" className={plain} disabled={busy} onClick={addQuestion}>Add question</button>
          <button type="button" className={plain} disabled={busy} onClick={() => run(async () => { await saveAll(); setMessage('Saved.'); })}>Save changes</button>
          <button type="button" className={button} disabled={busy} onClick={() => run(async () => { await saveAll(); await papersApi.submit(paper.id); navigate(home); })}>Submit to HOD</button>
        </div>
      )}

      {mode === 'hod' && paper.status === 'Submitted' && (
        <div className={card}>
          <Field label="Feedback (needed to return the paper)">
            <textarea className={input} rows={2} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
          </Field>
          <div className="flex gap-gutter-sm">
            <button type="button" className={button} disabled={busy} onClick={() => run(async () => { await papersApi.approve(paper.id); navigate(home); })}>Approve into question bank</button>
            <button type="button" className={plain} disabled={busy || feedback.trim().length < 3} onClick={() => run(async () => { await papersApi.reject(paper.id, feedback); navigate(home); })}>Return to teacher</button>
          </div>
        </div>
      )}
    </Page>
  );
};
