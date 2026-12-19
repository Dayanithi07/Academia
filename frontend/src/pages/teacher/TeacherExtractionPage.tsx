import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Moon, Sun } from 'lucide-react';
import type { TeacherExtractedItem, TeacherPaperRecord } from '../../types/academia';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';

interface TeacherExtractionPageProps {
  papers: TeacherPaperRecord[];
  isDark: boolean;
  onToggleTheme: () => void;
  onSaveQuestion: (paperId: string, updated: TeacherExtractedItem) => Promise<void>;
  onAddMissingQuestion: (
    paperId: string,
    input: {
      label: string;
      marks: number;
      pageNumber: number;
      stem: string;
      subject: string;
      chapter: string;
      topic: string;
      difficulty: 'Easy' | 'Medium' | 'Hard';
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onSubmitToHod: (paperId: string) => Promise<void>;
}

const SUBJECT_OPTIONS = ['Physics', 'Science', 'Mathematics', 'Chemistry', 'Biology'];
const CHAPTER_OPTIONS = [
  'Current Electricity',
  'Electrostatics',
  'Magnetism',
  'Wave Optics',
  'Chemical Reactions',
  'Light — Reflection & Refraction',
  'Calculus',
];
const TOPIC_OPTIONS = [
  "Kirchhoff's Rules",
  'Drift Velocity',
  "Gauss's Law",
  'Biot-Savart Law',
  'Capacitors',
  'Moving Coil Galvanometer',
  'Lens Formula',
  'Balancing Equations',
];

export const TeacherExtractionPage: React.FC<TeacherExtractionPageProps> = ({
  papers,
  isDark,
  onToggleTheme,
  onSaveQuestion,
  onAddMissingQuestion,
  onSubmitToHod,
}) => {
  const navigate = useNavigate();
  const { paperId } = useParams<{ paperId: string }>();

  const paper = papers.find((p) => p.id === paperId) ?? papers[0];

  const [activePage, setActivePage] = useState<number>(1);
  const [editingId, setEditingId] = useState<string>(
    paper?.extractedItems[0]?.id ?? ''
  );
  const [draftItem, setDraftItem] = useState<TeacherExtractedItem | null>(
    paper?.extractedItems[0] ?? null
  );
  const [submitting, setSubmitting] = useState(false);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newLabel, setNewLabel] = useState('Q5');
  const [newMarks, setNewMarks] = useState(3);
  const [newStem, setNewStem] = useState('');
  const [newSubject, setNewSubject] = useState(paper?.subject ?? 'Physics');
  const [newChapter, setNewChapter] = useState(
    paper?.chapter ?? 'Current Electricity'
  );
  const [newTopic, setNewTopic] = useState(paper?.topic ?? "Kirchhoff's Rules");
  const [newDifficulty, setNewDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>(
    'Medium'
  );
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    if (!paper) return;
    const first = paper.extractedItems[0];
    setActivePage(first?.pageNumber ?? 1);
    setEditingId(first?.id ?? '');
    setDraftItem(first ? { ...first } : null);
    setNewSubject(paper.subject);
    setNewChapter(paper.chapter);
    setNewTopic(paper.topic ?? 'Core Concept');
  }, [paper?.id]);

  if (!paper) {
    return (
      <div className="min-h-screen bg-light-surface dark:bg-dark-surface flex flex-col items-center justify-center gap-gutter-md p-gutter-lg">
        <p className="font-title text-title-lg">Paper extraction session not found.</p>
        <button
          type="button"
          onClick={() => navigate('/teacher')}
          className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
        >
          Return to Dashboard
        </button>
      </div>
    );
  }

  const activeItem =
    paper.extractedItems.find((q) => q.id === editingId) ??
    paper.extractedItems[0];

  const currentPageData =
    paper.pages.find((p) => p.pageNumber === activePage) ?? paper.pages[0];

  const handleSelectEdit = (item: TeacherExtractedItem) => {
    setEditingId(item.id);
    setDraftItem({ ...item });
    setActivePage(item.pageNumber);
  };

  const handleSaveCurrent = async () => {
    if (!draftItem) return;
    setSubmitting(true);
    await onSaveQuestion(paper.id, draftItem);
    setSubmitting(false);
  };

