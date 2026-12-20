// Student exam and teacher publish flows, backed by the real API.
import { apiRequest } from './apiClient';
import type { StudentAssignedExam, StudentAttemptRecord } from '../types/academia';

const KEYS = ['A', 'B', 'C', 'D'] as const;
const toKey = (index: string) => KEYS[Number(index)] ?? index;
const toIndex = (key: string) => {
  const i = KEYS.indexOf(key as (typeof KEYS)[number]);
  return i < 0 ? key : String(i);
};
const mapValues = (answers: Record<string, string>, fn: (v: string) => string) =>
  Object.fromEntries(Object.entries(answers).map(([id, v]) => [id, fn(v)]));

interface ApiExam {
  id: string; title: string; subject: string; class_level: 10 | 12;
  duration_minutes: number; total_marks: number; status: string;
}
interface ApiAttempt {
  id: string; exam_id: string; started_at: string; submitted_at: string | null;
  score: number | null; max_score: number; status: string;
}
interface ApiReview {
  question_id: string; chapter: string; topic: string; marks: number;
  awarded: number; correct: boolean; explanation: string;
}

export async function loadStudentData() {
  const [exams, attempts] = await Promise.all([
    apiRequest<ApiExam[]>('/student/exams'),
    apiRequest<ApiAttempt[]>('/student/results'),
  ]);
  const done = attempts.filter((a) => a.status !== 'In Progress');

  const studentExams: StudentAssignedExam[] = exams.map((e) => {
    const attempt = done.find((a) => a.exam_id === e.id);
    return {
      id: e.id,
      title: e.title,
      subject: e.subject,
      classLevel: e.class_level,
      board: 'CBSE',
      status: attempt ? 'Submitted' : e.status === 'Live' ? 'Live Now' : 'Upcoming',
      dueLabel: attempt ? 'Submitted' : e.status === 'Live' ? 'Available now' : 'Not yet open',
      totalMarks: e.total_marks,
      durationMinutes: e.duration_minutes,
      questionCount: e.total_marks,
      attemptId: attempt?.id,
      scoreSummary: attempt ? `${attempt.score ?? 0} / ${attempt.max_score}` : undefined,
      questions: [],
    };
  });

  const studentAttempts: StudentAttemptRecord[] = await Promise.all(
    done.map(async (a) => {
      const exam = exams.find((e) => e.id === a.exam_id);
      const reviews = await apiRequest<ApiReview[]>(`/student/results/${a.id}/review`);
      const chapters = [...new Set(reviews.map((r) => r.chapter))];
      const submitted = new Date(a.submitted_at ?? a.started_at);
      return {
        id: a.id,
        examId: a.exam_id,
        title: exam?.title ?? 'Examination',
        shortTitle: exam?.title ?? 'Examination',
        subject: exam?.subject ?? '',
        submittedAt: submitted.toLocaleString(),
        timeTakenMinutes: Math.max(1, Math.round((submitted.getTime() - new Date(a.started_at).getTime()) / 60000)),
        totalScore: a.score ?? 0,
        maxScore: a.max_score,
        objectiveScore: a.score ?? 0,
        objectiveMax: a.max_score,
        subjectiveScore: 0,
        subjectiveMax: 0,
        chapterBreakdown: chapters.map((chapter) => {
          const rows = reviews.filter((r) => r.chapter === chapter);
          const max = rows.reduce((s, r) => s + r.marks, 0);
          const percent = Math.round((rows.reduce((s, r) => s + r.awarded, 0) / Math.max(1, max)) * 100);
          return { chapter, percent, isWeak: percent < 50 };
        }),
        questionReviews: reviews.map((r, i) => ({
          id: r.question_id,
          label: `Q${i + 1}`,
          topic: r.topic,
          marksAwarded: r.awarded,
          maxMarks: r.marks,
          status: r.correct ? 'Correct' : 'Incorrect',
          solution: r.explanation,
        })),
      };
    })
  );

  const overallAccuracy = studentAttempts.length
    ? Math.round(
        (studentAttempts.reduce((s, a) => s + a.totalScore / Math.max(1, a.maxScore), 0) / studentAttempts.length) * 100
      )
    : 0;

  return { studentExams, studentAttempts, studentOverallAccuracy: overallAccuracy, studentTotalAttempts: studentAttempts.length };
}

export async function startExam(exam: StudentAssignedExam) {
  const data = await apiRequest<{
    attempt_id: string;
    server_deadline: string;
    questions: { id: string; stem: string; marks: number; options: string[] | null }[];
    saved_answers: Record<string, string>;
    saved_marked_ids: string[];
  }>(`/student/exams/${exam.id}/start`, { method: 'POST' });

  return {
    attemptId: data.attempt_id,
    answers: mapValues(data.saved_answers, toKey),
    markedIds: data.saved_marked_ids,
    exam: {
      ...exam,
      // The server's deadline wins over the nominal duration (matters on resume).
      durationMinutes: Math.max(1, Math.floor((new Date(data.server_deadline).getTime() - Date.now()) / 60000)),
      questionCount: data.questions.length,
      questions: data.questions.map((q, i) => ({
        id: q.id,
        number: i + 1,
        marks: q.marks,
        type: q.options?.length ? ('MCQ' as const) : ('Subjective' as const),
        stem: q.stem,
        options: q.options?.map((text, k) => ({ key: KEYS[k], text })),
        topic: '',
        chapter: '',
        solution: '',
      })),
    } satisfies StudentAssignedExam,
  };
}

export function autosave(examId: string, attemptId: string, answers: Record<string, string>, markedIds: string[]) {
  return apiRequest(`/student/exams/${examId}/autosave`, {
    method: 'PUT',
    body: JSON.stringify({ attempt_id: attemptId, answers: mapValues(answers, toIndex), marked_ids: markedIds }),
  });
}

export function submit(examId: string, attemptId: string, answers: Record<string, string>) {
  return apiRequest<{ id: string }>(`/student/exams/${examId}/submit`, {
    method: 'POST',
    body: JSON.stringify({ attempt_id: attemptId, idempotency_key: `submit-${attemptId}`, answers: mapValues(answers, toIndex) }),
  });
}

export function publishExam(input: {
  title: string; classLevel: 10 | 12; subject: string; totalMarks: number; durationMinutes: number;
}) {
  return apiRequest<{ id: string }>('/teacher/exams', {
    method: 'POST',
    body: JSON.stringify({
      title: input.title,
      class_level: input.classLevel,
      subject: input.subject,
      total_marks: input.totalMarks,
      duration_minutes: input.durationMinutes,
      publish: true,
    }),
  });
}
