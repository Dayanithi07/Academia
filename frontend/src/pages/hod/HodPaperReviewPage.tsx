import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Moon, Sun } from 'lucide-react';
import type { HodSubmission } from '../../types/academia';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
import { CustomSelect } from '../../components/common/CustomSelect';
import { Spinner } from '../../components/common/Loader';

interface HodPaperReviewPageProps {
  submissions: HodSubmission[];
  isDark: boolean;
  onToggleTheme: () => void;
  onApprovePaper: (submissionId: string) => Promise<void>;
  onRejectPaper: (
    submissionId: string,
    feedback: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onFlagQuestion: (
    submissionId: string,
    questionId: string,
    reason: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

export const HodPaperReviewPage: React.FC<HodPaperReviewPageProps> = ({
  submissions,
  isDark,
  onToggleTheme,
  onApprovePaper,
  onRejectPaper,
  onFlagQuestion,
}) => {
  const navigate = useNavigate();
  const { paperId } = useParams<{ paperId: string }>();

  const submission =
    submissions.find((s) => s.id === paperId) ?? submissions[0];

  const initialPage = submission?.pages.find((p) => p.pageNumber === 2)
    ? 2
    : submission?.pages[0]?.pageNumber ?? 1;

  const [activePage, setActivePage] = useState<number>(initialPage);
  const [selectedQuestionId, setSelectedQuestionId] = useState<string>(
    submission?.questions.find((q) => q.pageNumber === initialPage)?.id ??
      submission?.questions[0]?.id ??
      ''
  );
  const [showAllQuestions, setShowAllQuestions] = useState(false);

  const [showRejectBox, setShowRejectBox] = useState(true);
  const [feedback, setFeedback] = useState(
    'Q7 marks and chapter tag need correction before publishing to Approved Question Bank.'
  );
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [flagModalOpen, setFlagModalOpen] = useState(false);
  const [flagTargetQId, setFlagTargetQId] = useState('');
  const [flagReason, setFlagReason] = useState('');
  const [flagError, setFlagError] = useState<string | null>(null);

  useEffect(() => {
    if (!submission) return;
    const nextInitialPage = submission.pages.find((p) => p.pageNumber === 2)
      ? 2
      : submission.pages[0]?.pageNumber ?? 1;
    setActivePage(nextInitialPage);
    setSelectedQuestionId(
      submission.questions.find((q) => q.pageNumber === nextInitialPage)?.id ??
        submission.questions[0]?.id ??
        ''
    );
    setFeedback(
      submission.rejectionFeedback ??
        'Q7 marks and chapter tag need correction before publishing to Approved Question Bank.'
    );
    setFeedbackError(null);
  }, [submission?.id]);

  if (!submission) {
    return (
      <div className="min-h-screen bg-light-surface dark:bg-dark-surface flex flex-col items-center justify-center gap-gutter-md p-gutter-lg">
        <p className="font-title text-title-lg">Paper submission not found.</p>
        <button
          type="button"
          onClick={() => navigate('/hod')}
          className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
        >
          Return to Dashboard
        </button>
      </div>
    );
  }

  const currentPageData =
    submission.pages.find((p) => p.pageNumber === activePage) ??
    submission.pages[0];

  const activeQuestion =
    submission.questions.find((q) => q.id === selectedQuestionId) ??
    submission.questions.find((q) => q.pageNumber === activePage) ??
    submission.questions[0];

  const displayedQuestions = useMemo(() => {
    if (showAllQuestions) return submission.questions;
    const onPage = submission.questions.filter((q) => q.pageNumber === activePage);
    return onPage.length > 0 ? onPage : submission.questions;
  }, [submission.questions, activePage, showAllQuestions]);

  const handlePageSelect = (pageNumber: number) => {
    setActivePage(pageNumber);
    const firstOnPage = submission.questions.find(
      (q) => q.pageNumber === pageNumber
    );
    if (firstOnPage) {
      setSelectedQuestionId(firstOnPage.id);
    }
  };

  const handleApprove = async () => {
    setSubmitting(true);
    await onApprovePaper(submission.id);
    setSubmitting(false);
    navigate('/hod/submissions');
  };

  const handleConfirmReject = async () => {
    setSubmitting(true);
    const res = await onRejectPaper(submission.id, feedback);
    setSubmitting(false);
    if (!res.ok) {
      setFeedbackError(res.error ?? 'Feedback is required.');
      return;
    }
    setFeedbackError(null);
    navigate('/hod/submissions');
  };

  const handleOpenFlagModal = () => {
    setFlagTargetQId(activeQuestion?.id ?? submission.questions[0]?.id ?? '');
    setFlagReason('');
    setFlagError(null);
    setFlagModalOpen(true);
  };

  const handleFlagSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flagTargetQId) return;
    setSubmitting(true);
    const res = await onFlagQuestion(submission.id, flagTargetQId, flagReason);
    setSubmitting(false);
    if (!res.ok) {
      setFlagError(res.error ?? 'Enter a reason.');
      return;
    }
    setFlagModalOpen(false);
  };

  return (
    <div className="min-h-screen w-full flex flex-col bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface">
      {/* Desktop Focused Review Header */}
      <header className="hidden lg:flex h-16 px-gutter-lg border-b border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface items-center justify-between gap-gutter-md sticky top-0 z-20">
        <div className="flex items-center gap-gutter-md min-w-0">
          <button
            type="button"
            onClick={() => navigate('/hod')}
            className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1.5 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Return to Dashboard</span>
          </button>

          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-gutter-sm">
              <h1 className="font-headline text-headline-sm truncate">
                {submission.reviewTitle}
              </h1>
              <StatusBadge label={submission.status} />
            </div>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
              Uploaded by {submission.uploadedBy} · {submission.schoolName}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-gutter-sm shrink-0">
          <button
            type="button"
            onClick={handleOpenFlagModal}
            className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-md whitespace-nowrap cursor-pointer"
          >
            Flag Question
          </button>
          <button
            type="button"
            onClick={() => setShowRejectBox(true)}
            className="px-gutter-md py-gutter-sm rounded bg-light-error-tint dark:bg-dark-error-tint text-light-on-error-tint dark:text-dark-on-error-tint border border-light-error/40 dark:border-dark-error/40 font-label text-label-md whitespace-nowrap cursor-pointer"
          >
            Reject with Feedback
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleApprove}
            className="inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-success dark:bg-dark-success text-light-on-success dark:text-dark-on-success font-label text-label-md whitespace-nowrap hover:opacity-90 disabled:opacity-60 cursor-pointer"
          >
            {submitting && <Spinner size="xs" />}
            <span>Approve Paper</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline cursor-pointer"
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
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/hod')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Dashboard</span>
          </button>
          <div className="flex items-center gap-gutter-xs">
            <StatusBadge label={submission.status} />
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center justify-center w-8 h-8 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
        <h1 className="font-headline text-headline-sm">{submission.reviewTitle}</h1>
        <div className="grid grid-cols-2 gap-gutter-xs">
          <button
            type="button"
            onClick={() => setShowRejectBox(true)}
            className="px-gutter-sm py-1.5 rounded bg-light-error-tint dark:bg-dark-error-tint text-light-on-error-tint dark:text-dark-on-error-tint border border-light-error dark:border-dark-error font-label text-label-md cursor-pointer"
          >
            Reject
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleApprove}
            className="inline-flex items-center justify-center gap-2 px-gutter-sm py-1.5 rounded bg-light-success dark:bg-dark-success text-light-on-success dark:text-dark-on-success font-label text-label-md disabled:opacity-60 cursor-pointer"
          >
            {submitting && <Spinner size="xs" />}
            <span>Approve Paper</span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="p-gutter-md lg:p-gutter-lg grid grid-cols-1 lg:grid-cols-12 gap-gutter-md lg:gap-gutter-lg items-start">
        {/* Left: Original PDF / Scan Viewer */}
        <section className="lg:col-span-5 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-sm lg:p-gutter-md flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="font-headline text-headline-sm hidden lg:inline">
              Original PDF / Scan Viewer
            </span>
            <span className="lg:hidden font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Original PDF Scan
            </span>
            <span className="font-mono text-mono-sm text-light-accent dark:text-dark-accent">
              Source: Page {activePage}, {activeQuestion?.label ?? 'Q4'}
            </span>
          </div>

