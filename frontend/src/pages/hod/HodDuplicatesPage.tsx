import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Info } from 'lucide-react';
import { useSessionState } from '../../lib/useSessionState';
import type { DuplicatePair } from '../../types/academia';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
import { Spinner } from '../../components/common/Loader';
import { formatMathText } from '../../utils/mathText';

interface HodDuplicatesPageProps {
  pairs: DuplicatePair[];
  onResolvePair: (
    pairId: string,
    decision: 'Retained' | 'Flagged' | 'TeacherReview' | 'Removed' | 'Variant',
    note?: string
  ) => Promise<void>;
}

export const HodDuplicatesPage: React.FC<HodDuplicatesPageProps> = ({
  pairs,
  onResolvePair,
}) => {
  const pendingPairs = pairs.filter((p) => p.status === 'Pending' || p.status === 'TeacherKept');
  const [activeIndex, setActiveIndex] = useSessionState('hod_duplicates.activeIndex', 0);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [hodNote, setHodNote] = useSessionState('hod_duplicates.hodNote', '');
  const [submitting, setSubmitting] = useState(false);

  const safeIndex =
    pendingPairs.length > 0 ? Math.min(activeIndex, pendingPairs.length - 1) : 0;
  const currentPair = pendingPairs[safeIndex];

  const handleDecision = async (decision: 'Retained' | 'Flagged' | 'TeacherReview' | 'Removed' | 'Variant') => {
    if (!currentPair) return;
    setSubmitting(true);
    await onResolvePair(currentPair.id, decision, hodNote);
    setHodNote('');
    setSubmitting(false);
    if (safeIndex >= pendingPairs.length - 1) {
      setActiveIndex(0);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
      {/* Desktop Header */}
      <div className="hidden lg:flex items-center justify-between gap-gutter-md">
        <h1 className="font-headline text-headline-lg">
          Semantic Duplicate Review ({pendingPairs.length} Flagged Pairs)
        </h1>
      </div>

      {/* Info Banner */}
      <div className="flex items-center gap-gutter-sm px-gutter-sm lg:px-gutter-md py-gutter-xs lg:py-gutter-sm rounded bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint border border-light-outline dark:border-dark-outline">
        <Info className="hidden lg:block w-[18px] h-[18px] shrink-0" aria-hidden="true" />
        <span className="font-body text-body-sm">
          AI flags potential duplicates using semantic similarity.
          Questions are never automatically deleted.
        </span>
      </div>

      {!currentPair ? (
        <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-xl flex flex-col items-center justify-center gap-gutter-md text-center">
          <StatusBadge label="All Pairs Reviewed" tone="success" />
          <h2 className="font-headline text-headline-md">
            Semantic duplicate queue is clear
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
            All flagged duplicate pairs have been reviewed. Retained questions remain
            in the bank and flagged items were routed for teacher resolution.
          </p>
        </section>
      ) : (
        <section className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded-md p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md">
          {/* Desktop Card Header */}
          <header className="hidden lg:flex items-center justify-between border-b border-light-outline dark:border-dark-outline pb-gutter-sm gap-gutter-md">
            <div className="flex items-center gap-gutter-sm flex-wrap">
              <StatusBadge label={currentPair.matchLabel} tone="warning" mono />
              <span className="font-label text-label-lg">
                {currentPair.classSubjectLabel}
              </span>
            </div>
            <div className="flex items-center gap-gutter-sm shrink-0">
              <button
                type="button"
                aria-label="Previous pair"
                onClick={() =>
                  setActiveIndex((prev) =>
                    prev === 0 ? pendingPairs.length - 1 : prev - 1
                  )
                }
                className="w-7 h-7 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline flex items-center justify-center hover:bg-light-surface-container-hover cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                Pair {safeIndex + 1} of {pendingPairs.length}
              </span>
              <button
                type="button"
                aria-label="Next pair"
                onClick={() =>
                  setActiveIndex((prev) => (prev + 1) % pendingPairs.length)
                }
                className="w-7 h-7 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline flex items-center justify-center hover:bg-light-surface-container-hover cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Mobile Card Header */}
          <header className="lg:hidden flex items-center justify-between gap-2">
            <StatusBadge
              label={`${currentPair.similarityPercent}% Match`}
              tone="warning"
              mono
            />
            <span className="font-label text-label-md truncate">
              {currentPair.classSubjectLabel.split(' · ')[0]}
            </span>
          </header>

          {/* 2-Column Side-by-Side Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-sm lg:gap-gutter-md items-stretch">
            <article className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-sm lg:p-gutter-md flex flex-col justify-between gap-gutter-xs lg:gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-mono-sm text-light-success dark:text-dark-success">
                    Existing Approved {currentPair.existingId}
                    <span className="lg:hidden"> · {currentPair.existingMarks}M</span>
                  </span>
                  <span className="hidden lg:inline px-2 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm">
                    {currentPair.existingMarks}M
                  </span>
                </div>
                <p className="font-body text-body-sm lg:text-body-md pt-1">
                  {formatMathText(currentPair.existingStem)}
                </p>
              </div>
              <span className="hidden lg:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant border-t border-light-outline dark:border-dark-outline pt-2">
                {currentPair.existingSource}
              </span>
            </article>

            <article className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded p-gutter-sm lg:p-gutter-md flex flex-col justify-between gap-gutter-xs lg:gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-mono-sm text-light-accent dark:text-dark-accent">
                    Newly Submitted {currentPair.submittedId}
                    <span className="lg:hidden"> · {currentPair.submittedMarks}M</span>
                  </span>
                  <span className="hidden lg:inline px-2 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline font-mono text-mono-sm">
                    {currentPair.submittedMarks}M
                  </span>
                </div>
                <p className="font-body text-body-sm lg:text-body-md pt-1">
                  {formatMathText(currentPair.submittedStem)}
                </p>
              </div>
              <span className="hidden lg:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant border-t border-light-outline dark:border-dark-outline pt-2">
                {currentPair.submittedUploader}
              </span>
            </article>
          </div>

          {/* Teacher Note (if TeacherKept) + Optional HOD Note */}
          {currentPair.status === 'TeacherKept' && currentPair.teacherNote && (
            <div className="rounded border border-light-accent/40 dark:border-dark-accent/40 bg-light-accent-tint/40 dark:bg-dark-accent-tint/30 p-gutter-sm">
              <span className="font-label text-label-sm block">Teacher&apos;s Note for Keeping Question:</span>
              <p className="font-body text-body-sm">{currentPair.teacherNote}</p>
            </div>
          )}

          <input
            type="text"
            value={hodNote}
            onChange={(e) => setHodNote(e.target.value)}
            placeholder="Optional note for teacher (if sending to check)..."
            className="w-full px-3 py-2 rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface font-body text-body-sm"
          />

          {/* Desktop Footer Actions */}
          <footer className="hidden lg:flex items-center justify-between pt-gutter-sm border-t border-light-outline dark:border-dark-outline">
            <button
              type="button"
              onClick={() => setInspectOpen(true)}
              className="px-gutter-md py-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover font-label text-label-lg cursor-pointer"
            >
              Inspect Similar Questions
            </button>
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleDecision('Retained')}
                className="inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint border border-light-success dark:border-dark-success font-label text-label-lg hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                {submitting && <Spinner size="xs" />}
                <span>Keep Both (Not Duplicate)</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleDecision('Variant')}
                className="inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint border border-light-accent dark:border-dark-accent font-label text-label-lg hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                {submitting && <Spinner size="xs" />}
                <span>Mark as Variant (Keep Both)</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleDecision('Removed')}
                className="inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error font-label text-label-lg hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                {submitting && <Spinner size="xs" />}
                <span>Keep Only One</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleDecision('TeacherReview')}
                className="inline-flex items-center justify-center gap-2 px-gutter-md py-gutter-sm rounded bg-light-warning-tint dark:bg-dark-warning-tint text-light-on-warning-tint dark:text-dark-on-warning-tint border border-light-warning dark:border-dark-warning font-label text-label-lg hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                {submitting && <Spinner size="xs" />}
                <span>Send to Teacher to Check</span>
              </button>
            </div>
          </footer>

          {/* Mobile Action Stack */}
          <div className="lg:hidden flex flex-col gap-gutter-xs pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleDecision('Retained')}
              className="w-full inline-flex items-center justify-center gap-2 py-gutter-sm rounded bg-light-success-tint dark:bg-dark-success-tint text-light-on-success-tint dark:text-dark-on-success-tint border border-light-success dark:border-dark-success font-label text-label-md disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Spinner size="xs" />}
              <span>Keep Both (Not Duplicate)</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleDecision('Variant')}
              className="w-full inline-flex items-center justify-center gap-2 py-gutter-sm rounded bg-light-accent-tint dark:bg-dark-accent-tint text-light-on-accent-tint dark:text-dark-on-accent-tint border border-light-accent dark:border-dark-accent font-label text-label-md disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Spinner size="xs" />}
              <span>Mark as Variant (Keep Both)</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleDecision('Removed')}
              className="w-full inline-flex items-center justify-center gap-2 py-gutter-sm rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error font-label text-label-md disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Spinner size="xs" />}
              <span>Keep Only One</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleDecision('TeacherReview')}
              className="w-full inline-flex items-center justify-center gap-2 py-gutter-sm rounded bg-light-warning-tint dark:bg-dark-warning-tint text-light-on-warning-tint dark:text-dark-on-warning-tint border border-light-warning dark:border-dark-warning font-label text-label-md disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Spinner size="xs" />}
              <span>Send to Teacher to Check</span>
            </button>
          </div>
        </section>
      )}

      <Modal
        isOpen={inspectOpen && Boolean(currentPair)}
        title="Similar Vector Matches"
        subtitle={
          currentPair
            ? `${currentPair.classSubjectLabel} · Cosine similarity neighbors`
            : ''
        }
        onClose={() => setInspectOpen(false)}
      >
        {currentPair && (
          <div className="flex flex-col gap-gutter-sm">
            {currentPair.relatedQuestions.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No additional neighbors above 82% cosine similarity were indexed
                for this topic.
              </p>
            ) : (
              currentPair.relatedQuestions.map((rel) => (
                <div
                  key={rel.id}
                  className="bg-light-surface-container dark:bg-dark-surface-container border border-light-outline dark:border-dark-outline rounded p-gutter-sm flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-mono-sm text-light-accent dark:text-dark-accent">
                      {rel.id} · {rel.source}
                    </span>
                    <StatusBadge
                      label={`${rel.similarity}% Match`}
                      tone="accent"
                      mono
                    />
                  </div>
                  <p className="font-body text-body-sm">{formatMathText(rel.stem)}</p>
                </div>
              ))
            )}
            <div className="flex justify-end pt-gutter-xs">
              <button
                type="button"
                onClick={() => setInspectOpen(false)}
                className="px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
