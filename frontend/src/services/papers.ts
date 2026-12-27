// Upload -> review -> HOD approval -> exam building, backed by the real API.
import { apiRequest, uploadWithProgress } from './apiClient';

export interface Paper {
  id: string; title: string; board: 'CBSE' | 'ICSE'; class_level: 10 | 12; subject: string; chapter: string;
  topic?: string | null;
  resource_type?: string;
  year?: string;
  question_count?: number;
  status: 'Draft' | 'Submitted' | 'Approved' | 'Rejected';
  visibility?: 'Private' | 'Public';
  admin_approval_status?: 'None' | 'Pending' | 'Approved' | 'Rejected';
  hod_feedback: string | null; created_at: string;
}

export interface PendingQuestionEdit {
  stem: string;
  chapter: string;
  topic: string;
  marks: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  options: string[] | null;
  correct_option: number | null;
  changed_fields: string[];
  editor_id?: string | null;
  edited_at?: string;
}

export interface Question {
  id: string; paper_id: string; stem: string; class_level: 10 | 12; subject: string; chapter: string; topic: string;
  marks: number; difficulty: 'Easy' | 'Medium' | 'Hard'; options: string[] | null; correct_option: number | null;
  source_page?: number | null;
  version?: number;
  is_pyq?: boolean;
  is_important?: boolean;
  importance?: 'High' | 'Medium' | 'Low' | null;
  resource_type?: string | null;
  paper_year?: string | number | null;
  pending_edit?: PendingQuestionEdit | null;
  edit_status?: 'None' | 'Pending' | 'Rejected';
  edit_feedback?: string | null;
}

export interface QuestionVersion {
  id: string;
  question_id: string;
  paper_id: string;
  version: number;
  stem: string;
  chapter: string;
  topic: string;
  marks: number;
  difficulty: string;
  options: string[] | null;
  correct_option: number | null;
  change_summary: string | null;
  created_at: string;
}

export interface AutoAssembleResult {
  questions: Array<{ id: string; chapter: string; marks: number; difficulty: string; stem: string }>;
  target_marks: number;
  assembled_marks: number;
  shortfalls?: Array<{ chapter: string; target_marks?: number; assembled_marks?: number; missing_marks?: number }> | Record<string, number> | string[];
  chapter_targets?: Record<string, number> | Array<{ chapter: string; target_marks: number }>;
}

const post = <T,>(path: string, body?: unknown) =>
  apiRequest<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });

export interface UploadProgressInfo {
  percent: number;
  stage: string;
  jobId?: string;
}

interface UploadJobResponse {
  job_id: string;
  status: 'running' | 'done' | 'failed';
  percent: number;
  stage: string;
  detail?: string | null;
  paper?: Paper | null;
}

