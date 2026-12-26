// Teacher / HOD data for the dashboard, question bank, duplicate review and grading screens.
import { apiRequest } from './apiClient';
import type {
  BankQuestionItem,
  BoardType,
  DuplicatePair,
  TeacherExamRecord,
  TeacherPaperRecord,
} from '../types/academia';

export interface ApiPaper {
  id: string; title: string; board: BoardType; class_level: 10 | 12; subject: string; chapter: string;
  topic: string | null; resource_type: TeacherPaperRecord['resourceType']; year: string;
  status: TeacherPaperRecord['status']; hod_feedback: string | null; created_at: string; question_count: number;
}

export interface ApiBankQuestion {
  id: string; stem: string; board: BoardType; class_level: 10 | 12; subject: string; chapter: string; topic: string;
  marks: number; difficulty: 'Easy' | 'Medium' | 'Hard'; confidence: number; paper_title: string | null;
  resource_type: string | null; created_at: string | null;
  is_important?: boolean; importance?: 'High' | 'Medium' | 'Low' | null; is_pyq?: boolean; paper_year?: string | number | null;
}

export interface ApiExam {
  id: string; title: string; class_level: 10 | 12; subject: string; duration_minutes: number; total_marks: number;
  status: string;
  opens_at?: string | null; closes_at?: string | null;
}

export interface ApiIntegrityEvent { kind: string; duration_ms: number | null; occurred_at: string }

export interface ApiScript {
  id: string; exam_id: string; student_id: string; student_name: string; started_at: string;
  submitted_at: string | null; score: number | null; max_score: number; status: string;
  submit_reason?: string | null; violation_count?: number; remarks?: string | null;
  student_confirmed?: boolean; appeal_status?: string; appeal_question_ids?: string[] | null;
  appeal_reason?: string | null;
}

export interface ApiScriptQuestion {
  question_id: string;
  stem: string;
  kind: 'mcq' | 'short' | 'detailed';
  marks: number;
  chapter: string;
  topic: string;
  options: string[] | null;
  correct_option: number | null;
  student_answer: string | null;
  auto_awarded: number | null;
  awarded_marks: number | null;
  question_remark: string;
  explanation: string;
}

export interface ApiScriptDetail {
  attempt_id: string;
  student_name: string;
  status: string;
  score: number | null;
  max_score: number;
  submitted_at: string | null;
  submit_reason: string | null;
  violation_count: number;
  remarks: string;
  student_confirmed?: boolean;
  appeal_status?: string;
  appeal_question_ids?: string[];
  appeal_reason?: string;
  questions: ApiScriptQuestion[];
}

interface ApiDuplicateSide {
  id: string; paper_id?: string | null; stem: string; marks: number; chapter: string; subject: string; class_level: number;
}

export interface ApiDuplicate {
  id: string; similarity_score: number;
  resolution: 'Pending' | 'Retained' | 'Flagged' | 'TeacherReview' | 'TeacherKept' | 'Removed' | 'Variant';
  hod_note?: string | null;
  teacher_note?: string | null;
  source: ApiDuplicateSide | null; candidate: ApiDuplicateSide | null;
}

export interface ApiRosterEntry {
  attempt_id: string;
  student_id: string;
  student_name: string;
  status: 'In Progress' | 'Submitted' | 'Evaluated';
  started_at: string | null;
  deadline_at: string | null;
  submitted_at: string | null;
  violation_count: number;
}

