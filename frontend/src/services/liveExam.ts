// Student exam flow, backed by the real API.
import { apiRequest } from './apiClient';
import type {
  StudentAiRecommendation,
  StudentAssignedExam,
  StudentAttemptRecord,
  StudentSubjectMastery,
  StudentWeakTopic,
} from '../types/academia';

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
  opens_at?: string | null; closes_at?: string | null;
}
const fmtTime = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const windowLabel = (e: ApiExam) => {
  if (e.status === 'Live') return e.closes_at ? `Open until ${fmtTime(e.closes_at)}` : 'Available now';
  if (e.status === 'Scheduled' && e.opens_at) return `Opens ${fmtTime(e.opens_at)}`;
  return e.status === 'Completed' ? 'Closed' : 'Not yet open';
};

interface ApiAttempt {
  id: string; exam_id: string; started_at: string; submitted_at: string | null;
  score: number | null; max_score: number; status: string;
  remarks?: string | null;
  student_confirmed?: boolean;
  appeal_status?: 'None' | 'Appealed' | 'Resolved' | 'Confirmed';
  appeal_question_ids?: string[] | null;
  appeal_reason?: string | null;
}
interface ApiReview {
  question_id: string; stem?: string; kind?: 'mcq' | 'short' | 'detailed'; attempted?: boolean;
  chapter: string; topic: string; marks: number;
  awarded: number; correct: boolean; teacher_remark?: string; explanation: string;
}

export interface ApiPerformance {
  total_attempts: number;
  overall_accuracy_percent: number;
}
export interface ApiRecommendation {
  question_id: string;
  subject: string;
  chapter: string;
  topic: string;
  marks: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  rank: number;
  reason: string;
}

export function mapApiRecommendations(
  rawRecommendations: ApiRecommendation[],
  overallAccuracy: number
): StudentAiRecommendation[] {
  const seenTopicKeys = new Set<string>();
  const uniqueRecommendations = rawRecommendations.filter((r) => {
    const key = `${r.subject}::${r.chapter}::${r.topic || r.chapter}`.toLowerCase();
    if (seenTopicKeys.has(key)) return false;
    seenTopicKeys.add(key);
    return true;
  });

  return uniqueRecommendations.map((r, idx) => ({
    id: r.question_id,
    priorityRank: idx + 1,
    subject: r.subject,
    chapter: r.chapter,
    topic: r.topic || r.chapter,
    difficulty: r.difficulty,
    marksSet: r.marks,
    accuracyPercent: overallAccuracy,
    boardWeightagePercent: 10,
    reasonText: r.reason || 'Recommended based on your curriculum and recent attempts.',
    historyDetail: `Subject: ${r.subject} · Chapter: ${r.chapter} · Marks: ${r.marks}`,
    approvedQuestionsCount: 1,
    tagLabel: idx === 0 ? 'Top Priority' : r.difficulty,
    tagTone: idx === 0 ? 'warning' : 'accent',
  }));
}