          <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-sm lg:p-gutter-md flex flex-col gap-gutter-md lg:min-h-[420px]">
            <div className="hidden lg:flex items-center justify-between pb-gutter-xs border-b border-light-outline dark:border-dark-outline font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span>{submission.pdfFilename}</span>
              <span>
                Page {activePage} / {submission.totalPages}
              </span>
            </div>

            {currentPageData && (
              <>
                <p className="hidden lg:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {currentPageData.sectionTitle}
                </p>

                <div className="flex flex-col gap-gutter-sm">
                  {currentPageData.snippets.map((snippet) => {
                    const matchedQ = submission.questions.find(
                      (q) => q.label === snippet.questionLabel
                    );
                    const isHighlighted =
                      activeQuestion?.label === snippet.questionLabel;

                    return (
                      <button
                        key={snippet.questionLabel}
                        type="button"
                        onClick={() => {
                          if (matchedQ) setSelectedQuestionId(matchedQ.id);
                        }}
                        className={`text-left rounded p-gutter-sm font-body text-body-sm transition-colors cursor-pointer ${
                          isHighlighted
                            ? 'border border-light-accent dark:border-dark-accent bg-light-accent-tint/40 dark:bg-dark-accent-tint/40'
                            : 'border border-transparent hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        }`}
                      >
                        <strong className="text-light-on-surface dark:text-dark-on-surface">
                          {snippet.questionLabel}.
                        </strong>{' '}
                        {snippet.text}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Page Selector */}
          <div className="flex items-center justify-between gap-2 pt-gutter-xs">
            <div className="flex flex-wrap items-center gap-gutter-xs">
              {submission.pages.map((p) => {
                const isSelected = p.pageNumber === activePage;
                return (
                  <button
                    key={p.pageNumber}
                    type="button"
                    onClick={() => handlePageSelect(p.pageNumber)}
                    className={`px-gutter-sm py-1 rounded font-mono text-mono-sm border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-light-primary dark:border-dark-primary'
                        : 'bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover'
                    }`}
                  >
                    Pg {p.pageNumber}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setShowAllQuestions((prev) => !prev)}
              className="font-label text-label-md text-light-accent dark:text-dark-accent hover:underline cursor-pointer"
            >
              {showAllQuestions ? `Page ${activePage} Only` : 'View All Qs'}
            </button>
          </div>
        </section>

        {/* Right: Extracted Question Cards & Rejection Feedback */}
        <section className="lg:col-span-7 flex flex-col gap-gutter-md">
          {displayedQuestions.map((q) => {
            const isSelected = q.id === selectedQuestionId;
            return (
              <article
                key={q.id}
                onClick={() => {
                  setSelectedQuestionId(q.id);
                  setActivePage(q.pageNumber);
                }}
                className={`bg-light-surface-container dark:bg-dark-surface-container rounded-md p-gutter-md flex flex-col gap-gutter-xs border transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-light-accent dark:border-dark-accent'
                    : 'border-light-outline dark:border-dark-outline'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-gutter-sm">
                    <span className="font-mono text-mono-md">
                      {q.label} · {q.marks} Marks
                    </span>
                    <StatusBadge
                      label={`${q.confidence}% AI Confidence`}
                      tone="success"
                      mono
                    />
                  </div>
                  <div className="flex items-center gap-gutter-xs">
                    {q.flagged && <StatusBadge label="Flagged" tone="error" />}
                    {q.potentialDuplicate && (
                      <StatusBadge label="Potential Duplicate" tone="warning" />
                    )}
                  </div>
                </div>

                <p className="font-body text-body-sm lg:text-body-md pt-1">
                  {q.stem}
                </p>

                {q.flagged && q.flagReason && (
                  <p className="font-body text-body-sm text-light-error dark:text-dark-error">
                    Flag note: {q.flagReason}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-2">
                  <StatusBadge label={q.subject} tone="accent" />
                  <StatusBadge label={q.chapter} tone="neutral" bordered />
                  <StatusBadge label={q.topic} tone="neutral" bordered />
                  <StatusBadge label={q.difficulty} tone="neutral" bordered />
                </div>
              </article>
            );
          })}

          {showRejectBox && (
            <section className="bg-light-error-tint dark:bg-dark-error-tint border border-light-error/40 dark:border-dark-error/40 rounded-md p-gutter-md flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-headline text-headline-sm text-light-on-error-tint dark:text-dark-on-error-tint">
                  Reject with Feedback
                </span>
                <span className="hidden sm:inline font-body text-body-sm text-light-on-error-tint/80 dark:text-dark-on-error-tint/80">
                  Returns paper to teacher for correction
                </span>
              </div>

              <textarea
                rows={2}
                aria-label="Rejection feedback"
                value={feedback}
                onChange={(e) => {
                  setFeedback(e.target.value);
                  if (feedbackError) setFeedbackError(null);
                }}
                placeholder="Describe question marks, chapter tag, or scan corrections needed..."
                className="w-full rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-error"
              />

              {feedbackError && (
                <p
                  role="alert"
                  className="font-body text-body-sm text-light-error dark:text-dark-error"
                >
                  {feedbackError}
                </p>
              )}

              <div className="flex items-center justify-end gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setShowRejectBox(false)}
                  className="hidden sm:inline-flex px-gutter-md py-1.5 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmReject}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-gutter-md py-1.5 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error font-label text-label-md hover:opacity-90 disabled:opacity-60 cursor-pointer"
                >
                  {submitting && <Spinner size="xs" />}
                  <span>Confirm Rejection</span>
                </button>
              </div>
            </section>
          )}
        </section>
      </main>

      <Modal
        isOpen={flagModalOpen}
        title="Flag Extracted Question"
        subtitle="Attach an editorial or OCR correction note for the teacher"
        onClose={() => setFlagModalOpen(false)}
      >
        <form onSubmit={handleFlagSubmit} className="flex flex-col gap-gutter-md">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-md">Question</span>
            <CustomSelect
              ariaLabel="Question"
              value={flagTargetQId}
              onChange={setFlagTargetQId}
              options={submission.questions.map((q) => ({
                value: q.id,
                label: `${q.label} · ${q.chapter} (${q.marks}M)`,
              }))}
            />
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md">Correction Note</span>
            <textarea
              rows={3}
              value={flagReason}
              onChange={(e) => {
                setFlagReason(e.target.value);
                if (flagError) setFlagError(null);
              }}
              placeholder="e.g., Marks allocation should be 5M instead of 3M; verify equation subscript."
              className="rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-gutter-sm py-gutter-sm font-body text-body-sm"
            />
          </label>

          {flagError && (
            <p className="font-body text-body-sm text-light-error dark:text-dark-error">
              {flagError}
            </p>
          )}

          <div className="flex justify-end gap-gutter-sm">
            <button
              type="button"
              onClick={() => setFlagModalOpen(false)}
              className="px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Spinner size="xs" />}
              <span>Save Flag</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
