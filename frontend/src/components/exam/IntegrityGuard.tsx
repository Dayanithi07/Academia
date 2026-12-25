import React from 'react';
import { useExamIntegrity } from '../../lib/useExamIntegrity';

interface Props {
  examId: string;
  attemptId: string;
  policy: string;
  maxViolations: number;
  violationCount: number;
  onAutoSubmitted: () => void;
}

/** Fullscreen enforcement overlay and warning banner for a live exam. Renders nothing while all is well. */
export const IntegrityGuard: React.FC<Props> = ({ examId, attemptId, policy, maxViolations, violationCount, onAutoSubmitted }) => {
  const { count, max, outOfFullscreen, notice, returnToFullscreen } = useExamIntegrity({
    examId, attemptId, policy, maxViolations, initialCount: violationCount, onAutoSubmitted,
  });
  const auto = policy === 'auto_submit';
  return (
    <>
      {count > 0 && (
        <div role="alert" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 px-gutter-md py-gutter-sm rounded bg-light-error dark:bg-dark-error text-white font-label text-label-md shadow-lg">
          Warning {Math.min(count, max)} of {max}. {auto ? 'The exam is submitted automatically at the limit.' : 'Your teacher will see this.'}
          {notice && <span className="block font-body text-body-sm opacity-90">{notice}</span>}
        </div>
      )}
      {outOfFullscreen && (
        <div role="dialog" aria-modal="true" aria-label="Return to fullscreen" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-gutter-md bg-black/85 text-white p-gutter-lg text-center">
          <p className="font-headline text-headline-md">Return to fullscreen to continue</p>
          <p className="font-body text-body-md max-w-md">The exam stays hidden and the timer keeps running until you return. Leaving fullscreen is recorded.</p>
          <button type="button" onClick={() => void returnToFullscreen()} className="px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg cursor-pointer">
            Return to fullscreen
          </button>
        </div>
      )}
    </>
  );
};
