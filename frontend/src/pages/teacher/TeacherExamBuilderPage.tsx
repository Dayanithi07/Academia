import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Moon, Sun } from 'lucide-react';
import type { BankQuestionItem, ExamSectionItem } from '../../types/academia';
import { Modal } from '../../components/common/Modal';
import { CustomSelect } from '../../components/common/CustomSelect';
import { Spinner } from '../../components/common/Loader';

interface TeacherExamBuilderPageProps {
  bankQuestions: BankQuestionItem[];
  isDark: boolean;
  onToggleTheme: () => void;
  onSaveOrPublishExam: (input: {
    title: string;
    classLevel: 10 | 12;
    subject: string;
    totalMarks: number;
    durationMinutes: number;
    sections: ExamSectionItem[];
    publish: boolean;
  }) => Promise<{ ok: boolean; examId: string; error?: string }>;
}

const INITIAL_SECTIONS: ExamSectionItem[] = [
  {
    id: 'sec-a',
    sectionCode: 'A',
    sectionTitle: 'Section A — 1M MCQs (20 Questions)',
    marks: 20,
    questions: [
      {
        id: 'ex-q1',
        label: 'Q1',
        stem: 'Find the principal value of sin⁻¹(-1/2).',
        marks: 1,
      },
    ],
  },
  {
    id: 'sec-b',
    sectionCode: 'B',
    sectionTitle: 'Section B — 2M Short Answer (5 Questions)',
    marks: 10,
    questions: [
      {
        id: 'ex-q21',
        label: 'Q21',
        stem: 'Show that f(x) = |x - 2| is continuous but not differentiable at x = 2.',
        marks: 2,
      },
    ],
  },
  {
    id: 'sec-cd',
    sectionCode: 'C',
    sectionTitle: 'Section C (3M) & Section D (5M)',
    marks: 50,
    questions: [],
  },
];