export async function loadStudentData() {
  const [exams, attempts, performance, rawRecommendations] = await Promise.all([
    apiRequest<ApiExam[]>('/student/exams'),
    apiRequest<ApiAttempt[]>('/student/results'),
    apiRequest<ApiPerformance>('/student/performance').catch(() => null),
    apiRequest<ApiRecommendation[]>('/student/recommendations').catch(() => []),
  ]);
  const done = attempts.filter((a) => a.status !== 'In Progress');

  const studentExams: StudentAssignedExam[] = exams.map((e) => {
    const attempt = done.find((a) => a.exam_id === e.id);
    const rawMins = attempt
      ? Math.max(
          1,
          Math.round(
            (new Date(attempt.submitted_at ?? attempt.started_at).getTime() -
              new Date(attempt.started_at).getTime()) /
              60000
          )
        )
      : undefined;
    const timeTakenMinutes =
      rawMins !== undefined ? Math.min(e.duration_minutes, rawMins) : undefined;
    return {
      id: e.id,
      title: e.title,
      subject: e.subject,
      classLevel: e.class_level,
      board: 'CBSE',
      status: attempt ? 'Submitted' : e.status === 'Live' ? 'Live Now' : 'Upcoming',
      dueLabel: attempt ? 'Submitted' : windowLabel(e),
      totalMarks: e.total_marks,
      durationMinutes: e.duration_minutes,
      questionCount: e.total_marks,
      attemptId: attempt?.id,
      timeTakenMinutes,
      scoreSummary: attempt
        ? attempt.status === 'Evaluated'
          ? `${attempt.score ?? 0} / ${attempt.max_score}`
          : 'Pending evaluation'
        : undefined,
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
        submittedAt: submitted.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }),
        submittedAtIso: a.submitted_at ?? a.started_at,
        status: a.status === 'Evaluated' ? 'Evaluated' : 'Submitted',
        studentConfirmed: Boolean(a.student_confirmed),
        appealStatus: a.appeal_status ?? 'None',
        appealQuestionIds: a.appeal_question_ids ?? [],
        appealReason: a.appeal_reason ?? '',
        teacherRemarks: a.remarks ?? '',
        timeTakenMinutes: (() => {
          const raw = Math.max(1, Math.round((submitted.getTime() - new Date(a.started_at).getTime()) / 60000));
          return exam ? Math.min(exam.duration_minutes, raw) : raw;
        })(),
        totalScore: a.score ?? 0,
        maxScore: a.max_score,
        objectiveScore: reviews.filter((r) => (r.kind ?? 'mcq') === 'mcq').reduce((s, r) => s + r.awarded, 0),
        objectiveMax: reviews.filter((r) => (r.kind ?? 'mcq') === 'mcq').reduce((s, r) => s + r.marks, 0),
        subjectiveScore: reviews.filter((r) => r.kind && r.kind !== 'mcq').reduce((s, r) => s + r.awarded, 0),
        subjectiveMax: reviews.filter((r) => r.kind && r.kind !== 'mcq').reduce((s, r) => s + r.marks, 0),
        chapterBreakdown: chapters.map((chapter) => {
          const rows = reviews.filter((r) => r.chapter === chapter);
          const max = rows.reduce((s, r) => s + r.marks, 0);
          const percent = Math.round((rows.reduce((s, r) => s + r.awarded, 0) / Math.max(1, max)) * 100);
          return { chapter, percent, isWeak: percent < 50 };
        }),
        questionReviews: reviews.map((r, i) => ({
          id: r.question_id,
          label: `Q${i + 1}`,
          stem: r.stem,
          kind: r.kind,
          attempted: r.attempted,
          topic: r.topic,
          marksAwarded: r.awarded,
          maxMarks: r.marks,
          status: r.correct ? 'Correct' : r.awarded > 0 ? 'Partial' : 'Incorrect',
          teacherRemark: r.teacher_remark,
          solution: r.explanation,
        })),
      };
    })
  );

  studentAttempts.sort((a, b) =>
    (b.submittedAtIso ?? '').localeCompare(a.submittedAtIso ?? '')
  );

  const computedAccuracy = studentAttempts.length
    ? Math.round(
        (studentAttempts.reduce((s, a) => s + a.totalScore / Math.max(1, a.maxScore), 0) / studentAttempts.length) * 100
      )
    : 0;
  const overallAccuracy =
    performance && performance.total_attempts > 0
      ? Math.round(performance.overall_accuracy_percent)
      : computedAccuracy;
  const totalAttempts = performance?.total_attempts ?? studentAttempts.length;

  const bySubject = new Map<string, { score: number; max: number }>();
  for (const att of studentAttempts) {
    if (!att.subject) continue;
    const prev = bySubject.get(att.subject) ?? { score: 0, max: 0 };
    bySubject.set(att.subject, {
      score: prev.score + att.totalScore,
      max: prev.max + Math.max(1, att.maxScore),
    });
  }
  const studentMastery: StudentSubjectMastery[] = Array.from(bySubject.entries()).map(([subject, totals]) => {
    const percent = Math.round((totals.score / Math.max(1, totals.max)) * 100);
    return {
      subject,
      percent,
      tone: percent >= 75 ? 'success' : 'accent',
    };
  });

  const byTopic = new Map<string, { awarded: number; max: number }>();
  for (const att of studentAttempts) {
    for (const q of att.questionReviews) {
      if (!q.topic) continue;
      const prev = byTopic.get(q.topic) ?? { awarded: 0, max: 0 };
      byTopic.set(q.topic, {
        awarded: prev.awarded + q.marksAwarded,
        max: prev.max + Math.max(1, q.maxMarks),
      });
    }
  }
  const studentWeakTopics: StudentWeakTopic[] = Array.from(byTopic.entries())
    .map(([topic, totals], idx) => {
      const accuracyPercent = Math.round((totals.awarded / Math.max(1, totals.max)) * 100);
      return {
        id: `wt-${idx}`,
        topic,
        boardWeightagePercent: 10,
        accuracyPercent,
        severity: (accuracyPercent < 45 ? 'error' : 'warning') as 'error' | 'warning',
      };
    })
    .filter((w) => w.accuracyPercent < 60)
    .sort((a, b) => a.accuracyPercent - b.accuracyPercent)
    .slice(0, 5);

  const studentAiRecommendations = mapApiRecommendations(rawRecommendations, overallAccuracy);

  return {
    studentExams,
    studentAttempts,
    studentOverallAccuracy: overallAccuracy,
    studentTotalAttempts: totalAttempts,
    studentMastery,
    studentWeakTopics,
    studentAiRecommendations,
  };
}

export async function startExam(exam: StudentAssignedExam) {
  const data = await apiRequest<{
    attempt_id: string;
    server_deadline: string;
    questions: { id: string; stem: string; marks: number; options: string[] | null }[];
    saved_answers: Record<string, string>;
    saved_marked_ids: string[];
    violation_policy: string;
    max_violations: number;
    violation_count: number;
  }>(`/student/exams/${exam.id}/start`, { method: 'POST' });

  return {
    attemptId: data.attempt_id,
    answers: mapValues(data.saved_answers, toKey),
    markedIds: data.saved_marked_ids,
    integrity: {
      policy: data.violation_policy,
      maxViolations: data.max_violations,
      violationCount: data.violation_count,
    },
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

export type ExamEventKind =
  | 'tab_hidden' | 'fullscreen_exit' | 'window_blur' | 'copy' | 'paste' | 'contextmenu' | 'fullscreen_denied';
export interface IntegrityState {
  violation_count: number; max_violations: number; violation_policy: string; auto_submitted: boolean;
}

export function reportExamEvents(examId: string, attemptId: string, events: { kind: ExamEventKind; duration_ms?: number }[]) {
  return apiRequest<IntegrityState>(`/student/exams/${examId}/events`, {
    method: 'POST',
    body: JSON.stringify({ attempt_id: attemptId, events }),
  });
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

export function confirmStudentResult(attemptId: string) {
  return apiRequest<ApiAttempt>(`/student/results/${attemptId}/confirm`, {
    method: 'POST',
  });
}

export function appealStudentResult(attemptId: string, questionIds: string[], reason: string) {
  return apiRequest<ApiAttempt>(`/student/results/${attemptId}/appeal`, {
    method: 'POST',
    body: JSON.stringify({ question_ids: questionIds, reason }),
  });
}
