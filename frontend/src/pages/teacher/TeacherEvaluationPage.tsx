import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Moon, Sun } from 'lucide-react';
import type {
  SubjectiveScriptRecord,
  TeacherExamRecord,
} from '../../types/academia';

interface TeacherEvaluationPageProps {
  exams: TeacherExamRecord[];
  scripts: SubjectiveScriptRecord[];
  isDark: boolean;
  onToggleTheme: () => void;
  onSaveGrade: (input: {
    scriptId: string;
    marksAwarded: number;
    teacherRemarks: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onFinalizeResults: (examId: string) => Promise<void>;
}

export const TeacherEvaluationPage: React.FC<TeacherEvaluationPageProps> = ({
  exams,
  scripts,
  isDark,
  onToggleTheme,
  onSaveGrade,
  onFinalizeResults,
}) => {
  const navigate = useNavigate();
  const { examId } = useParams<{ examId: string }>();

  const exam = exams.find((e) => e.id === examId) ?? exams[0];
  const examScripts = useMemo(() => {
    const matched = scripts.filter((s) => s.examId === exam?.id);
    return matched.length > 0 ? matched : scripts;
  }, [scripts, exam?.id]);

  const [currentIdx, setCurrentIdx] = useState(0);
  const activeScript = examScripts[currentIdx] ?? examScripts[0];

  const [marksInput, setMarksInput] = useState<string>(
    String(activeScript?.marksAwarded ?? 4.5)
  );
  const [remarksInput, setRemarksInput] = useState<string>(
    activeScript?.teacherRemarks ?? ''
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!activeScript) return;
    setMarksInput(String(activeScript.marksAwarded));
    setRemarksInput(activeScript.teacherRemarks);
    setErrorMsg(null);
  }, [activeScript?.id]);

