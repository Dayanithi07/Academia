// Screens that load their own data from the API: they show a spinner while loading, the server's
// message when a request fails, and report the outcome of every action.
import React from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { SectionSpinner } from '../../components/common/Loader';
import { TeacherDashboardPage } from '../teacher/TeacherDashboardPage';
import { TeacherQuestionBankPage } from '../teacher/TeacherQuestionBankPage';
import { HodDuplicatesPage } from '../hod/HodDuplicatesPage';
import { apiKey, useApi } from '../../lib/useApi';
import {
  type ApiBankQuestion,
  type ApiDuplicate,
  type ApiExam,
  type ApiPaper,
  schoolApi,
  toBankItem,
  toDuplicatePair,
  toExamRecord,
  toPaperRecord,
} from '../../services/schoolApi';
import { button } from './ui';

export const LoadError: React.FC<{ error: unknown; onRetry?: () => void }> = ({ error, onRetry }) => (
  <div
    role="alert"
    className="flex flex-wrap items-center gap-gutter-sm rounded-md border border-light-error/40 dark:border-dark-error/40 bg-light-error-tint dark:bg-dark-error-tint text-light-on-error-tint dark:text-dark-on-error-tint p-gutter-md font-body text-body-md"
  >
    <span className="flex-1">⚠ {(error as Error)?.message ?? 'Something went wrong.'}</span>
    {onRetry && (
      <button type="button" className={button} onClick={onRetry}>
        Try again
      </button>
    )}
  </div>
);

export const TeacherDashboardRoute: React.FC = () => {
  const papers = useApi<ApiPaper[]>('/teacher/papers');
  const exams = useApi<ApiExam[]>('/teacher/exams');
  // Script counts for the latest few exams only; they fill in after the dashboard has painted.
  const latest = (exams.data ?? []).slice(0, 8);
  const scripts = useQuery({
    queryKey: ['teacher', 'script-counts', latest.map((e) => e.id)],
    queryFn: () => Promise.all(latest.map((e) => schoolApi.scripts(e.id).catch(() => []))),
    enabled: latest.length > 0,
    placeholderData: keepPreviousData,
  });

  if (papers.isLoading || exams.isLoading) return <SectionSpinner label="Loading your dashboard..." />;
  const failure = papers.error ?? exams.error;
  if (failure) {
    return <LoadError error={failure} onRetry={() => { void papers.refetch(); void exams.refetch(); }} />;
  }

  const paperRecords = (papers.data ?? []).map(toPaperRecord);
  const examRecords = (exams.data ?? []).map((exam, i) => toExamRecord(exam, scripts.data?.[i] ?? []));
  return (
    <TeacherDashboardPage
      papers={paperRecords}
      exams={examRecords}
      uploadedPapersCount={paperRecords.length}
      rejectedPapersCount={paperRecords.filter((p) => p.status === 'Rejected').length}
      publishedExamsCount={examRecords.filter((e) => e.status === 'Published').length}
      pendingScriptsCount={examRecords.reduce((sum, e) => sum + Math.max(e.totalScripts - e.evaluatedCount, 0), 0)}
    />
  );
};

export const TeacherBankRoute: React.FC<{ onToast: (message: string) => void }> = ({ onToast }) => {
  const bank = useApi<ApiBankQuestion[]>('/question-bank');
  if (bank.isLoading) return <SectionSpinner label="Loading the question bank..." />;
  if (bank.error) return <LoadError error={bank.error} onRetry={() => void bank.refetch()} />;
  return (
    <TeacherQuestionBankPage
      questions={(bank.data ?? []).map(toBankItem)}
      onRequestTakedown={async (questionId, reason) => {
        try {
          await schoolApi.requestTakedown(questionId, reason);
          onToast('Takedown request submitted to School Admin');
          return { ok: true };
        } catch (err) {
          return { ok: false, error: (err as Error).message };
        }
      }}
    />
  );
};

export const HodDuplicatesRoute: React.FC<{ onToast: (message: string) => void }> = ({ onToast }) => {
  const queryClient = useQueryClient();
  const duplicates = useApi<ApiDuplicate[]>('/hod/duplicates');
  if (duplicates.isLoading) return <SectionSpinner label="Loading flagged pairs..." />;
  if (duplicates.error) return <LoadError error={duplicates.error} onRetry={() => void duplicates.refetch()} />;
  return (
    <HodDuplicatesPage
      pairs={(duplicates.data ?? []).map(toDuplicatePair).filter((p) => p !== null)}
      onResolvePair={async (pairId, decision, note) => {
        try {
          await schoolApi.resolveDuplicate(pairId, decision, note);
          await queryClient.invalidateQueries({ queryKey: apiKey('/hod/duplicates') });
          onToast(
            decision === 'Retained'
              ? 'Kept both questions in Question Bank'
              : decision === 'Variant'
              ? 'Linked as Variant and kept both in Question Bank'
              : decision === 'Removed'
              ? 'Kept existing question and removed submitted duplicate'
              : decision === 'TeacherReview'
              ? 'Sent to teacher for duplicate check (paper stays Submitted)'
              : 'Pair flagged for resolution'
          );
        } catch (err) {
          onToast((err as Error).message);
        }
      }}
    />
  );
};
