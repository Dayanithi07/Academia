import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { OverlaySpinner } from '../../components/common/Loader';
import { autosave, startExam, submit } from '../../services/liveExam';
import type { StudentAssignedExam } from '../../types/academia';
import { StudentLiveExamPage } from './StudentLiveExamPage';

interface LiveExamRouteProps {
  exams: StudentAssignedExam[];
  isDark: boolean;
  onToggleTheme: () => void;
  onSubmitted: () => Promise<void>;
  onError: (message: string) => void;
}

/** Starts (or resumes) the attempt on the server before showing the paper. */
export const LiveExamRoute: React.FC<LiveExamRouteProps> = ({ exams, isDark, onToggleTheme, onSubmitted, onError }) => {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const [live, setLive] = useState<Awaited<ReturnType<typeof startExam>> | null>(null);
  const exam = exams.find((e) => e.id === examId);

  useEffect(() => {
    if (live) return;
    if (!exam) {
      navigate('/student/exams', { replace: true });
      return;
    }
    startExam(exam)
      .then(setLive)
      .catch((err: Error) => {
        onError(err.message);
        navigate('/student/exams', { replace: true });
      });
  }, [examId]);

  if (!live) {
    return <OverlaySpinner fullScreen label="Loading your paper..." />;
  }

  return (
    <StudentLiveExamPage
      exams={[live.exam]}
      savedAnswersByExam={{ [live.exam.id]: live.answers }}
      savedMarkedByExam={{ [live.exam.id]: live.markedIds }}
      isDark={isDark}
      onToggleTheme={onToggleTheme}
      attemptId={live.attemptId}
      integrity={live.integrity}
      onAutoSubmitted={() => {
        void onSubmitted().then(() => navigate('/student/results', { replace: true }));
      }}
      onAutosaveProgress={async ({ answers, markedIds }) => {
        try {
          await autosave(live.exam.id, live.attemptId, answers, markedIds);
        } catch (err) {
          onError(`Autosave failed: ${(err as Error).message}`);
        }
      }}
      onSubmitExam={async ({ answers }) => {
        try {
          const attempt = await submit(live.exam.id, live.attemptId, answers);
          await onSubmitted();
          return { ok: true, attemptId: attempt.id };
        } catch (err) {
          onError(`Submit failed: ${(err as Error).message}`);
          return { ok: false, attemptId: '' };
        }
      }}
    />
  );
};