  const handleSubmitHod = async () => {
    setSubmitting(true);
    if (draftItem) {
      await onSaveQuestion(paper.id, draftItem);
    }
    await onSubmitToHod(paper.id);
    setSubmitting(false);
    navigate('/teacher');
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await onAddMissingQuestion(paper.id, {
      label: newLabel,
      marks: newMarks,
      pageNumber: activePage,
      stem: newStem,
      subject: newSubject,
      chapter: newChapter,
      topic: newTopic,
      difficulty: newDifficulty,
    });
    if (!res.ok) {
      setAddError(res.error ?? 'Enter question text.');
      return;
    }
    setAddError(null);
    setNewStem('');
    setAddModalOpen(false);
  };

  const subjectList = Array.from(
    new Set([draftItem?.subject ?? paper.subject, ...SUBJECT_OPTIONS])
  );
  const chapterList = Array.from(
    new Set([draftItem?.chapter ?? paper.chapter, ...CHAPTER_OPTIONS])
  );
  const topicList = Array.from(
    new Set([draftItem?.topic ?? "Kirchhoff's Rules", ...TOPIC_OPTIONS])
  );

  return (
    <div className="min-h-screen w-full flex flex-col bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface">
      {/* Desktop Sticky Top Bar */}
      <header className="hidden lg:flex px-gutter-lg py-gutter-md border-b border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface-container items-center justify-between gap-gutter-md sticky top-0 z-20">
        <div className="flex items-center gap-gutter-md min-w-0">
          <button
            type="button"
            onClick={() => navigate('/teacher')}
            className="inline-flex items-center gap-1 px-gutter-sm py-1.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Return to Dashboard</span>
          </button>

          <div className="flex items-center gap-gutter-sm min-w-0 flex-wrap">
            <h1 className="font-headline text-headline-sm truncate">
              {paper.title}
            </h1>
            <span className="px-2 py-0.5 rounded-full bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint font-mono text-mono-sm whitespace-nowrap">
              AI Extraction Complete · {paper.questionCount} Questions
            </span>
            {paper.status === 'Rejected' && (
              <StatusBadge label="Resubmit Paper" />
            )}
          </div>
        </div>

        <div className="flex items-center gap-gutter-sm shrink-0">
          <button
            type="button"
            onClick={() => {
              setAddError(null);
              setAddModalOpen(true);
            }}
            className="px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-lg whitespace-nowrap cursor-pointer"
          >
            Add Missing Question
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleSaveCurrent}
            className="px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-lg whitespace-nowrap cursor-pointer"
          >
            Save Correction
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmitHod}
            className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg whitespace-nowrap hover:opacity-90 cursor-pointer"
          >
            Submit to HOD
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline cursor-pointer"
          >
            {isDark ? (
              <Sun className="w-[18px] h-[18px]" aria-hidden="true" />
            ) : (
              <Moon className="w-[18px] h-[18px]" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Mobile Header */}
      <header className="lg:hidden px-gutter-md py-gutter-sm border-b border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface-container flex flex-col gap-gutter-xs sticky top-0 z-20">
        <div className="flex justify-between items-center gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/teacher')}
              aria-label="Return to Dashboard"
              className="w-8 h-8 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="font-headline text-headline-sm truncate">
              AI Extraction · {paper.questionCount} Qs
            </span>
          </div>
          <div className="flex items-center gap-gutter-xs shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="w-8 h-8 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline flex items-center justify-center cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmitHod}
              className="px-gutter-sm py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
            >
              Submit to HOD
            </button>
          </div>
        </div>
        <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
          {paper.title}
        </span>
      </header>

      {/* Split Workspace: 35% Left Source PDF / 65% Right Editable Question Cards */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-gutter-md lg:gap-gutter-lg p-gutter-md lg:p-gutter-lg items-start">
        {/* Left (4 cols ~35%): Source PDF Preview */}
        <section className="lg:col-span-4 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-sm lg:p-gutter-md flex flex-col gap-gutter-sm lg:gap-gutter-md">
          <div className="flex items-center justify-between lg:border-b lg:border-light-outline lg:dark:border-dark-outline lg:pb-2">
            <span className="font-label text-label-lg hidden lg:inline">
              Source PDF Preview
            </span>
            <span className="lg:hidden font-mono text-mono-sm text-light-accent dark:text-dark-accent">
              Source Preview · {activeItem?.sectionLabel ?? `Page ${activePage}`}
            </span>
            <span className="hidden lg:inline font-mono text-mono-sm text-light-accent dark:text-dark-accent">
              {activeItem?.sectionLabel ?? `Page ${activePage}`}
            </span>
          </div>

          <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-sm lg:p-gutter-md flex flex-col gap-gutter-sm lg:min-h-[380px]">
            {currentPageData?.snippets.map((snippet) => {
              const isHighlighted = activeItem?.label === snippet.questionLabel;
              return (
                <div
                  key={snippet.questionLabel}
                  className={`p-gutter-sm rounded font-body text-body-sm transition-colors ${
                    isHighlighted
                      ? 'bg-light-accent-tint/60 dark:bg-dark-accent-tint/60 border-2 border-light-accent dark:border-dark-accent'
                      : 'border border-transparent text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  <strong className="text-light-on-surface dark:text-dark-on-surface">
                    {snippet.questionLabel}.
                  </strong>{' '}
                  {snippet.text}
                </div>
              );
            })}
          </div>

          <div className="hidden lg:flex justify-between items-center">
            <button
              type="button"
              disabled={activePage <= 1}
              onClick={() => setActivePage((p) => Math.max(1, p - 1))}
              className="px-gutter-sm py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md disabled:opacity-50 cursor-pointer"
            >
              Previous Page
            </button>
            <span className="font-mono text-mono-sm">
              Page {activePage} of {paper.totalPages}
            </span>
            <button
              type="button"
              disabled={activePage >= paper.totalPages}
              onClick={() =>
                setActivePage((p) => Math.min(paper.totalPages, p + 1))
              }
              className="px-gutter-sm py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md disabled:opacity-50 cursor-pointer"
            >
              Next Page
            </button>
          </div>
        </section>

        {/* Right (8 cols ~65%): Editable Question Cards */}
        <section className="lg:col-span-8 flex flex-col gap-gutter-md">
          {paper.extractedItems.map((item) => {
            const isEditing = item.id === editingId && draftItem;

            if (isEditing && draftItem) {
              return (
                <article
                  key={item.id}
                  className="bg-light-surface-container dark:bg-dark-surface-container border-2 border-light-accent dark:border-dark-accent rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-gutter-sm">
                      <span className="font-mono text-mono-md">
                        {draftItem.label}
                        <span className="lg:hidden"> · {draftItem.marks} Marks</span>
                      </span>
                      <span className="hidden lg:inline px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-mono text-mono-sm">
                        {draftItem.marks} Marks
                      </span>
                      <span className="hidden lg:inline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {draftItem.sectionLabel}
                      </span>
                    </div>
                    <StatusBadge label="Editing" />
                  </div>

                  <textarea
                    rows={3}
                    aria-label="Question text"
                    value={draftItem.stem}
                    onChange={(e) =>
                      setDraftItem({ ...draftItem, stem: e.target.value })
                    }
                    className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm lg:px-gutter-md py-gutter-xs lg:py-gutter-sm font-body text-body-sm lg:text-body-md"
                  />

                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-xs lg:gap-gutter-sm">
                    <label className="flex flex-col gap-1">
                      <span className="hidden lg:inline font-label text-label-md">
                        Subject ({draftItem.subjectConfidence}%)
                      </span>
                      <select
                        aria-label="Subject"
                        value={draftItem.subject}
                        onChange={(e) =>
                          setDraftItem({
                            ...draftItem,
                            subject: e.target.value,
                          })
                        }
                        className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-2 py-1 lg:py-1.5 font-body text-body-sm"
                      >
                        {subjectList.map((s) => (
                          <option key={s} value={s}>
                            {s} ({draftItem.subjectConfidence}%)
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="hidden lg:inline font-label text-label-md">
                        Chapter ({draftItem.chapterConfidence}%)
                      </span>
                      <select
                        aria-label="Chapter"
                        value={draftItem.chapter}
                        onChange={(e) =>
                          setDraftItem({
                            ...draftItem,
                            chapter: e.target.value,
                          })
                        }
                        className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-2 py-1 lg:py-1.5 font-body text-body-sm"
                      >
                        {chapterList.map((c) => (
                          <option key={c} value={c}>
                            {c} ({draftItem.chapterConfidence}%)
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="hidden lg:inline font-label text-label-md">
                        Topic ({draftItem.topicConfidence}%)
                      </span>
                      <select
                        aria-label="Topic"
                        value={draftItem.topic}
                        onChange={(e) =>
                          setDraftItem({ ...draftItem, topic: e.target.value })
                        }
                        className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-2 py-1 lg:py-1.5 font-body text-body-sm"
                      >
                        {topicList.map((t) => (
                          <option key={t} value={t}>
                            {t} ({draftItem.topicConfidence}%)
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="hidden lg:inline font-label text-label-md">
                        Difficulty
                      </span>
                      <select
                        aria-label="Difficulty"
                        value={draftItem.difficulty}
                        onChange={(e) =>
                          setDraftItem({
                            ...draftItem,
                            difficulty: e.target.value as
                              | 'Easy'
                              | 'Medium'
                              | 'Hard',
                          })
                        }
                        className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-2 py-1 lg:py-1.5 font-body text-body-sm"
                      >
                        <option value="Easy">Easy</option>
                        <option value="Medium">Medium</option>
                        <option value="Hard">Hard</option>
                      </select>
                    </label>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleSaveCurrent}
                      className="w-full lg:w-auto px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md lg:text-label-lg hover:opacity-90 cursor-pointer"
                    >
                      Save Correction
                    </button>
                  </div>
                </article>
              );
            }

            return (
              <article
                key={item.id}
                className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm lg:gap-gutter-md"
              >
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex items-center gap-gutter-sm flex-wrap">
                    <span className="font-mono text-mono-md">{item.label}</span>
                    <span className="px-2 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-mono text-mono-sm">
                      {item.marks} Marks
                    </span>
                    <span className="font-mono text-mono-sm text-light-success dark:text-dark-success">
                      {item.confidence}% AI Conf
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {item.stem}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleSelectEdit(item)}
                  className="shrink-0 self-start sm:self-center px-gutter-sm py-1.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md cursor-pointer"
                >
                  Edit Question
                </button>
              </article>
            );
          })}
        </section>
      </main>

      <Modal
        isOpen={addModalOpen}
        title="Add Missing Question"
        subtitle={`Append missed OCR item on Page ${activePage}`}
        onClose={() => setAddModalOpen(false)}
      >
        <form onSubmit={handleAddSubmit} className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-2 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Question Label</span>
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-1.5 font-mono text-mono-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Marks</span>
              <input
                type="number"
                min={1}
                max={10}
                value={newMarks}
                onChange={(e) => setNewMarks(Number(e.target.value) || 1)}
                className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-1.5 font-mono text-mono-sm"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Question Stem</span>
            <textarea
              rows={3}
              value={newStem}
              onChange={(e) => {
                setNewStem(e.target.value);
                if (addError) setAddError(null);
              }}
              placeholder="Enter full question text from PDF..."
              className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-1.5 font-body text-body-sm"
            />
          </label>

          <div className="grid grid-cols-2 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Chapter</span>
              <input
                type="text"
                value={newChapter}
                onChange={(e) => setNewChapter(e.target.value)}
                className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-1.5 font-body text-body-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md">Difficulty</span>
              <select
                value={newDifficulty}
                onChange={(e) =>
                  setNewDifficulty(
                    e.target.value as 'Easy' | 'Medium' | 'Hard'
                  )
                }
                className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-1.5 font-body text-body-sm"
              >
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>
            </label>
          </div>

          {addError && (
            <p className="font-body text-body-sm text-light-error dark:text-dark-error">
              {addError}
            </p>
          )}

          <div className="flex justify-end gap-gutter-sm">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
            >
              Add Question
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