export const TeacherExamBuilderPage: React.FC<TeacherExamBuilderPageProps> = ({
  bankQuestions,
  isDark,
  onToggleTheme,
  onSaveOrPublishExam,
}) => {
  const navigate = useNavigate();

  const [title, setTitle] = useState('Class 12 Mathematics Board Mock 2026');
  const [classLevel, setClassLevel] = useState<10 | 12>(12);
  const [subject, setSubject] = useState('Mathematics');
  const [totalMarks, setTotalMarks] = useState(80);
  const [durationMinutes, setDurationMinutes] = useState(180);

  const [calculusWeight, setCalculusWeight] = useState(35);
  const [vectorsWeight, setVectorsWeight] = useState(18);
  const [probabilityWeight, setProbabilityWeight] = useState(12);

  const [sections, setSections] = useState<ExamSectionItem[]>(INITIAL_SECTIONS);
  const [addTargetSectionId, setAddTargetSectionId] = useState<string | null>(
    null
  );
  const [previewOpen, setPreviewOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const assembledMarks = useMemo(
    () => sections.reduce((sum, s) => sum + s.marks, 0),
    [sections]
  );

  const handleRemoveQuestion = (
    sectionId: string,
    questionId: string,
    qMarks: number
  ) => {
    setSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          marks: Math.max(0, sec.marks - qMarks),
          questions: sec.questions.filter((q) => q.id !== questionId),
        };
      })
    );
  };

  const handleAddFromBank = (bankQ: BankQuestionItem) => {
    if (!addTargetSectionId) return;
    setSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== addTargetSectionId) return sec;
        const nextNum = sec.questions.length + 26;
        return {
          ...sec,
          marks: sec.marks + bankQ.marks,
          questions: [
            ...sec.questions,
            {
              id: `${bankQ.id}-${Date.now()}`,
              label: `Q${nextNum}`,
              stem: bankQ.stem,
              marks: bankQ.marks,
            },
          ],
        };
      })
    );
    setAddTargetSectionId(null);
  };

  const handleAutoAssemble = () => {
    const targetSecA = Math.round(totalMarks * 0.25);
    const targetSecB = Math.round(totalMarks * 0.125);
    const targetSecCD = Math.max(0, totalMarks - targetSecA - targetSecB);

    const matchingQuestions = bankQuestions.filter(
      (b) => b.subject === subject || b.classLevel === classLevel
    );
    const pool = matchingQuestions.length > 0 ? matchingQuestions : bankQuestions;

    setSections([
      {
        id: 'sec-a',
        sectionCode: 'A',
        sectionTitle: `Section A — 1M MCQs (${targetSecA} Questions)`,
        marks: targetSecA,
        questions: [
          {
            id: 'auto-a1',
            label: 'Q1',
            stem: pool[0]?.stem ?? 'Find the principal value of sin⁻¹(-1/2).',
            marks: 1,
          },
        ],
      },
      {
        id: 'sec-b',
        sectionCode: 'B',
        sectionTitle: `Section B — 2M Short Answer (${Math.max(1, Math.round(targetSecB / 2))} Questions)`,
        marks: targetSecB,
        questions: [
          {
            id: 'auto-b1',
            label: 'Q21',
            stem:
              pool[1]?.stem ??
              'Show that f(x) = |x - 2| is continuous but not differentiable at x = 2.',
            marks: 2,
          },
        ],
      },
      {
        id: 'sec-cd',
        sectionCode: 'C',
        sectionTitle: 'Section C (3M) & Section D (5M)',
        marks: targetSecCD,
        questions: pool.slice(0, 2).map((q, idx) => ({
          id: `auto-cd-${idx}`,
          label: `Q${26 + idx}`,
          stem: q.stem,
          marks: q.marks,
        })),
      },
    ]);
  };

  const handleSave = async (publish: boolean) => {
    setSubmitting(true);
    const res = await onSaveOrPublishExam({
      title,
      classLevel,
      subject,
      totalMarks,
      durationMinutes,
      sections,
      publish,
    });
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Check exam configuration.');
      return;
    }
    setErrorMsg(null);
    if (publish) {
      navigate('/teacher');
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface">
      {/* Desktop Sticky Header */}
      <header className="hidden lg:flex px-gutter-lg py-gutter-md border-b border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface-container items-center justify-between gap-gutter-md sticky top-0 z-20">
        <h1 className="font-headline text-headline-sm">
          Create Board-Pattern Examination
        </h1>
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => navigate('/teacher')}
            className="px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-lg cursor-pointer"
          >
            Return to Dashboard
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSave(false)}
            className="inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-lg disabled:opacity-60 cursor-pointer"
          >
            {submitting && <Spinner size="xs" />}
            <span>Save Draft</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-lg cursor-pointer"
          >
            Preview Paper
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSave(true)}
            className="inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 disabled:opacity-60 cursor-pointer"
          >
            {submitting && <Spinner size="xs" />}
            <span>Publish Examination</span>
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
      <header className="lg:hidden px-gutter-md py-gutter-sm border-b border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface-container flex items-center justify-between gap-2 sticky top-0 z-20">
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
            Create Examination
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
            onClick={() => handleSave(true)}
            className="inline-flex items-center justify-center gap-1.5 px-gutter-sm py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md disabled:opacity-60 cursor-pointer"
          >
            {submitting && <Spinner size="xs" />}
            <span>Publish</span>
          </button>
        </div>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-gutter-md lg:gap-gutter-lg p-gutter-md lg:p-gutter-lg items-start">
        {/* Left Panel (40% -> 5 cols): Exam Configuration & Chapter Weightage */}
        <section className="lg:col-span-5 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md">
          <h2 className="hidden lg:block font-headline text-headline-sm border-b border-light-outline dark:border-dark-outline pb-2">
            Exam Configuration
          </h2>

          {errorMsg && (
            <p
              role="alert"
              className="font-body text-body-sm text-light-error dark:text-dark-error"
            >
              {errorMsg}
            </p>
          )}

          <div className="grid grid-cols-2 gap-gutter-xs lg:gap-gutter-sm">
            <label className="col-span-2 flex flex-col gap-1">
              <span className="hidden lg:inline font-label text-label-md">
                Exam Title
              </span>
              <input
                type="text"
                aria-label="Exam Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-1.5 font-body text-body-sm"
              />
            </label>

            <div className="hidden lg:flex flex-col gap-1">
              <span className="font-label text-label-md">Class</span>
              <CustomSelect
                ariaLabel="Class"
                value={String(classLevel)}
                onChange={(v) => setClassLevel(Number(v) === 10 ? 10 : 12)}
                options={[
                  { value: '12', label: 'Class 12' },
                  { value: '10', label: 'Class 10' },
                ]}
              />
            </div>

            <div className="hidden lg:flex flex-col gap-1">
              <span className="font-label text-label-md">Subject</span>
              <CustomSelect
                ariaLabel="Subject"
                value={subject}
                onChange={setSubject}
                options={[
                  { value: 'Mathematics', label: 'Mathematics' },
                  { value: 'Physics', label: 'Physics' },
                  { value: 'Science', label: 'Science' },
                ]}
              />
            </div>

            <label className="flex flex-col gap-1">
              <span className="hidden lg:inline font-label text-label-md">
                Total Marks
              </span>
              <input
                type="number"
                aria-label="Total Marks"
                min={20}
                max={100}
                value={totalMarks}
                onChange={(e) => setTotalMarks(Number(e.target.value) || 80)}
                className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-2 py-1.5 font-mono text-mono-sm"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="hidden lg:inline font-label text-label-md">
                Duration (mins)
              </span>
              <input
                type="number"
                aria-label="Duration (mins)"
                min={30}
                max={240}
                value={durationMinutes}
                onChange={(e) =>
                  setDurationMinutes(Number(e.target.value) || 180)
                }
                className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-2 py-1.5 font-mono text-mono-sm"
              />
            </label>
          </div>

          <div className="lg:border-t lg:border-light-outline lg:dark:border-dark-outline lg:pt-gutter-md flex flex-col gap-gutter-sm">
            <h3 className="hidden lg:block font-title text-title-md">
              Chapter-Wise Weightage Matrix
            </h3>

            <div className="flex flex-col gap-1">
              <div className="flex justify-between font-body text-body-sm">
                <span>
                  <span className="lg:hidden">Calculus Weightage</span>
                  <span className="hidden lg:inline">Calculus</span>
                </span>
                <span className="font-mono">{calculusWeight}%</span>
              </div>
              <input
                type="range"
                aria-label="Calculus weightage"
                min={10}
                max={60}
                value={calculusWeight}
                onChange={(e) => setCalculusWeight(Number(e.target.value))}
                className="w-full accent-light-accent dark:accent-dark-accent cursor-pointer"
              />
            </div>

            <div className="hidden lg:flex flex-col gap-1">
              <div className="flex justify-between font-body text-body-sm">
                <span>Vectors &amp; 3D Geometry</span>
                <span className="font-mono">{vectorsWeight}%</span>
              </div>
              <input
                type="range"
                aria-label="Vectors and 3D Geometry weightage"
                min={5}
                max={40}
                value={vectorsWeight}
                onChange={(e) => setVectorsWeight(Number(e.target.value))}
                className="w-full accent-light-accent dark:accent-dark-accent cursor-pointer"
              />
            </div>

            <div className="hidden lg:flex flex-col gap-1">
              <div className="flex justify-between font-body text-body-sm">
                <span>Probability</span>
                <span className="font-mono">{probabilityWeight}%</span>
              </div>
              <input
                type="range"
                aria-label="Probability weightage"
                min={5}
                max={40}
                value={probabilityWeight}
                onChange={(e) => setProbabilityWeight(Number(e.target.value))}
                className="w-full accent-light-accent dark:accent-dark-accent cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={handleAutoAssemble}
              className="mt-1 lg:mt-2 w-full py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md lg:text-label-lg hover:opacity-90 cursor-pointer"
            >
              Auto-Assemble by Weightage
            </button>
          </div>
        </section>

        {/* Right Panel (60% -> 7 cols): Assembled Paper Preview */}
        <section className="lg:col-span-7 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md">
          <header className="flex items-center justify-between lg:border-b lg:border-light-outline lg:dark:border-dark-outline lg:pb-2">
            <h2 className="font-headline text-headline-sm">
              <span className="lg:hidden">Paper Preview</span>
              <span className="hidden lg:inline">Assembled Paper Preview</span>
            </h2>
            <span className="px-2 lg:px-gutter-sm py-0.5 rounded-full bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint font-mono text-mono-sm lg:text-mono-md">
              <span className="lg:hidden">
                {assembledMarks} / {totalMarks}
              </span>
              <span className="hidden lg:inline">
                {assembledMarks} / {totalMarks} Marks
              </span>
            </span>
          </header>

          <div className="flex flex-col gap-gutter-sm lg:gap-gutter-md">
            {sections.map((section) => (
              <div
                key={section.id}
                className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-sm lg:p-gutter-md flex flex-col gap-2"
              >
                <div className="flex justify-between items-center gap-2">
                  <span className="font-body text-body-sm lg:font-title lg:text-title-md">
                    {section.sectionTitle}
                  </span>
                  <span className="font-mono text-mono-sm shrink-0">
                    <span className="lg:hidden">{section.marks}M</span>
                    <span className="hidden lg:inline">
                      {section.marks} Marks
                    </span>
                  </span>
                </div>

                {section.questions.map((q) => (
                  <div
                    key={q.id}
                    className="hidden lg:flex justify-between items-center gap-gutter-sm py-1 border-t border-light-outline dark:border-dark-outline"
                  >
                    <span className="font-body text-body-sm">
                      {q.label}. {q.stem}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleRemoveQuestion(section.id, q.id, q.marks)
                      }
                      className="shrink-0 px-2 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-md hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))}

                {section.sectionCode === 'C' && (
                  <button
                    type="button"
                    onClick={() => setAddTargetSectionId(section.id)}
                    className="self-start px-gutter-sm py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
                  >
                    + Add Question
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Add Question Picker Modal */}
      <Modal
        isOpen={addTargetSectionId !== null}
        title="Add Approved Bank Question"
        subtitle="Select a verified CBSE question to append to this section"
        onClose={() => setAddTargetSectionId(null)}
      >
        <div className="flex flex-col gap-gutter-sm max-h-96 overflow-y-auto">
          {bankQuestions.map((bq) => (
            <div
              key={bq.id}
              className="p-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline flex items-start justify-between gap-gutter-sm"
            >
              <div className="flex flex-col gap-0.5">
                <span className="font-mono text-mono-sm text-light-accent dark:text-dark-accent">
                  Class {bq.classLevel} · {bq.subject} · {bq.chapter} ·{' '}
                  {bq.marks}M
                </span>
                <span className="font-body text-body-sm">{bq.stem}</span>
              </div>
              <button
                type="button"
                onClick={() => handleAddFromBank(bq)}
                className="shrink-0 px-gutter-sm py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
              >
                Add
              </button>
            </div>
          ))}
        </div>
      </Modal>

      {/* Formatted Paper Preview Modal */}
      <Modal
        isOpen={previewOpen}
        title={title}
        subtitle={`Class ${classLevel} · ${subject} · ${assembledMarks} Marks · ${durationMinutes} Minutes`}
        onClose={() => setPreviewOpen(false)}
      >
        <div className="flex flex-col gap-gutter-md">
          {sections.map((sec) => (
            <div key={sec.id} className="flex flex-col gap-1">
              <div className="flex justify-between font-title text-title-md border-b border-light-outline dark:border-dark-outline pb-1">
                <span>{sec.sectionTitle}</span>
                <span className="font-mono text-mono-sm">{sec.marks}M</span>
              </div>
              {sec.questions.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Auto-assembled questions ({sec.marks} marks blueprint slot)
                </p>
              ) : (
                sec.questions.map((q) => (
                  <p key={q.id} className="font-body text-body-sm">
                    {q.label}. {q.stem} [{q.marks}M]
                  </p>
                ))
              )}
            </div>
          ))}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
            >
              Close Preview
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