export const papersApi = {
  list: () => apiRequest<Paper[]>('/teacher/papers'),
  questions: (paperId: string) => apiRequest<Question[]>(`/teacher/papers/${paperId}/questions`),
  pollUploadJob: async (
    jobId: string,
    onProgress?: (info: UploadProgressInfo) => void,
  ): Promise<Paper> => {
    for (;;) {
      const job = await apiRequest<UploadJobResponse>(`/teacher/papers/upload-jobs/${jobId}`);
      onProgress?.({ percent: job.percent, stage: job.stage, jobId });
      if (job.status === 'done' && job.paper) {
        return job.paper;
      }
      if (job.status === 'failed') {
        throw new Error(job.detail || 'Paper upload failed. Please try again.');
      }
      await new Promise((r) => window.setTimeout(r, 2000));
    }
  },
  upload: async (form: FormData, onProgress?: (info: UploadProgressInfo) => void): Promise<Paper> => {
    const initial = await uploadWithProgress<UploadJobResponse | Paper>(
      '/teacher/papers/upload?async_job=true',
      form,
      (pct) => {
        const mapped = Math.min(25, Math.round(pct * 0.25));
        onProgress?.({
          percent: mapped,
          stage: pct < 100 ? `Uploading file to server (${pct}%)...` : 'File received. Starting processing...',
        });
      },
    );
    if ('job_id' in initial) {
      onProgress?.({ percent: initial.percent, stage: initial.stage, jobId: initial.job_id });
      return papersApi.pollUploadJob(initial.job_id, onProgress);
    }
    onProgress?.({ percent: 100, stage: 'Upload complete.' });
    return initial;
  },
  save: (q: Question) =>
    apiRequest<Question>(`/teacher/questions/${q.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ stem: q.stem, chapter: q.chapter, marks: q.marks, difficulty: q.difficulty, options: q.options, correct_option: q.correct_option }),
    }),
  remove: (questionId: string) => apiRequest<unknown>(`/teacher/questions/${questionId}`, { method: 'DELETE' }),
  add: (paperId: string, q: Omit<Question, 'id' | 'paper_id'> & { board: string }) =>
    post<Question>(`/teacher/papers/${paperId}/questions`, q),
  submit: (paperId: string) => post<Paper>(`/teacher/papers/${paperId}/submit`),
  renamePaper: (paperId: string, title: string) =>
    apiRequest<Paper>(`/teacher/papers/${paperId}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    }),
  deletePaper: (paperId: string) =>
    apiRequest<{ deleted: boolean; paper_id: string }>(`/teacher/papers/${paperId}`, {
      method: 'DELETE',
    }),
  setImportance: (questionId: string, body: { is_important: boolean; importance?: 'High' | 'Medium' | 'Low' | null }) =>
    apiRequest<Question>(`/question-bank/${questionId}/importance`, { method: 'PATCH', body: JSON.stringify(body) }),
  versions: (questionId: string) => apiRequest<QuestionVersion[]>(`/teacher/questions/${questionId}/versions`),
  pendingEdits: () => apiRequest<Question[]>('/hod/question-edits'),
  approveEdit: (questionId: string) => post<Question>(`/hod/questions/${questionId}/approve-edit`),
  rejectEdit: (questionId: string, feedback: string) => post<Question>(`/hod/questions/${questionId}/reject-edit`, { feedback }),
  approve: (paperId: string, visibility: 'Private' | 'Public' = 'Private') =>
    post<Paper>(`/hod/papers/${paperId}/approve`, { visibility }),
  acceptUnique: (paperId: string) =>
    post<{ paper_id: string; accepted_count: number; flagged_count: number }>(`/hod/papers/${paperId}/accept-unique`),
  duplicateChecks: (paperId: string) =>
    apiRequest<Array<{
      id: string;
      similarity_score: number;
      resolution: string;
      hod_note?: string | null;
      teacher_note?: string | null;
      source: { id: string; stem: string; marks: number; chapter: string } | null;
      candidate: { id: string; stem: string; marks: number; chapter: string } | null;
    }>>(`/teacher/papers/${paperId}/duplicate-checks`),
  respondDuplicate: (flagId: string, action: 'remove' | 'keep', note?: string) =>
    post<{ id: string; resolution: string; teacher_note?: string | null }>(
      `/teacher/duplicates/${flagId}/respond`,
      { action, ...(note?.trim() ? { note: note.trim() } : {}) }
    ),
  reject: (paperId: string, feedback: string) => post<Paper>(`/hod/papers/${paperId}/reject`, { feedback }),
  bank: (classLevel: number, subject: string) =>
    apiRequest<Question[]>(`/question-bank?class_level=${classLevel}&subject=${encodeURIComponent(subject)}`),
  publish: (body: { title: string; class_level: number; section?: string; subject: string; duration_minutes: number; late_entry_minutes?: number; total_marks: number; question_ids: string[]; question_marks?: Record<string, number>; opens_at?: string; closes_at?: string; violation_policy?: 'warn' | 'auto_submit'; max_violations?: number }) =>
    post<{ id: string }>('/teacher/exams', { ...body, publish: true }),
  exams: () =>
    apiRequest<Array<{
      id: string;
      title: string;
      class_level: 10 | 12;
      subject: string;
      duration_minutes: number;
      total_marks: number;
      question_ids?: string[] | null;
      status: string;
      opens_at?: string | null;
      closes_at?: string | null;
      created_at?: string;
    }>>('/teacher/exams'),
  deleteExam: (examId: string) =>
    apiRequest<{ deleted: boolean; exam_id: string }>(`/teacher/exams/${examId}`, { method: 'DELETE' }),
  autoAssemble: (body: { class_level: number; subject: string; total_marks: number; weightages: Array<{ chapter: string; weight_percent: number }> }) =>
    post<AutoAssembleResult>('/teacher/exams/auto-assemble', body),
  usedQuestions: () => apiRequest<string[]>('/teacher/exams/used-questions'),
};

export interface HodSyllabusEntry {
  id: string;
  board: string;
  class_level: 10 | 12;
  subject: string;
  chapter: string;
  topic: string;
  description: string;
  keywords: string[];
}

export const hodSyllabusApi = {
  list: () => apiRequest<HodSyllabusEntry[]>('/hod/syllabus'),
  upsert: (body: Omit<HodSyllabusEntry, 'id'>) => post<HodSyllabusEntry>('/hod/syllabus', body),
  remove: (id: string) => apiRequest<{ deleted: boolean; id: string }>(`/hod/syllabus/${id}`, { method: 'DELETE' }),
};
