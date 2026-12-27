import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { GraduationCap, Moon, Sun, Timer } from 'lucide-react';
import { Spinner } from '../../components/common/Loader';
import { Modal } from '../../components/common/Modal';
import { formatMathText } from '../../utils/mathText';
import { StatusBadge } from '../../components/common/StatusBadge';
import { IntegrityGuard } from '../../components/exam/IntegrityGuard';
import { getUserName } from '../../services/apiClient';
import { useSessionState } from '../../lib/useSessionState';
import type { StudentAssignedExam } from '../../types/academia';

interface StudentLiveExamPageProps {
  exams: StudentAssignedExam[];
  savedAnswersByExam: Record<string, Record<string, string>>;
  savedMarkedByExam: Record<string, string[]>;
  isDark: boolean;
  onToggleTheme: () => void;
  attemptId?: string;
  integrity?: { policy: string; maxViolations: number; violationCount: number };
  onAutoSubmitted?: () => void;
  onAutosaveProgress: (input: {
    examId: string;
    answers: Record<string, string>;
    markedIds: string[];
  }) => Promise<void>;
  onSubmitExam: (input: {
    examId: string;
    answers: Record<string, string>;
    elapsedMinutes: number;
  }) => Promise<{ ok: boolean; attemptId: string }>;
}

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export const StudentLiveExamPage: React.FC<StudentLiveExamPageProps> = ({
  exams,
  savedAnswersByExam,
  savedMarkedByExam,
  isDark,
  onToggleTheme,
  attemptId,
  integrity,
  onAutoSubmitted,
  onAutosaveProgress,
  onSubmitExam,
}) => {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();

  const exam =
    exams.find((e) => e.id === examId && e.questions.length > 0) ??
    exams.find((e) => e.questions.length > 0) ??
    exams[0];

  const questions = useMemo(() => exam?.questions ?? [], [exam]);

  const [currentIndex, setCurrentIndex] = useSessionState<number>(
    `student_live_exam:${exam?.id ?? 'default'}.currentIndex`,
    () => {
      const q14Idx = questions.findIndex((q) => q.number === 14);
      return q14Idx >= 0 ? q14Idx : 0;
    }
  );

  const [answers, setAnswers] = useState<Record<string, string>>(
    () => (exam ? savedAnswersByExam[exam.id] ?? {} : {})
  );
  const [markedIds, setMarkedIds] = useState<string[]>(
    () => (exam ? savedMarkedByExam[exam.id] ?? [] : [])
  );

  const [secondsLeft, setSecondsLeft] = useState<number>(
    () => (exam?.durationMinutes ?? 180) * 60
  );
  const [autosaveSecondsAgo, setAutosaveSecondsAgo] = useState<number | null>(null);
  const lastSavedRef = React.useRef<string>(
    JSON.stringify({
      answers: exam ? savedAnswersByExam[exam.id] ?? {} : {},
      markedIds: exam ? savedMarkedByExam[exam.id] ?? [] : [],
    })
  );
  const textSaveTimerRef = React.useRef<number | null>(null);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
      setAutosaveSecondsAgo((prev) => (prev === null ? null : prev + 1));
    }, 1000);
    return () => {
      window.clearInterval(timer);
      if (textSaveTimerRef.current !== null) {
        window.clearTimeout(textSaveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (secondsLeft === 0 && exam && !submitting) {
      void handleFinalSubmit();
    }
  }, [secondsLeft]);

  if (!exam || questions.length === 0) {
    return (
      <div className="min-h-screen bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface flex flex-col items-center justify-center gap-gutter-md p-gutter-lg">
        <p className="font-body text-body-lg">Examination paper is not available yet.</p>
        <button
          type="button"
          onClick={() => navigate('/student/exams')}
          className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg cursor-pointer"
        >
          Back to Assigned Examinations
        </button>
      </div>
    );
  }

  const activeQuestion = questions[currentIndex] ?? questions[0];
  const answeredIds = questions
    .filter((q) => (answers[q.id] ?? '').trim() !== '')
    .map((q) => q.id);
  const answeredCount = answeredIds.length;
  const reviewCount = markedIds.length;
  const visitedOrMarked = new Set([...answeredIds, ...markedIds]);
  const notVisitedCount = Math.max(0, questions.length - visitedOrMarked.size);
  const isCurrentMarked = markedIds.includes(activeQuestion.id);
  const currentResponse = answers[activeQuestion.id] ?? '';

  const triggerSave = (nextAnswers: Record<string, string>, nextMarked: string[]) => {
    const signature = JSON.stringify({ answers: nextAnswers, markedIds: nextMarked });
    if (signature === lastSavedRef.current) return;
    lastSavedRef.current = signature;
    setAutosaveSecondsAgo(0);
    void onAutosaveProgress({
      examId: exam.id,
      answers: nextAnswers,
      markedIds: nextMarked,
    });
  };

  const handleSelectOption = (optionKey: string) => {
    const nextAnswers = { ...answers, [activeQuestion.id]: optionKey };
    setAnswers(nextAnswers);
    triggerSave(nextAnswers, markedIds);
  };

  const handleTextAnswerChange = (text: string) => {
    const nextAnswers = { ...answers, [activeQuestion.id]: text };
    setAnswers(nextAnswers);
    if (textSaveTimerRef.current !== null) {
      window.clearTimeout(textSaveTimerRef.current);
    }
    textSaveTimerRef.current = window.setTimeout(() => {
      triggerSave(nextAnswers, markedIds);
    }, 1200);
  };

  const handleClearResponse = () => {
    const nextAnswers = { ...answers };
    delete nextAnswers[activeQuestion.id];
    setAnswers(nextAnswers);
    triggerSave(nextAnswers, markedIds);
  };

  const handleToggleMark = () => {
    const nextMarked = isCurrentMarked
      ? markedIds.filter((id) => id !== activeQuestion.id)
      : [...markedIds, activeQuestion.id];
    setMarkedIds(nextMarked);
    triggerSave(answers, nextMarked);
  };

  const handleFinalSubmit = async () => {
    setSubmitting(true);
    const totalSeconds = exam.durationMinutes * 60;
    const elapsedMinutes = Math.max(12, Math.round((totalSeconds - secondsLeft) / 60));
    const res = await onSubmitExam({
      examId: exam.id,
      answers,
      elapsedMinutes,
    });
    setSubmitting(false);
    setShowSubmitModal(false);
    if (res.ok) {
      navigate(
        res.attemptId ? `/student/results?attemptId=${res.attemptId}` : '/student/results',
        { replace: true }
      );
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface">
      {attemptId && integrity && onAutoSubmitted && (
        <IntegrityGuard
          examId={exam.id}
          attemptId={attemptId}
          policy={integrity.policy}
          maxViolations={integrity.maxViolations}
          violationCount={integrity.violationCount}
          onAutoSubmitted={onAutoSubmitted}
        />
      )}
      {/* Distraction-Free Sticky Exam Header */}
      <header className="px-gutter-md lg:px-gutter-lg py-2.5 lg:py-0 lg:h-16 border-b border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface-container flex items-center justify-between gap-gutter-sm sticky top-0 z-20">
        <div className="flex items-center gap-gutter-md min-w-0">
          <div className="hidden lg:flex items-center gap-gutter-sm shrink-0">
            <div className="w-8 h-8 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center">
              <GraduationCap className="w-[18px] h-[18px]" aria-hidden="true" />
            </div>
            <span className="font-headline text-headline-sm">Academia</span>
          </div>
          <span className="hidden lg:inline text-light-outline dark:text-dark-outline">|</span>
          <div className="flex flex-col min-w-0">
            <h1 className="font-headline text-headline-sm leading-tight truncate">
              {exam.title}
            </h1>
            <span className="hidden lg:inline font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {getUserName() || 'Student'} · Class {exam.classLevel} {exam.board}
            </span>
            <span className="lg:hidden font-label text-label-sm text-light-on-success-tint dark:text-dark-on-success-tint">
              {autosaveSecondsAgo === null
                ? '✓ Ready'
                : autosaveSecondsAgo === 0
                ? '✓ Autosaved just now'
                : `✓ Autosaved ${autosaveSecondsAgo}s ago`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-gutter-xs lg:gap-gutter-md shrink-0">
          <div className="hidden lg:inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded-full bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint font-label text-label-md">
            <span className="w-2 h-2 rounded-full bg-light-success dark:bg-dark-success" aria-hidden="true" />
            <span>
              {autosaveSecondsAgo === null
                ? '✓ Ready (autosaves on change)'
                : autosaveSecondsAgo === 0
                ? '✓ Autosaved just now'
                : `✓ Autosaved ${autosaveSecondsAgo}s ago`}
            </span>
          </div>

          <div className="px-2 lg:px-gutter-md py-1 lg:py-1.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline flex items-center gap-gutter-xs">
            <Timer
              className="hidden lg:block w-[18px] h-[18px] text-light-accent dark:text-dark-accent"
              aria-hidden="true"
            />
            <span className="font-mono text-mono-md lg:text-mono-lg tabular-nums">
              {formatTimer(secondsLeft)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowReviewModal(true)}
            className="hidden lg:inline-flex px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-lg cursor-pointer"
          >
            Review Answers
          </button>

          <button
            type="button"
            onClick={() => setShowSubmitModal(true)}
            className="px-gutter-sm lg:px-gutter-md py-1.5 lg:py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-md lg:text-label-lg cursor-pointer"
          >
            <span className="lg:hidden">Submit</span>
            <span className="hidden lg:inline">Submit Examination</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover cursor-pointer"
          >
            {isDark ? (
              <Sun className="w-[18px] h-[18px]" aria-hidden="true" />
            ) : (
              <Moon className="w-[18px] h-[18px]" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex-1 p-gutter-md lg:p-gutter-lg grid grid-cols-1 lg:grid-cols-12 gap-gutter-md lg:gap-gutter-lg items-start">
        {/* Left: Question Area */}
        <section className="lg:col-span-9 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-md lg:gap-gutter-lg lg:min-h-[640px]">
          <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
            <div className="flex items-center justify-between border-b border-light-outline dark:border-dark-outline pb-2 lg:pb-gutter-sm">
              <div className="flex items-center gap-gutter-xs lg:gap-gutter-sm">
                <span className="font-mono text-mono-md lg:text-mono-lg tabular-nums">
                  <span className="lg:hidden">
                    Q{activeQuestion.number} / {questions.length}
                  </span>
                  <span className="hidden lg:inline">
                    Question {activeQuestion.number} of {questions.length}
                  </span>
                </span>
                <span className="px-2 lg:px-2.5 py-0.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-mono text-mono-sm tabular-nums">
                  <span className="lg:hidden">{activeQuestion.marks}M</span>
                  <span className="hidden lg:inline">
                    {activeQuestion.marks} {activeQuestion.marks === 1 ? 'Mark' : 'Marks'}
                  </span>
                </span>
              </div>
              {isCurrentMarked ? (
                <StatusBadge label="Marked for Review" tone="warning" />
              ) : currentResponse ? (
                <StatusBadge label="Answered" tone="success" />
              ) : (
                <StatusBadge label="Not Answered" tone="neutral" />
              )}
            </div>

            <div className="flex flex-col gap-gutter-md">
              <p className="font-body text-body-md lg:text-body-lg leading-relaxed">
                {formatMathText(activeQuestion.stem)}
              </p>

              {activeQuestion.type === 'MCQ' && activeQuestion.options ? (
                <div
                  className="flex flex-col gap-gutter-xs lg:gap-gutter-sm pt-1 lg:pt-gutter-sm"
                  role="radiogroup"
                  aria-label="Answer Options"
                >
                  {activeQuestion.options.map((opt) => {
                    const isChecked = currentResponse === opt.key;
                    return (
                      <label
                        key={opt.key}
                        className={`p-gutter-sm lg:p-gutter-md rounded border flex items-center gap-gutter-sm lg:gap-gutter-md cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-light-accent-tint dark:bg-dark-accent-tint border-light-accent dark:border-dark-accent'
                            : 'bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${activeQuestion.id}`}
                          value={opt.key}
                          checked={isChecked}
                          onChange={() => handleSelectOption(opt.key)}
                          className="w-4 h-4 text-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
                        />
                        <span
                          className={`font-mono text-mono-sm ${
                            isChecked
                              ? 'text-light-on-accent-tint dark:text-dark-on-accent-tint'
                              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                          }`}
                        >
                          {opt.key}
                        </span>
                        <span
                          className={`font-body text-body-md ${
                            isChecked
                              ? 'text-light-on-accent-tint dark:text-dark-on-accent-tint'
                              : ''
                          }`}
                        >
                          {formatMathText(opt.text)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col gap-gutter-xs pt-1">
                  <label className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Subjective Answer Response
                  </label>
                  <textarea
                    rows={6}
                    value={currentResponse}
                    onChange={(e) => handleTextAnswerChange(e.target.value)}
                    placeholder="Write your step-by-step derivation, laws applied, and final numerical answer with SI units..."
                    className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-gutter-md font-body text-body-md focus:outline-none focus:border-light-accent focus-visible:ring-2 focus-visible:ring-light-accent"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Bottom Action Bar */}
          <div className="grid grid-cols-2 lg:flex lg:flex-wrap items-center justify-between gap-gutter-xs lg:gap-gutter-sm pt-2 lg:pt-gutter-md border-t border-light-outline dark:border-dark-outline">
            <div className="contents lg:flex lg:items-center lg:gap-gutter-sm">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                className="py-2 lg:px-gutter-md lg:py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md lg:text-label-lg disabled:opacity-50 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={handleClearResponse}
                className="py-2 lg:px-gutter-md lg:py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md lg:text-label-lg cursor-pointer"
              >
                Clear Response
              </button>
              <button
                type="button"
                onClick={handleToggleMark}
                className="py-2 lg:px-gutter-md lg:py-gutter-sm rounded bg-light-warning-tint dark:bg-dark-warning-tint text-light-on-warning-tint dark:text-dark-on-warning-tint border border-light-warning/40 dark:border-dark-warning/40 font-label text-label-md lg:text-label-lg cursor-pointer"
              >
                {isCurrentMarked ? 'Unmark Review' : 'Mark for Review'}
              </button>
            </div>

            <div className="contents lg:flex lg:items-center lg:gap-gutter-sm">
              <button
                type="button"
                disabled={currentIndex === questions.length - 1}
                onClick={() =>
                  setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1))
                }
                className="hidden lg:inline-flex px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-lg disabled:opacity-50 cursor-pointer"
              >
                Next
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerSave(answers, markedIds);
                  if (currentIndex < questions.length - 1) {
                    setCurrentIndex((prev) => prev + 1);
                  } else {
                    setShowSubmitModal(true);
                  }
                }}
                className="py-2 lg:px-gutter-md lg:py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90 font-label text-label-md lg:text-label-lg cursor-pointer"
              >
                {currentIndex < questions.length - 1 ? 'Save & Next' : 'Finish'}
              </button>
            </div>
          </div>
        </section>

        {/* Right: Question Navigation Palette */}
        <aside className="lg:col-span-3 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md">
          <div className="flex items-center justify-between lg:border-b lg:border-light-outline lg:dark:border-dark-outline lg:pb-gutter-xs">
            <h2 className="font-headline text-headline-sm">Question Palette</h2>
            <span className="font-mono text-mono-sm tabular-nums">
              {answeredCount} / {questions.length}
            </span>
          </div>

          <div className="grid grid-cols-6 lg:grid-cols-5 gap-1.5 lg:gap-gutter-xs">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIndex;
              const isMarked = markedIds.includes(q.id);
              const isAnswered = (answers[q.id] ?? '').trim() !== '';

              let cls =
                'bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant';
              if (isMarked) {
                cls =
                  'bg-light-warning-tint dark:bg-dark-warning-tint text-light-on-warning-tint dark:text-dark-on-warning-tint border border-light-warning/40 dark:border-dark-warning/40';
              } else if (isAnswered) {
                cls =
                  'bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint border border-light-success/40 dark:border-dark-success/40';
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  aria-current={isCurrent ? 'true' : undefined}
                  className={`h-8 lg:h-9 rounded font-mono text-mono-sm tabular-nums cursor-pointer ${cls} ${
                    isCurrent ? 'ring-2 ring-light-accent dark:ring-dark-accent' : ''
                  }`}
                >
                  {q.number}
                </button>
              );
            })}
          </div>

          <div className="pt-gutter-sm border-t border-light-outline dark:border-dark-outline grid grid-cols-2 gap-gutter-xs font-label text-label-sm">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-light-success-tint dark:bg-dark-success-tint border border-light-success/40" />
              <span>Answered ({answeredCount})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-light-warning-tint dark:bg-dark-warning-tint border border-light-warning/40" />
              <span>Review ({reviewCount})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline" />
              <span>Not Visited ({notVisitedCount})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm ring-2 ring-light-accent dark:ring-dark-accent bg-light-surface dark:bg-dark-surface" />
              <span>Current</span>
            </div>
          </div>
        </aside>
      </main>

      {/* Review Answers Summary Modal */}
      <Modal
        isOpen={showReviewModal}
        title="Review Examination Summary"
        subtitle={exam.title}
        onClose={() => setShowReviewModal(false)}
      >
        <div className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-3 gap-gutter-sm">
            <div className="p-gutter-sm rounded bg-light-success-tint dark:bg-dark-success-tint text-center">
              <span className="font-mono text-mono-lg block tabular-nums">
                {answeredCount}
              </span>
              <span className="font-label text-label-sm">Answered</span>
            </div>
            <div className="p-gutter-sm rounded bg-light-warning-tint dark:bg-dark-warning-tint text-center">
              <span className="font-mono text-mono-lg block tabular-nums">
                {reviewCount}
              </span>
              <span className="font-label text-label-sm">Marked Review</span>
            </div>
            <div className="p-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container text-center">
              <span className="font-mono text-mono-lg block tabular-nums">
                {questions.length - answeredCount}
              </span>
              <span className="font-label text-label-sm">Unanswered</span>
            </div>
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Select any marked question below to jump directly before final submission.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {questions
              .filter((q) => markedIds.includes(q.id))
              .map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    const targetIdx = questions.findIndex((item) => item.id === q.id);
                    if (targetIdx >= 0) setCurrentIndex(targetIdx);
                    setShowReviewModal(false);
                  }}
                  className="px-gutter-sm py-1 rounded bg-light-warning-tint dark:bg-dark-warning-tint text-light-on-warning-tint dark:text-dark-on-warning-tint font-mono text-mono-sm cursor-pointer"
                >
                  Q{q.number}
                </button>
              ))}
          </div>
          <div className="flex justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">
            <button
              type="button"
              onClick={() => setShowReviewModal(false)}
              className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-lg cursor-pointer"
            >
              Continue Exam
            </button>
            <button
              type="button"
              onClick={() => {
                setShowReviewModal(false);
                setShowSubmitModal(true);
              }}
              className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg cursor-pointer"
            >
              Submit Examination
            </button>
          </div>
        </div>
      </Modal>

      {/* Final Submit Confirmation Modal */}
      <Modal
        isOpen={showSubmitModal}
        title="Submit Examination?"
        onClose={() => setShowSubmitModal(false)}
      >
        <div className="flex flex-col gap-gutter-md">
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            You have answered{' '}
            <strong className="text-light-on-surface dark:text-dark-on-surface font-mono">
              {answeredCount}
            </strong>{' '}
            of{' '}
            <strong className="text-light-on-surface dark:text-dark-on-surface font-mono">
              {questions.length}
            </strong>{' '}
            questions (
            <strong className="text-light-on-surface dark:text-dark-on-surface font-mono">
              {reviewCount}
            </strong>{' '}
            marked for review). Once submitted, responses cannot be modified.
          </p>
          <div className="flex justify-end gap-gutter-sm pt-gutter-sm border-t border-light-outline dark:border-dark-outline">
            <button
              type="button"
              onClick={() => setShowSubmitModal(false)}
              className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-label text-label-lg cursor-pointer"
            >
              Return to Exam
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleFinalSubmit}
              className="px-gutter-md py-gutter-sm rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error font-label text-label-lg cursor-pointer disabled:opacity-60 inline-flex items-center gap-gutter-xs"
            >
              {submitting && <Spinner size="xs" />}
              <span>{submitting ? 'Submitting...' : 'Confirm Final Submit'}</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