  if (!exam || !activeScript) {
    return (
      <div className="min-h-screen bg-light-surface dark:bg-dark-surface flex flex-col items-center justify-center gap-gutter-md p-gutter-lg">
        <p className="font-title text-title-lg">No evaluation scripts found.</p>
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

  const handleSaveMarks = async () => {
    setSubmitting(true);
    const parsedMarks = Number(marksInput);
    const res = await onSaveGrade({
      scriptId: activeScript.id,
      marksAwarded: parsedMarks,
      teacherRemarks: remarksInput,
    });
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Invalid marks.');
      return;
    }
    setErrorMsg(null);
  };

  const handleNextStudent = () => {
    setCurrentIdx((prev) => (prev + 1) % examScripts.length);
  };

  const handleFinalize = async () => {
    setSubmitting(true);
    await onFinalizeResults(exam.id);
    setSubmitting(false);
    navigate('/teacher');
  };

  return (
    <div className="min-h-screen w-full flex flex-col bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface">
      {/* Desktop Sticky Top Header */}
      <header className="hidden lg:flex px-gutter-lg py-gutter-md border-b border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface-container items-center justify-between gap-gutter-md sticky top-0 z-20">
        <div className="flex items-center gap-gutter-md">
          <button
            type="button"
            onClick={() => navigate('/teacher')}
            className="inline-flex items-center gap-1 px-gutter-sm py-1.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Return to Dashboard</span>
          </button>
          <div>
            <h1 className="font-headline text-headline-sm">{exam.title}</h1>
            <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Student {activeScript.studentIndex} of{' '}
              {activeScript.totalStudents} — {activeScript.studentName}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            disabled={submitting}
            onClick={handleFinalize}
            className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 cursor-pointer"
          >
            Finalize &amp; Publish Results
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
          <div className="flex flex-col min-w-0">
            <span className="font-headline text-headline-sm leading-tight truncate">
              {exam.title}
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
              Student {activeScript.studentIndex}/{activeScript.totalStudents} ·{' '}
              {activeScript.studentName}
            </span>
          </div>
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
            onClick={handleFinalize}
            className="px-gutter-sm py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
          >
            Finalize
          </button>
        </div>
      </header>

      {/* 3-Column Split Layout */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-gutter-md p-gutter-md lg:p-gutter-lg items-stretch">
        {/* Left (4 cols): Question & Marking Rubric */}
        <section className="lg:col-span-4 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm lg:gap-gutter-md">
          <div className="flex justify-between items-center lg:border-b lg:border-light-outline lg:dark:border-dark-outline lg:pb-2">
            <span className="font-mono text-mono-sm lg:text-mono-md">
              {activeScript.questionLabel} · {activeScript.maxMarks} Marks
            </span>
            <span className="hidden lg:inline font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Marking Rubric
            </span>
            <span className="lg:hidden px-2 py-0.5 rounded-full bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint font-mono text-mono-sm">
              Obj: {activeScript.objectiveScore}/{activeScript.objectiveMax}
            </span>
          </div>

          <p className="font-body text-body-sm lg:text-body-md">
            {activeScript.questionPrompt}
          </p>

          <div className="hidden lg:flex bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-md flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-success dark:text-dark-success">
              Model Answer Key Points
            </span>
            <ul className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant list-disc pl-4 flex flex-col gap-1">
              {activeScript.rubricPoints.map((pt) => (
                <li key={pt}>{pt}</li>
              ))}
            </ul>
          </div>
        </section>

        {/* Center (5 cols): Student Answer Sheet */}
        <section className="lg:col-span-5 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col gap-gutter-sm lg:gap-gutter-md">
          <div className="flex justify-between items-center lg:border-b lg:border-light-outline lg:dark:border-dark-outline lg:pb-2">
            <span className="font-label text-label-md lg:text-label-lg text-light-on-surface-variant lg:text-light-on-surface dark:text-dark-on-surface-variant lg:dark:text-dark-on-surface">
              <span className="lg:hidden">Student Response</span>
              <span className="hidden lg:inline">Student Typed Response</span>
            </span>
            <span className="hidden lg:inline px-2 py-0.5 rounded-full bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint font-mono text-mono-sm">
              Objective: {activeScript.objectiveScore} /{' '}
              {activeScript.objectiveMax}
            </span>
          </div>

          <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-sm lg:p-gutter-lg font-body text-body-sm lg:text-body-md leading-relaxed lg:min-h-[280px]">
            {activeScript.studentResponse}
          </div>
        </section>

        {/* Right (3 cols): Grading Panel */}
        <section className="lg:col-span-3 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md flex flex-col justify-between gap-gutter-sm lg:gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm lg:gap-gutter-md">
            <h2 className="hidden lg:block font-headline text-headline-sm border-b border-light-outline dark:border-dark-outline pb-2">
              Grading Panel
            </h2>

            <div className="flex lg:flex-col items-center lg:items-stretch justify-between gap-2">
              <label
                htmlFor="marks-awarded-input"
                className="font-label text-label-md"
              >
                Marks Awarded (0 to {activeScript.maxMarks})
              </label>
              <input
                id="marks-awarded-input"
                type="number"
                value={marksInput}
                onChange={(e) => {
                  setMarksInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                min={0}
                max={activeScript.maxMarks}
                step={0.5}
                className="w-24 lg:w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-2 lg:px-gutter-md py-1 lg:py-gutter-sm font-mono text-mono-lg text-right lg:text-left"
              />
            </div>

            <label className="flex flex-col gap-1">
              <span className="hidden lg:inline font-label text-label-md">
                Teacher Remarks
              </span>
              <textarea
                rows={3}
                aria-label="Teacher Remarks"
                value={remarksInput}
                onChange={(e) => setRemarksInput(e.target.value)}
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-1.5 lg:py-gutter-sm font-body text-body-sm"
              />
            </label>

            {errorMsg && (
              <p
                role="alert"
                className="font-body text-body-sm text-light-error dark:text-dark-error"
              >
                {errorMsg}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 lg:flex lg:flex-col gap-gutter-xs">
            <button
              type="button"
              disabled={submitting}
              onClick={handleSaveMarks}
              className="w-full py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md lg:text-label-lg hover:opacity-90 cursor-pointer"
            >
              Save Marks
            </button>
            <button
              type="button"
              onClick={handleNextStudent}
              className="w-full py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md lg:text-label-lg cursor-pointer"
            >
              Next Student
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};