export const schoolApi = {
  papers: () => apiRequest<ApiPaper[]>('/teacher/papers'),
  exams: () => apiRequest<ApiExam[]>('/teacher/exams'),
  roster: (examId: string) => apiRequest<ApiRosterEntry[]>(`/teacher/exams/${examId}/roster`),
  extendTime: (examId: string, attemptId: string, extraMinutes: number) =>
    apiRequest<{ attempt_id: string; deadline_at: string }>(
      `/teacher/exams/${examId}/roster/${attemptId}/extend`,
      { method: 'POST', body: JSON.stringify({ extra_minutes: extraMinutes }) },
    ),
  integrity: (examId: string) =>
    apiRequest<Record<string, ApiIntegrityEvent[]>>(`/teacher/exams/${examId}/integrity`),
  scripts: (examId: string) => apiRequest<ApiScript[]>(`/teacher/exams/${examId}/scripts`),
  scriptDetail: (examId: string, attemptId: string) =>
    apiRequest<ApiScriptDetail>(`/teacher/exams/${examId}/scripts/${attemptId}`),
  grade: (
    examId: string,
    attemptId: string,
    payload: {
      score?: number;
      remarks?: string;
      question_scores?: Record<string, number>;
      question_remarks?: Record<string, string>;
    }
  ) =>
    apiRequest<ApiScript>(`/teacher/exams/${examId}/scripts/${attemptId}/grade`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  bank: () => apiRequest<ApiBankQuestion[]>('/question-bank'),
  requestTakedown: (questionId: string, reason: string) =>
    apiRequest<unknown>(`/question-bank/${questionId}/takedown-request`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  duplicates: () => apiRequest<ApiDuplicate[]>('/hod/duplicates'),
  resolveDuplicate: (id: string, resolution: 'Retained' | 'Flagged' | 'TeacherReview' | 'Removed' | 'Variant', note?: string) =>
    apiRequest<unknown>(`/hod/duplicates/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ resolution, ...(note?.trim() ? { note: note.trim() } : {}) }),
    }),
};

export const toPaperRecord = (p: ApiPaper): TeacherPaperRecord => ({
  id: p.id, title: p.title, board: p.board, classLevel: p.class_level, subject: p.subject, chapter: p.chapter,
  topic: p.topic ?? undefined, resourceType: p.resource_type, year: p.year, filename: '', fileSizeLabel: '',
  questionCount: p.question_count, status: p.status, hodFeedback: p.hod_feedback ?? undefined,
  updatedAt: p.created_at, totalPages: 0, pages: [], extractedItems: [],
});

export const toBankItem = (q: ApiBankQuestion): BankQuestionItem => ({
  id: q.id, stem: q.stem, board: q.board, classLevel: q.class_level, subject: q.subject, chapter: q.chapter,
  topic: q.topic, marks: q.marks, difficulty: q.difficulty,
  isPyq: Boolean(q.is_pyq) || q.resource_type === 'Previous Year Paper',
  isImportant: Boolean(q.is_important) || q.resource_type === 'Important Questions',
  importance: q.importance ?? null,
  paperYear: q.paper_year ?? null,
  pyqLabel: q.resource_type === 'Previous Year Paper' ? q.paper_title ?? undefined : undefined,
  sourcePaper: q.paper_title ?? 'Unknown paper',
  approvedAt: q.created_at ?? '',
  aiConfidence: q.confidence,
});

const examStatus = (status: string): TeacherExamRecord['status'] =>
  status === 'Live' ? 'Published' : status === 'Scheduled' ? 'Draft' : 'Results Published';

export const toExamRecord = (e: ApiExam, scripts: ApiScript[]): TeacherExamRecord => ({
  id: e.id, title: e.title, classLevel: e.class_level, subject: e.subject, totalMarks: e.total_marks,
  durationMinutes: e.duration_minutes, status: examStatus(e.status),
  evaluatedCount: scripts.filter((s) => s.status === 'Evaluated').length,
  totalScripts: scripts.filter((s) => s.status !== 'In Progress').length,
  sections: [],
});

export const toDuplicatePair = (d: ApiDuplicate): DuplicatePair | null => {
  if (!d.source || !d.candidate) return null;
  const percent = Math.round(d.similarity_score * (d.similarity_score <= 1 ? 100 : 1));
  return {
    id: d.id,
    similarityPercent: percent,
    matchLabel: percent >= 95 ? 'Near-identical' : percent >= 85 ? 'Very similar' : 'Similar',
    classSubjectLabel: `Class ${d.source.class_level} ${d.source.subject} · ${d.source.chapter}`,
    existingId: d.source.id,
    existingMarks: d.source.marks,
    existingStem: d.source.stem,
    existingSource: 'Question bank',
    submittedId: d.candidate.id,
    submittedMarks: d.candidate.marks,
    submittedStem: d.candidate.stem,
    submittedUploader: 'Recent upload',
    submittedConfidence: 0,
    relatedQuestions: [],
    status: d.resolution,
    hodNote: d.hod_note ?? undefined,
    teacherNote: d.teacher_note ?? undefined,
  };
};
