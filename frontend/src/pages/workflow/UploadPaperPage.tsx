import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { papersApi, type Paper } from '../../services/papers';
import { button, card, Field, input, Page } from './ui';

export const UploadPaperPage: React.FC = () => {
  const navigate = useNavigate();
  const [papers, setPapers] = useState<Paper[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    papersApi.list().then(setPapers).catch((e: Error) => setError(e.message));
  }, []);

  const upload = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const paper = await papersApi.upload(new FormData(e.currentTarget));
      navigate(`/teacher/papers/${paper.id}/extract`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Page title="Upload a question paper" back="/teacher">
      <form onSubmit={upload} className={card}>
        <Field label="PDF file (text PDF with numbered questions)">
          <input className={input} type="file" name="file" accept="application/pdf" required />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
          <Field label="Title"><input className={input} name="title" required defaultValue="Physics Unit Test" /></Field>
          <Field label="Subject">
            <select className={input} name="subject" defaultValue="Physics">
              <option>Physics</option><option>Mathematics</option><option>Chemistry</option><option>Science</option>
            </select>
          </Field>
          <Field label="Class">
            <select className={input} name="class_level" defaultValue="12"><option>10</option><option>12</option></select>
          </Field>
          <Field label="Board">
            <select className={input} name="board" defaultValue="CBSE"><option>CBSE</option><option>ICSE</option></select>
          </Field>
          <Field label="Chapter"><input className={input} name="chapter" required defaultValue="Electricity" /></Field>
          <Field label="Year"><input className={input} name="year" required defaultValue="2026" /></Field>
        </div>
        <button type="submit" className={`${button} self-start`} disabled={busy}>
          {busy ? 'Extracting questions...' : 'Upload and extract'}
        </button>
        {error && <p role="alert" className="text-body-md">⚠ {error}</p>}
      </form>

      <div className={card}>
        <h2 className="font-headline text-headline-sm">Papers ({papers.length})</h2>
        {papers.map((p) => (
          <button key={p.id} type="button" onClick={() => navigate(`/teacher/papers/${p.id}/extract`)} className="text-left flex justify-between gap-gutter-sm py-1 cursor-pointer">
            <span>{p.title} · Class {p.class_level} {p.subject}</span>
            <span className="font-label text-label-md">{p.status}</span>
          </button>
        ))}
      </div>
    </Page>
  );
};
